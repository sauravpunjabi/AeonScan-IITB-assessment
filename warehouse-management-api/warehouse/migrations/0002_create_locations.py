from django.db import migrations

# The floor is fixed by the brief: columns A-E, rows 1-5, A1 is the transfer point.
CODES = [f"{column}{row}" for column in "ABCDE" for row in range(1, 6)]


def create_locations(apps, schema_editor):
    Location = apps.get_model("warehouse", "Location")
    Location.objects.bulk_create(
        Location(code=code, kind="TRANSFER" if code == "A1" else "STORAGE") for code in CODES
    )


def delete_locations(apps, schema_editor):
    # Pallets reference locations with PROTECT, so this refuses while any exist.
    apps.get_model("warehouse", "Location").objects.filter(code__in=CODES).delete()


class Migration(migrations.Migration):
    dependencies = [("warehouse", "0001_initial")]

    operations = [migrations.RunPython(create_locations, delete_locations)]
