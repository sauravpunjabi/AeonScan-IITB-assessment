import logging
from datetime import datetime, time, timedelta

from django.db import DatabaseError, IntegrityError, transaction
from django.db.models import Q
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.http import require_safe
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.authtoken.views import ObtainAuthToken
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import exception_handler as drf_exception_handler
from rest_framework.views import set_rollback

from .models import Location, Pallet, Shuttle, User
from .permissions import ADMINS, ANY_ROLE, DASHBOARD_VIEWERS, STOCK_OPERATORS, is_protected
from .serializers import LoadSerializer, PalletSerializer, ShuttleSerializer, UserSerializer

logger = logging.getLogger(__name__)


@require_safe
def health(request):
    """Unauthenticated readiness check: the database is reachable and migrated."""
    try:
        Location.objects.exists()
    except DatabaseError:
        return JsonResponse({"status": "unavailable"}, status=503)
    return JsonResponse({"status": "ok"})


def exception_handler(exc, context):
    """A database integrity error means a concurrent request changed the same data
    first (e.g. two loads racing for one location). Its transaction has already
    rolled back as the atomic block exited, so answer 409 instead of 500."""
    if isinstance(exc, IntegrityError):
        logger.warning("Integrity conflict answered with 409: %s", exc)  # keeps real bugs visible
        set_rollback()
        return Response(
            {"detail": "Someone else changed this just now. Refresh and try again."},
            status=status.HTTP_409_CONFLICT,
        )
    return drf_exception_handler(exc, context)


class LoginView(ObtainAuthToken):
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)  # also rejects deactivated users
        user = serializer.validated_data["user"]
        token, _ = Token.objects.get_or_create(user=user)
        return Response(
            {"token": token.key, "user": {"id": user.id, "username": user.username, "role": user.role}}
        )


@api_view(["POST"])
def logout(request):
    request.auth.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(["GET"])
@permission_classes([ANY_ROLE])
def locations(request):
    in_stock = {
        pallet.location_id: pallet
        for pallet in Pallet.objects.filter(unloaded_at__isnull=True).select_related("loaded_by")
    }
    return Response(
        [
            {
                "code": location.code,
                "kind": location.kind,
                "pallet": PalletSerializer(in_stock[location.code]).data if location.code in in_stock else None,
            }
            for location in Location.objects.all()
        ]
    )


def stock_conflicts(data):
    """Field errors for a load that clashes with pallets currently in stock."""
    in_stock = Pallet.objects.filter(unloaded_at__isnull=True)
    errors = {}
    if occupant := in_stock.filter(location=data["location"]).first():
        errors["location"] = [f"{occupant.location_id} already holds pallet {occupant.pallet_number}."]
    if same := in_stock.filter(pallet_number=data["pallet_number"]).first():
        errors["pallet_number"] = [f"Pallet {same.pallet_number} is already in stock at {same.location_id}."]
    if same := in_stock.filter(barcode=data["barcode"]).first():
        errors["barcode"] = [
            f"Barcode {same.barcode} is already in stock on pallet {same.pallet_number} at {same.location_id}."
        ]
    return errors


@api_view(["POST"])
@permission_classes([STOCK_OPERATORS])
def load(request):
    """Palletize at A1 and move the pallet straight to the destination (instant shuttle)."""
    serializer = LoadSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    # On SQLite this transaction starts with BEGIN IMMEDIATE, so concurrent loads queue
    # here and the checks see every committed load. On Postgres a load can slip between
    # check and insert; a unique index then rejects it and exception_handler answers 409.
    with transaction.atomic():
        conflicts = stock_conflicts(data)
        if conflicts:
            return Response(conflicts, status=status.HTTP_409_CONFLICT)
        pallet = Pallet.objects.create(**data, loaded_by=request.user)
    return Response(PalletSerializer(pallet).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([STOCK_OPERATORS])
def unload(request, pk):
    """The shuttle returns the pallet to A1 and it leaves stock in the same step."""
    # A conditional update is atomic: of two concurrent unloads only one matches the row.
    with transaction.atomic():
        unloaded = Pallet.objects.filter(pk=pk, unloaded_at__isnull=True).update(
            unloaded_at=timezone.now(), unloaded_by=request.user
        )
    pallet = get_object_or_404(Pallet.objects.select_related("loaded_by", "unloaded_by"), pk=pk)
    if not unloaded:
        return Response(
            {"detail": f"Pallet {pallet.pallet_number} has already been unloaded."},
            status=status.HTTP_409_CONFLICT,
        )
    return Response(PalletSerializer(pallet).data)


@api_view(["GET"])
@permission_classes([ANY_ROLE])
def shuttles(request):
    return Response(ShuttleSerializer(Shuttle.objects.order_by("code"), many=True).data)


@api_view(["GET"])
@permission_classes([DASHBOARD_VIEWERS])
def dashboard(request):
    storage = Location.objects.filter(kind=Location.Kind.STORAGE).count()
    occupied = Pallet.objects.filter(unloaded_at__isnull=True).count()
    return Response(
        {
            "storage_locations": storage,
            "occupied": occupied,
            "free": storage - occupied,
            "occupancy_percent": round(100 * occupied / storage, 1),
            "history": occupancy_history(storage, occupied),
        }
    )


def occupancy_history(storage, occupied_now, days=7):
    """Occupied storage locations at the end of each of the last `days` days
    (midnight in TIME_ZONE), oldest first; today's value is the live count.
    A pallet stay counts at instant t if loaded before t and not unloaded before t."""
    today = timezone.localdate()
    history = []
    for days_ago in range(days - 1, 0, -1):
        day = today - timedelta(days=days_ago)
        end = timezone.make_aware(datetime.combine(day + timedelta(days=1), time.min))
        occupied = Pallet.objects.filter(
            Q(unloaded_at__isnull=True) | Q(unloaded_at__gte=end), loaded_at__lt=end
        ).count()
        history.append({"date": day.isoformat(), "occupied": occupied, "free": storage - occupied})
    history.append({"date": today.isoformat(), "occupied": occupied_now, "free": storage - occupied_now})
    return history


@api_view(["GET", "POST"])
@permission_classes([ADMINS])
def users(request):
    if request.method == "GET":
        return Response(UserSerializer(User.objects.order_by("username"), many=True).data)
    serializer = UserSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["PATCH"])
@permission_classes([ADMINS])
def user_detail(request, pk):
    user = get_object_or_404(User, pk=pk)
    if is_protected(user):
        return Response(
            {"detail": "Admin and demo accounts can't be changed here."},
            status=status.HTTP_403_FORBIDDEN,
        )
    serializer = UserSerializer(user, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)
