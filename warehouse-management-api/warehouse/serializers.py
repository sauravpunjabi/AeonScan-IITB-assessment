from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework.authtoken.models import Token

from .models import Location, Pallet, Shuttle, User
from .permissions import is_protected


class PalletSerializer(serializers.ModelSerializer):
    loaded_by = serializers.SlugRelatedField(slug_field="username", read_only=True)
    unloaded_by = serializers.SlugRelatedField(slug_field="username", read_only=True)

    class Meta:
        model = Pallet
        fields = [
            "id",
            "pallet_number",
            "barcode",
            "product_name",
            "quantity",
            "location",
            "loaded_at",
            "loaded_by",
            "unloaded_at",
            "unloaded_by",
        ]


class LoadSerializer(serializers.Serializer):
    """Input rules for a load (400). Clashes with current stock are 409s, checked in the view."""

    pallet_number = serializers.CharField(max_length=32)
    barcode = serializers.CharField(max_length=64)
    product_name = serializers.CharField(max_length=120)
    quantity = serializers.IntegerField(min_value=1, max_value=1_000_000)
    location = serializers.CharField(max_length=2)

    def validate_location(self, code):
        location = Location.objects.filter(code=code.upper()).first()
        if location is None:
            raise serializers.ValidationError(f"{code} is not a location in this warehouse.")
        if location.kind != Location.Kind.STORAGE:
            raise serializers.ValidationError(
                f"{location.code} is the transfer point, not a storage location."
            )
        return location


class ShuttleSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shuttle
        fields = ["code", "status", "battery_percent", "updated_at"]


class UserSerializer(serializers.ModelSerializer):
    """Admins create and manage auditor and technician accounts."""

    role = serializers.ChoiceField(choices=[User.Role.AUDITOR, User.Role.TECHNICIAN])
    password = serializers.CharField(write_only=True, max_length=128, trim_whitespace=False)
    protected = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "role", "is_active", "password", "protected"]

    def get_protected(self, user):
        return is_protected(user)

    def validate(self, attrs):
        if "password" in attrs:
            user = self.instance or User(username=attrs.get("username", ""))
            try:
                validate_password(attrs["password"], user)
            except DjangoValidationError as exc:
                raise serializers.ValidationError({"password": exc.messages})
        return attrs

    def create(self, data):
        return User.objects.create_user(**data)

    def update(self, user, data):
        password = data.pop("password", None)
        for field, value in data.items():
            setattr(user, field, value)
        if password:
            user.set_password(password)
        user.save()
        # Any change to an account ends its sessions; the next login gets the new rights.
        Token.objects.filter(user=user).delete()
        return user
