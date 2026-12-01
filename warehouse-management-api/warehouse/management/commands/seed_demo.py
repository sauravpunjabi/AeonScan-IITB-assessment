import os
from datetime import datetime, time, timedelta

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.authtoken.models import Token

from warehouse.models import Pallet, Shuttle, User

# Synthetic pallet stays: (pallet number, product, quantity, location, loaded, unloaded),
# times as (days ago, "HH:MM") in TIME_ZONE. Every time falls on an earlier day, so nothing
# is in the future and the 7-day chart has the same shape whenever the seed runs:
# occupied 9, 10, 10, 11, 10, 11, 11 (oldest day first, today = live count).
SAMPLE_STAYS = [
    ("PAL-1001", "Steel bolts M8", 1200, "B2", (9, "09:00"), None),
    ("PAL-1002", "Copper wire 2.5 mm", 40, "B4", (9, "09:30"), (4, "15:00")),
    ("PAL-1003", "Hydraulic oil 20 L", 36, "C1", (8, "10:00"), None),
    ("PAL-1004", "Safety gloves", 500, "C3", (8, "10:30"), (2, "11:00")),
    ("PAL-1005", "LED panels", 60, "D2", (8, "11:00"), None),
    ("PAL-1006", "Packing tape", 288, "E5", (7, "14:00"), (5, "09:00")),
    ("PAL-1007", "Cable ties", 2000, "A3", (7, "15:00"), None),
    ("PAL-1008", "Bearings 6204", 400, "D4", (6, "08:30"), None),
    ("PAL-1009", "White paint 10 L", 48, "E1", (6, "13:00"), (3, "16:00")),
    ("PAL-1010", "Stretch film", 72, "B5", (5, "09:15"), None),
    ("PAL-1011", "Sensor modules", 150, "C5", (5, "11:45"), (1, "10:00")),
    ("PAL-1012", "Gear motors", 24, "E5", (4, "08:00"), None),
    ("PAL-1013", "Air filters", 320, "B4", (3, "09:00"), None),
    ("PAL-1014", "Hex nuts M8", 5000, "D1", (3, "14:30"), (2, "17:00")),
    ("PAL-1015", "Conveyor rollers", 30, "A5", (2, "10:15"), None),
    ("PAL-1016", "Label rolls", 600, "C3", (1, "09:30"), None),
    ("PAL-1017", "Battery packs", 90, "E3", (1, "13:00"), None),
]


class Command(BaseCommand):
    help = (
        "Create or update the fixed evaluator accounts with the EVAL_* passwords and add sample "
        "shuttle, stock and history data to an empty warehouse. Safe to run repeatedly."
    )

    def handle(self, *args, **options):
        passwords = self.read_configuration()  # stops here, before any write, if the variables conflict
        with transaction.atomic():
            users = {role: self.sync_account(role, password) for role, password in passwords.items()}
            self.seed_shuttle()
            self.seed_stock(users.get(User.Role.TECHNICIAN.value))

    def read_configuration(self):
        """Read all six EVAL_* variables and check them before anything is changed.

        The usernames are fixed (settings.DEMO_ACCOUNTS). EVAL_<ROLE>_USERNAME is optional,
        but if set it must name that role's fixed account. Returns {role: password} for the
        accounts to create or update; an account without a password is skipped.
        """
        supplied = {role: os.environ.get(f"EVAL_{role}_USERNAME", "").strip() for role in settings.DEMO_ACCOUNTS}
        variables_by_name = {}
        for role, name in supplied.items():
            if name:
                variables_by_name.setdefault(name, []).append(f"EVAL_{role}_USERNAME")
        errors = [
            f"{' and '.join(variables)} share the username '{name}'."
            for name, variables in variables_by_name.items()
            if len(variables) > 1
        ]
        errors += [
            f"EVAL_{role}_USERNAME is '{name}', but the {User.Role(role).label.lower()} account "
            f"is always '{settings.DEMO_ACCOUNTS[role]}'."
            for role, name in supplied.items()
            if name and name != settings.DEMO_ACCOUNTS[role]
        ]
        if errors:
            raise CommandError("Conflicting evaluator account settings; nothing was changed.\n  " + "\n  ".join(errors))

        passwords = {}
        for role, username in settings.DEMO_ACCOUNTS.items():
            password = os.environ.get(f"EVAL_{role}_PASSWORD", "")
            if password:
                passwords[role] = password
            else:
                self.stderr.write(self.style.WARNING(
                    f"{username} ({User.Role(role).label}): skipped, EVAL_{role}_PASSWORD not set."
                ))
        return passwords

    def sync_account(self, role, password):
        """Make the fixed account for `role` active, with that role and the supplied password."""
        label = User.Role(role).label
        username = settings.DEMO_ACCOUNTS[role]
        user, created = User.objects.get_or_create(username=username, defaults={"role": role})
        changes = []
        if user.role != role:
            user.role = role
            changes.append("role")
        if not user.is_active:
            user.is_active = True
            changes.append("reactivated")
        if created or not user.check_password(password):
            user.set_password(password)
            changes.append("password")
            Token.objects.filter(user=user).delete()  # a new password ends existing sessions
        if changes:
            user.save()
        status = "created" if created else f"updated ({', '.join(changes)})" if changes else "unchanged"
        self.stdout.write(f"{username} ({label}): {status}")
        return user

    def seed_shuttle(self):
        shuttle, created = Shuttle.objects.get_or_create(
            code="SH-01", defaults={"status": Shuttle.Status.IDLE, "battery_percent": 87}
        )
        self.stdout.write(f"Shuttle {shuttle.code}: {'created' if created else 'already present, left unchanged'}")

    def seed_stock(self, technician):
        if Pallet.objects.exists():
            self.stdout.write("Sample stock: skipped, the warehouse already has pallet records.")
            return
        today = timezone.localdate()

        def at(moment):
            if moment is None:
                return None
            days_ago, clock = moment
            return timezone.make_aware(datetime.combine(today - timedelta(days=days_ago), time.fromisoformat(clock)))

        Pallet.objects.bulk_create(
            Pallet(
                pallet_number=number,
                barcode=f"8901234{number[4:]:0>6}",
                product_name=product,
                quantity=quantity,
                location_id=location,
                loaded_at=at(loaded),
                loaded_by=technician,
                unloaded_at=at(unloaded),
                unloaded_by=technician if unloaded else None,
            )
            for number, product, quantity, location, loaded, unloaded in SAMPLE_STAYS
        )
        in_stock = sum(1 for stay in SAMPLE_STAYS if stay[5] is None)
        self.stdout.write(f"Sample stock: {len(SAMPLE_STAYS)} pallet stays over the last 9 days, {in_stock} in stock now.")
