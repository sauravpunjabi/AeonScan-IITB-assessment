"""Settings come from environment variables, so the same code runs locally,
under the evaluator and on the hosted demo."""

import os
import secrets
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent

# The evaluator supplies no secret key. A random per-process key is safe here
# because auth tokens are stored in the database and nothing else is signed.
# The hosted deployment sets a fixed DJANGO_SECRET_KEY.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY") or secrets.token_urlsafe(50)
DEBUG = os.environ.get("DJANGO_DEBUG", "").lower() in ("1", "true", "yes")
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
    if host.strip()
]

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "corsheaders",
    "rest_framework",
    "rest_framework.authtoken",
    "warehouse",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# Local and evaluation runs use SQLite at SQLITE_PATH. The hosted demo sets
# DATABASE_URL (Postgres). An explicit SQLITE_PATH always wins.
if os.environ.get("DATABASE_URL") and not os.environ.get("SQLITE_PATH"):
    DATABASES = {"default": dj_database_url.config(conn_max_age=600, conn_health_checks=True)}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.environ.get("SQLITE_PATH") or BASE_DIR / "db.sqlite3",
            "OPTIONS": {
                # Take the write lock when a transaction starts and wait up to
                # 20 s for it, so concurrent writers queue instead of failing
                # half-way through with "database is locked".
                "transaction_mode": "IMMEDIATE",
                "timeout": 20,
            },
        }
    }

AUTH_USER_MODEL = "warehouse.User"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 12},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.TokenAuthentication"],
    # Closed by default: an endpoint needs a logged-in user unless it opts out.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_THROTTLE_RATES": {"login": "20/minute"},
    # Who counts as "one client" for the login limit. 0 (default) uses the socket
    # address and ignores X-Forwarded-For, which any client can forge. Behind proxies
    # that each append to X-Forwarded-For, set TRUSTED_PROXY_COUNT to their number,
    # verified on that host: a count that is too high lets forged entries through.
    # ponytail: the login limit is counted per process (default memory cache); use a shared cache if run with several workers.
    "NUM_PROXIES": int(os.environ.get("TRUSTED_PROXY_COUNT", "0")),
    "EXCEPTION_HANDLER": "warehouse.views.exception_handler",
}

# The UI may run on localhost or 127.0.0.1 on any port during evaluation; the
# hosted UI origin comes from CORS_ALLOWED_ORIGINS. Tokens travel in a header,
# not a cookie, so no browser credentials are shared across origins.
CORS_ALLOWED_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in os.environ.get("CORS_ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]
CORS_ALLOWED_ORIGIN_REGEXES = [r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"]

# The fixed evaluator accounts, created or updated by `manage.py seed_demo` with the
# EVAL_<ROLE>_PASSWORD values. They can't be changed through the API, so one reviewer
# can't lock the others out of the shared hosted demo.
DEMO_ACCOUNTS = {"ADMIN": "demo_admin", "AUDITOR": "demo_auditor", "TECHNICIAN": "demo_technician"}
DEMO_USERNAMES = set(DEMO_ACCOUNTS.values())

LANGUAGE_CODE = "en-us"
# Day boundaries for the 7-day history are midnight in this time zone.
TIME_ZONE = "Asia/Kolkata"
USE_I18N = False
USE_TZ = True
