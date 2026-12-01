from django.conf import settings
from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

TRANSFER_POINT = "A1"


class User(AbstractUser):
    """The role is the only authorization attribute; is_staff/is_superuser are unused."""

    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        AUDITOR = "AUDITOR", "Auditor"
        TECHNICIAN = "TECHNICIAN", "Technician"

    # Least privilege by default: a user created without a role is read-only.
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.AUDITOR)


class Location(models.Model):
    """One of the 25 floor cells A1-E5, created by migration 0002."""

    class Kind(models.TextChoices):
        TRANSFER = "TRANSFER", "Transfer point"
        STORAGE = "STORAGE", "Storage"

    # Column letter + row number, e.g. "B2".
    code = models.CharField(max_length=2, primary_key=True)
    kind = models.CharField(max_length=8, choices=Kind.choices)

    class Meta:
        ordering = ["code"]


class Pallet(models.Model):
    """One stay of a pallet in the warehouse.

    Loading creates a row at a storage location. Unloading sets unloaded_at,
    which frees the location and removes the pallet from stock in one step:
    the pallet passes through A1 on its way out, so there is no tray to clear.
    Finished stays are kept because they are the source of the 7-day history.
    """

    pallet_number = models.CharField(max_length=32)
    barcode = models.CharField(max_length=64)
    product_name = models.CharField(max_length=120)
    quantity = models.PositiveIntegerField()
    location = models.ForeignKey(Location, on_delete=models.PROTECT, related_name="pallets")
    loaded_at = models.DateTimeField(default=timezone.now)
    loaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )
    unloaded_at = models.DateTimeField(null=True)  # NULL means still in stock
    unloaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        constraints = [
            models.CheckConstraint(condition=Q(quantity__gt=0), name="pallet_quantity_positive"),
            # A1 is a transient transfer point, never a storage destination.
            models.CheckConstraint(
                condition=~Q(location=TRANSFER_POINT), name="pallet_not_at_transfer_point"
            ),
            models.CheckConstraint(
                condition=Q(unloaded_at__isnull=True) | Q(unloaded_at__gte=F("loaded_at")),
                name="pallet_unloaded_after_loaded",
            ),
            # Partial unique indexes: the rules cover only pallets in stock, so a
            # location, pallet number or barcode can be reused after unloading.
            models.UniqueConstraint(
                fields=["location"],
                condition=Q(unloaded_at__isnull=True),
                name="one_pallet_per_location",
            ),
            models.UniqueConstraint(
                fields=["pallet_number"],
                condition=Q(unloaded_at__isnull=True),
                name="unique_in_stock_pallet_number",
            ),
            models.UniqueConstraint(
                fields=["barcode"],
                condition=Q(unloaded_at__isnull=True),
                name="unique_in_stock_barcode",
            ),
        ]


class Shuttle(models.Model):
    """Read-only in the app; the values are stored by the seed command."""

    class Status(models.TextChoices):
        IDLE = "IDLE", "Idle"
        BUSY = "BUSY", "Busy"
        CHARGING = "CHARGING", "Charging"
        OFFLINE = "OFFLINE", "Offline"

    code = models.CharField(max_length=16, unique=True)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.IDLE)
    battery_percent = models.PositiveSmallIntegerField()
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=Q(battery_percent__lte=100), name="shuttle_battery_max_100"
            ),
        ]
