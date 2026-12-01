from datetime import datetime, time, timedelta
from unittest import mock

from django.conf import settings
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APITestCase

from . import views
from .models import Pallet, Shuttle, User

Role = User.Role


@override_settings(PASSWORD_HASHERS=["django.contrib.auth.hashers.MD5PasswordHasher"])  # fast tests
class ApiTestCase(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_user("admin", password="admin-pass-0001", role=Role.ADMIN)
        cls.auditor = User.objects.create_user("auditor", password="auditor-pass-01", role=Role.AUDITOR)
        cls.tech = User.objects.create_user("tech", password="tech-pass-00001", role=Role.TECHNICIAN)

    def setUp(self):
        cache.clear()  # the login rate limit counts requests in the cache

    def as_user(self, user):
        """Client logged in as `user`; None gives a fresh anonymous client (the API has no sessions to clear)."""
        if user is None:
            return self.client_class()
        self.client.force_authenticate(user)
        return self.client

    def load(self, user=None, **overrides):
        payload = {
            "pallet_number": "PAL-1",
            "barcode": "BC-1",
            "product_name": "Widgets",
            "quantity": 5,
            "location": "B2",
        } | overrides
        return self.as_user(user or self.tech).post("/api/pallets/", payload, format="json")

    def cell(self, code):
        return next(c for c in self.client.get("/api/locations/").data if c["code"] == code)


class RoleTests(ApiTestCase):
    def test_every_endpoint_enforces_its_roles(self):
        pallet = Pallet.objects.create(
            pallet_number="P0", barcode="B0", product_name="x", quantity=1, location_id="C3"
        )
        other = User.objects.create_user("other", password="other-pass-0001", role=Role.AUDITOR)
        everyone = {Role.ADMIN, Role.AUDITOR, Role.TECHNICIAN}
        matrix = {
            ("get", "/api/locations/"): everyone,
            ("get", "/api/shuttles/"): everyone,
            ("get", "/api/dashboard/"): {Role.ADMIN, Role.AUDITOR},
            ("post", "/api/pallets/"): {Role.ADMIN, Role.TECHNICIAN},
            ("post", f"/api/pallets/{pallet.pk}/unload/"): {Role.ADMIN, Role.TECHNICIAN},
            ("get", "/api/users/"): {Role.ADMIN},
            ("post", "/api/users/"): {Role.ADMIN},
            ("patch", f"/api/users/{other.pk}/"): {Role.ADMIN},
        }
        for (method, url), allowed in matrix.items():
            for user in (None, self.admin, self.auditor, self.tech):
                with self.subTest(method=method, url=url, user=user and user.role):
                    status = getattr(self.as_user(user), method)(url, {}, format="json").status_code
                    if user is None:
                        self.assertEqual(status, 401)
                    elif user.role in allowed:
                        self.assertNotIn(status, (401, 403))
                    else:
                        self.assertEqual(status, 403)

    def test_auditor_cannot_change_stock(self):
        pallet_id = self.load().data["id"]
        self.assertEqual(self.load(self.auditor, location="C3", pallet_number="P2", barcode="B2").status_code, 403)
        self.assertEqual(self.as_user(self.auditor).post(f"/api/pallets/{pallet_id}/unload/").status_code, 403)
        self.assertEqual(list(Pallet.objects.values_list("location", "unloaded_at")), [("B2", None)])


class AuthTests(ApiTestCase):
    def login(self, username, password, **headers):
        payload = {"username": username, "password": password}
        return self.client.post("/api/auth/login/", payload, format="json", **headers)

    def test_login_returns_token_and_role_and_logout_revokes_it(self):
        response = self.login("tech", "tech-pass-00001")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["user"]["role"], "TECHNICIAN")
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {response.data['token']}")
        self.assertEqual(self.client.get("/api/locations/").status_code, 200)
        self.assertEqual(self.client.post("/api/auth/logout/").status_code, 204)
        self.assertEqual(self.client.get("/api/locations/").status_code, 401)

    def test_wrong_password_and_deactivated_user_cannot_log_in(self):
        self.assertEqual(self.login("tech", "wrong-password").status_code, 400)
        User.objects.filter(pk=self.tech.pk).update(is_active=False)
        self.assertEqual(self.login("tech", "tech-pass-00001").status_code, 400)

    def attempts(self, forwarded_for):
        return [
            self.login("nobody", "wrong-password", HTTP_X_FORWARDED_FOR=forwarded_for(i)).status_code
            for i in range(21)
        ]

    def test_login_limit_ignores_forged_forwarded_for_by_default(self):
        # No trusted proxy: a new forged X-Forwarded-For on every try still counts as one client.
        self.assertEqual(self.attempts(lambda i: f"10.0.0.{i}"), [400] * 20 + [429])

    def test_login_limit_behind_one_trusted_proxy_uses_the_address_it_appends(self):
        with self.settings(REST_FRAMEWORK={**settings.REST_FRAMEWORK, "NUM_PROXIES": 1}):
            statuses = self.attempts(lambda i: f"10.0.0.{i}, 203.0.113.7")
        self.assertEqual(statuses, [400] * 20 + [429])


