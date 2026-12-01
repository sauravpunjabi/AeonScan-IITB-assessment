from datetime import timedelta

from django.core.management import call_command
from django.db import IntegrityError, connection, transaction
from django.test import TestCase, TransactionTestCase
from django.utils import timezone

from .models import Location, Pallet, Shuttle, User


class GridTests(TestCase):
    def test_migration_creates_5x5_grid_with_a1_as_only_transfer_point(self):
        codes = {f"{column}{row}" for column in "ABCDE" for row in range(1, 6)}
        self.assertEqual(set(Location.objects.values_list("code", flat=True)), codes)
        transfer = Location.objects.filter(kind=Location.Kind.TRANSFER)
        self.assertEqual([location.code for location in transfer], ["A1"])
        self.assertEqual(Location.objects.filter(kind=Location.Kind.STORAGE).count(), 24)


class LocationMigrationTests(TransactionTestCase):
    serialized_rollback = True  # restore the 25 locations for any test that runs after this one

    def test_locations_migration_can_be_unapplied_and_reapplied(self):
        call_command("migrate", "warehouse", "0001", verbosity=0)
        self.assertEqual(Location.objects.count(), 0)
        call_command("migrate", "warehouse", verbosity=0)
        self.assertEqual(Location.objects.count(), 25)


class PalletConstraintTests(TestCase):
    """The business rules hold in the database even if application checks are bypassed."""

    def setUp(self):
        self.technician = User.objects.create_user("tech", role=User.Role.TECHNICIAN)

    def load(self, **overrides):
        fields = {
            "pallet_number": "PAL-1",
            "barcode": "BC-1",
            "product_name": "Widgets",
            "quantity": 5,
            "location_id": "B2",
            "loaded_by": self.technician,
        }
        return Pallet.objects.create(**(fields | overrides))

    def assertRejected(self, **overrides):
        # The savepoint rolls back only the failed write; the transaction stays usable.
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.load(**overrides)
            connection.check_constraints()  # foreign keys are checked at commit; force it now

    def test_location_holds_one_pallet(self):
        self.load()
        self.assertRejected(pallet_number="PAL-2", barcode="BC-2")
        self.assertEqual(Pallet.objects.count(), 1)  # the connection still works afterwards

    def test_pallet_number_and_barcode_are_unique_in_stock(self):
        self.load()
        self.assertRejected(location_id="C3", barcode="BC-2")
        self.assertRejected(location_id="C3", pallet_number="PAL-2")

    def test_unloading_frees_location_number_and_barcode(self):
        pallet = self.load()
        pallet.unloaded_at = timezone.now()
        pallet.save()
        self.load()  # same location, pallet number and barcode: allowed again

    def test_transfer_point_never_holds_stock(self):
        self.assertRejected(location_id="A1")

    def test_quantity_must_be_positive(self):
        self.assertRejected(quantity=0)

    def test_location_must_exist(self):
        self.assertRejected(location_id="F9")

    def test_unload_cannot_precede_load(self):
        now = timezone.now()
        self.assertRejected(loaded_at=now, unloaded_at=now - timedelta(minutes=1))


class ShuttleConstraintTests(TestCase):
    def test_battery_percent_cannot_exceed_100(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Shuttle.objects.create(code="SH-01", battery_percent=101)


class HealthTests(TestCase):
    def test_health_needs_no_login(self):
        response = self.client.get("/health/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
