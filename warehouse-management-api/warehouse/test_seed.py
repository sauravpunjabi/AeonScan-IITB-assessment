import os
from io import StringIO
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from .management.commands.seed_demo import SAMPLE_STAYS
from .models import Pallet, Shuttle, User

FIXED_NAMES = {"ADMIN": "demo_admin", "AUDITOR": "demo_auditor", "TECHNICIAN": "demo_technician"}
PASSWORDS = {
    "EVAL_ADMIN_PASSWORD": "admin-throwaway-value-1",
    "EVAL_AUDITOR_PASSWORD": "auditor-throwaway-value-2",
    "EVAL_TECHNICIAN_PASSWORD": "technician-throwaway-value-3",
}
ACCOUNTS = PASSWORDS | {f"EVAL_{role}_USERNAME": name for role, name in FIXED_NAMES.items()}


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])  # fast tests
class SeedDemoTests(TestCase):
    def seed(self, env=ACCOUNTS):
        """Run seed_demo with exactly these EVAL_* variables; return everything it printed."""
        out, err = StringIO(), StringIO()
        with mock.patch.dict(os.environ, env):  # restores the real environment afterwards
            for key in [key for key in os.environ if key.startswith("EVAL_") and key not in env]:
                del os.environ[key]
            call_command("seed_demo", stdout=out, stderr=err)
        return out.getvalue() + err.getvalue()

    def snapshot(self):
        return (
            list(User.objects.order_by("pk").values_list("username", "role", "is_active", "password")),
            list(Pallet.objects.order_by("pk").values()),
            list(Shuttle.objects.values()),
        )

    def test_fresh_seed_creates_accounts_shuttle_stock_and_history(self):
        output = self.seed()
        for role, name in FIXED_NAMES.items():
            user = User.objects.get(username=name)
            self.assertEqual((user.role, user.is_active), (role, True))
            self.assertTrue(user.check_password(PASSWORDS[f"EVAL_{role}_PASSWORD"]))
        self.assertEqual(Shuttle.objects.get().code, "SH-01")
        self.assertEqual(Pallet.objects.count(), len(SAMPLE_STAYS))
        client = APIClient()
        client.force_authenticate(User.objects.get(username="demo_auditor"))
        dashboard = client.get("/api/dashboard/").data
        self.assertEqual(dashboard["occupied"], 11)
        self.assertEqual([day["occupied"] for day in dashboard["history"]], [9, 10, 10, 11, 10, 11, 11])
        for password in PASSWORDS.values():
            self.assertNotIn(password, output)

    def test_seeded_times_are_in_the_past_and_stays_never_overlap(self):
        self.seed()
        now = timezone.now()
        stays = list(Pallet.objects.order_by("location_id", "loaded_at"))
        for stay in stays:
            self.assertLess(stay.loaded_at, now)
            if stay.unloaded_at:
                self.assertLess(stay.loaded_at, stay.unloaded_at)
                self.assertLess(stay.unloaded_at, now)
        for earlier, later in zip(stays, stays[1:]):
            if earlier.location_id == later.location_id:
                self.assertLessEqual(earlier.unloaded_at, later.loaded_at)

    def test_usernames_are_fixed_and_username_variables_are_optional(self):
        self.seed(PASSWORDS)  # passwords only
        self.assertEqual(
            sorted(User.objects.values_list("username", "role")),
            sorted((name, role) for role, name in FIXED_NAMES.items()),
        )

    def test_missing_password_skips_that_account_and_uses_no_default(self):
        output = self.seed({"EVAL_ADMIN_PASSWORD": "admin-throwaway-value-1", "EVAL_TECHNICIAN_PASSWORD": ""})
        self.assertEqual(list(User.objects.values_list("username", "role")), [("demo_admin", "ADMIN")])
        self.assertIn("demo_auditor (Auditor): skipped, EVAL_AUDITOR_PASSWORD not set.", output)
        self.assertIn("demo_technician (Technician): skipped, EVAL_TECHNICIAN_PASSWORD not set.", output)
        self.assertEqual(Pallet.objects.count(), len(SAMPLE_STAYS))
        self.assertFalse(Pallet.objects.filter(loaded_by__isnull=False).exists())

    def test_username_other_than_the_fixed_name_fails_before_any_change(self):
        self.seed()
        before = self.snapshot()
        conflicting = ACCOUNTS | {"EVAL_ADMIN_USERNAME": "eval.admin", "EVAL_AUDITOR_PASSWORD": "a-new-auditor-value"}
        with self.assertRaisesMessage(
            CommandError, "EVAL_ADMIN_USERNAME is 'eval.admin', but the admin account is always 'demo_admin'."
        ):
            self.seed(conflicting)
        self.assertEqual(self.snapshot(), before)  # not even the valid auditor password was applied

    def test_duplicate_usernames_fail_without_writing_anything(self):
        duplicated = PASSWORDS | {"EVAL_ADMIN_USERNAME": "demo_admin", "EVAL_AUDITOR_USERNAME": "demo_admin"}
        with self.assertRaisesMessage(
            CommandError, "EVAL_ADMIN_USERNAME and EVAL_AUDITOR_USERNAME share the username 'demo_admin'."
        ):
            self.seed(duplicated)
        self.assertEqual(self.snapshot(), ([], [], []))

    def test_rerun_keeps_stock_history_shuttle_and_other_users(self):
        self.seed()
        technician = User.objects.get(username="demo_technician")
        unloaded = Pallet.objects.filter(unloaded_at__isnull=True).first()
        unloaded.unloaded_at, unloaded.unloaded_by = timezone.now(), technician
        unloaded.save()
        Pallet.objects.create(
            pallet_number="NEW-1", barcode="NEW-1", product_name="x", quantity=1, location_id="A2", loaded_by=technician
        )
        User.objects.create_user("someone", password="someone-throwaway-1", role=User.Role.AUDITOR)
        Shuttle.objects.update(battery_percent=12)
        pallets_before = list(Pallet.objects.order_by("pk").values())

        output = self.seed()
        self.assertEqual(list(Pallet.objects.order_by("pk").values()), pallets_before)
        self.assertEqual(Shuttle.objects.get().battery_percent, 12)
        self.assertEqual(User.objects.count(), 4)
        self.assertIn("Sample stock: skipped", output)

    def test_rerun_restores_evaluator_accounts_and_keeps_unchanged_sessions(self):
        self.seed()
        auditor_session = Token.objects.create(user=User.objects.get(username="demo_auditor"))
        admin = User.objects.get(username="demo_admin")
        admin.role, admin.is_active = User.Role.TECHNICIAN, False
        admin.set_password("changed-elsewhere-123")
        admin.save()
        admin_session = Token.objects.create(user=admin)

        output = self.seed()
        admin.refresh_from_db()
        self.assertEqual((admin.role, admin.is_active), (User.Role.ADMIN, True))
        self.assertTrue(admin.check_password(PASSWORDS["EVAL_ADMIN_PASSWORD"]))
        self.assertFalse(Token.objects.filter(pk=admin_session.pk).exists())  # password changed: session ended
        self.assertTrue(Token.objects.filter(pk=auditor_session.pk).exists())  # unchanged: still logged in
        self.assertIn("demo_admin (Admin): updated (role, reactivated, password)", output)
        self.assertIn("demo_auditor (Auditor): unchanged", output)
        self.assertEqual(User.objects.count(), 3)

    def test_existing_pallets_mean_no_sample_stock(self):
        Pallet.objects.create(pallet_number="REAL-1", barcode="REAL-1", product_name="x", quantity=1, location_id="B1")
        self.seed()
        self.assertEqual(list(Pallet.objects.values_list("pallet_number", flat=True)), ["REAL-1"])