class LoadTests(ApiTestCase):
    def test_technician_loads_into_free_storage_location(self):
        response = self.load(location="b2")
        self.assertEqual(response.status_code, 201)
        self.assertEqual((response.data["location"], response.data["loaded_by"]), ("B2", "tech"))
        self.assertEqual(self.cell("B2")["pallet"]["pallet_number"], "PAL-1")

    def test_invalid_input_is_rejected_with_field_errors(self):
        self.assertEqual(
            set(self.as_user(self.tech).post("/api/pallets/", {}, format="json").data),
            {"pallet_number", "barcode", "product_name", "quantity", "location"},
        )
        cases = [
            ({"pallet_number": "   "}, "pallet_number"),
            ({"product_name": "x" * 121}, "product_name"),
            ({"quantity": 0}, "quantity"),
            ({"quantity": -3}, "quantity"),
            ({"quantity": "many"}, "quantity"),
            ({"quantity": 1_000_001}, "quantity"),
            ({"location": "Z9"}, "location"),
            ({"location": "A1"}, "location"),
        ]
        for overrides, field in cases:
            with self.subTest(overrides=overrides):
                response = self.load(**overrides)
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)
        self.assertIn("transfer point", str(self.load(location="A1").data["location"]))
        self.assertFalse(Pallet.objects.exists())

    def test_clashes_with_current_stock_are_409_and_change_nothing(self):
        self.load()
        cases = [
            ({"pallet_number": "PAL-2", "barcode": "BC-2"}, "location"),
            ({"location": "C3", "barcode": "BC-2"}, "pallet_number"),
            ({"location": "C3", "pallet_number": "PAL-2"}, "barcode"),
        ]
        for overrides, field in cases:
            with self.subTest(field=field):
                response = self.load(**overrides)
                self.assertEqual(response.status_code, 409)
                self.assertIn(field, response.data)
        self.assertEqual(Pallet.objects.count(), 1)

    def test_lost_race_is_409_and_leaves_the_connection_usable(self):
        self.load()
        # Simulate a competing load committing between our checks and our insert:
        # the unique index rejects the insert and the handler turns it into 409.
        with mock.patch.object(views, "stock_conflicts", return_value={}):
            response = self.load(pallet_number="PAL-2", barcode="BC-2")
        self.assertEqual(response.status_code, 409)
        self.assertEqual(Pallet.objects.count(), 1)  # this query proves the transaction isn't broken


