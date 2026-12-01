from django.conf import settings
from rest_framework.permissions import BasePermission

from .models import User

Role = User.Role


def allow(*roles):
    """Permission class admitting logged-in users whose role is in `roles`."""

    class RoleAllowed(BasePermission):
        message = "Your role does not allow this action."

        def has_permission(self, request, view):
            return bool(request.user and request.user.is_authenticated and request.user.role in roles)

    return RoleAllowed


# The role matrix. DRF checks these before a view runs: not logged in -> 401,
# wrong role -> 403, and nothing is read or changed.
ANY_ROLE = allow(Role.ADMIN, Role.AUDITOR, Role.TECHNICIAN)  # map, pallet details, shuttle
STOCK_OPERATORS = allow(Role.ADMIN, Role.TECHNICIAN)  # load, unload
DASHBOARD_VIEWERS = allow(Role.ADMIN, Role.AUDITOR)  # dashboard
ADMINS = allow(Role.ADMIN)  # user administration


def is_protected(user):
    """Admin accounts and the seeded demo accounts can't be changed through the API."""
    return user.role == Role.ADMIN or user.username in settings.DEMO_USERNAMES