class UnloadTests(ApiTestCase):
    def test_unload_frees_location_and_keeps_history(self):
        pallet_id = self.load().data["id"]
        response = self.as_user(self.tech).post(f"/api/pallets/{pallet_id}/unload/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["unloaded_by"], "tech")
        self.assertIsNone(self.cell("B2")["pallet"])
        self.assertTrue(Pallet.objects.filter(pk=pallet_id, unloaded_at__isnull=False).exists())
        self.assertEqual(self.load().status_code, 201)  # same number, barcode and location again

    def test_second_unload_is_409_and_unknown_pallet_is_404(self):
        url = f"/api/pallets/{self.load().data['id']}/unload/"
        self.assertEqual(self.as_user(self.tech).post(url).status_code, 200)
        self.assertEqual(self.client.post(url).status_code, 409)
        self.assertEqual(self.client.post("/api/pallets/999999/unload/").status_code, 404)


class ReadOnlyViewTests(ApiTestCase):
    def test_map_lists_25_locations_with_a1_as_transfer_point(self):
        cells = self.as_user(self.auditor).get("/api/locations/").data
        self.assertEqual(len(cells), 25)
        self.assertEqual([c["code"] for c in cells if c["kind"] == "TRANSFER"], ["A1"])

    def test_shuttle_status_comes_from_the_database(self):
        Shuttle.objects.create(code="SH-01", status=Shuttle.Status.CHARGING, battery_percent=42)
        data = self.as_user(self.tech).get("/api/shuttles/").data
        self.assertEqual([(s["code"], s["status"], s["battery_percent"]) for s in data], [("SH-01", "CHARGING", 42)])

    def test_dashboard_counts_and_seven_day_history(self):
        today = timezone.localdate()

        def noon(days_ago):
            return timezone.make_aware(datetime.combine(today - timedelta(days=days_ago), time(12)))

        def stay(code, loaded_at, unloaded_at=None):
            Pallet.objects.create(
                pallet_number=code, barcode=code, product_name="x", quantity=1,
                location_id=code, loaded_at=loaded_at, unloaded_at=unloaded_at,
            )

        stay("B1", noon(10))  # in stock all week
        stay("B2", noon(3), noon(1))  # in stock at the end of days -3 and -2, gone by the end of day -1
        stay("B3", timezone.now())  # loaded today
        data = self.as_user(self.auditor).get("/api/dashboard/").data
        self.assertEqual(
            (data["storage_locations"], data["occupied"], data["free"], data["occupancy_percent"]),
            (24, 2, 22, 8.3),
        )
        self.assertEqual([day["occupied"] for day in data["history"]], [1, 1, 1, 2, 2, 1, 2])
        self.assertEqual([day["free"] for day in data["history"]], [23, 23, 23, 22, 22, 23, 22])
        self.assertEqual(data["history"][-1]["date"], today.isoformat())


class UserAdminTests(ApiTestCase):
    def test_admin_creates_user_who_can_log_in(self):
        payload = {"username": "new.tech", "password": "a-long-enough-pass", "role": "TECHNICIAN"}
        response = self.as_user(self.admin).post("/api/users/", payload, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertNotIn("password", response.data)
        credentials = {"username": "new.tech", "password": "a-long-enough-pass"}
        login = self.as_user(None).post("/api/auth/login/", credentials, format="json")
        self.assertEqual(login.data["user"]["role"], "TECHNICIAN")

    def test_invalid_users_and_admin_role_are_rejected(self):
        cases = [
            ({"username": "x1", "password": "a-long-enough-pass", "role": "ADMIN"}, "role"),
            ({"username": "x2", "password": "short", "role": "AUDITOR"}, "password"),
            ({"username": "tech", "password": "a-long-enough-pass", "role": "AUDITOR"}, "username"),
        ]
        for payload, field in cases:
            with self.subTest(field=field):
                response = self.as_user(self.admin).post("/api/users/", payload, format="json")
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data)
        response = self.client.patch(f"/api/users/{self.tech.pk}/", {"role": "ADMIN"}, format="json")
        self.assertEqual(response.status_code, 400)

    def test_role_password_and_access_changes_end_sessions(self):
        url = f"/api/users/{self.tech.pk}/"
        for change in ({"role": "AUDITOR"}, {"password": "brand-new-pass-456"}, {"is_active": False}):
            with self.subTest(change=change):
                token = Token.objects.get_or_create(user=self.tech)[0]
                self.assertEqual(self.as_user(self.admin).patch(url, change, format="json").status_code, 200)
                old_session = self.as_user(None)
                old_session.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
                self.assertEqual(old_session.get("/api/locations/").status_code, 401)
        self.tech.refresh_from_db()
        self.assertEqual((self.tech.role, self.tech.is_active), ("AUDITOR", False))
        self.assertTrue(self.tech.check_password("brand-new-pass-456"))

    def test_admin_and_demo_accounts_are_protected(self):
        with self.settings(DEMO_USERNAMES={"auditor"}):
            for target in (self.admin, self.auditor):
                with self.subTest(target=target.username):
                    response = self.as_user(self.admin).patch(f"/api/users/{target.pk}/", {"is_active": False}, format="json")
                    self.assertEqual(response.status_code, 403)
            listing = {u["username"]: u["protected"] for u in self.client.get("/api/users/").data}
        self.assertEqual(listing, {"admin": True, "auditor": True, "tech": False})


class CorsTests(ApiTestCase):
    def test_local_ui_origins_are_allowed_and_others_are_not(self):
        for origin, allowed in [
            ("http://localhost:5173", True),
            ("http://127.0.0.1:4173", True),
            ("https://evil.example", False),
        ]:
            with self.subTest(origin=origin):
                response = self.client.options(
                    "/api/locations/",
                    HTTP_ORIGIN=origin,
                    HTTP_ACCESS_CONTROL_REQUEST_METHOD="GET",
                    HTTP_ACCESS_CONTROL_REQUEST_HEADERS="authorization",
                )
                self.assertEqual(response.headers.get("Access-Control-Allow-Origin") == origin, allowed)
