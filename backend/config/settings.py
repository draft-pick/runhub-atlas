import os

from pathlib import Path
from dotenv import load_dotenv
from django.core.exceptions import ImproperlyConfigured


BASE_DIR = Path(__file__).resolve().parent.parent

load_dotenv(BASE_DIR / ".env", override=False)


# ============================================================
# ENVIRONMENT HELPERS
# ============================================================

def env_bool(name, default=False):
    value = os.getenv(name)

    if value is None:
        return default

    return value.strip().lower() in {
        "1",
        "true",
        "yes",
        "on",
    }


def env_list(name, default=""):
    return [
        value.strip()
        for value in os.getenv(name, default).split(",")
        if value.strip()
    ]


# ============================================================
# SECURITY
# ============================================================

DEBUG = env_bool("DJANGO_DEBUG", False)

SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "")

if not SECRET_KEY:
    raise ImproperlyConfigured(
        "DJANGO_SECRET_KEY is not configured."
    )

GARMIN_ENCRYPTION_KEY = os.getenv(
    "GARMIN_ENCRYPTION_KEY",
    "",
)

if not DEBUG and not GARMIN_ENCRYPTION_KEY:
    raise ImproperlyConfigured(
        "GARMIN_ENCRYPTION_KEY is not configured."
    )


ALLOWED_HOSTS = env_list(
    "DJANGO_ALLOWED_HOSTS",
    "localhost,127.0.0.1,[::1]"
    if DEBUG
    else "atlas.runhub.fun",
)

CSRF_TRUSTED_ORIGINS = env_list(
    "DJANGO_CSRF_TRUSTED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173"
    if DEBUG
    else "https://atlas.runhub.fun",
)


# ============================================================
# HTTPS & COOKIES
# ============================================================

SESSION_COOKIE_SECURE = not DEBUG
CSRF_COOKIE_SECURE = not DEBUG

SESSION_COOKIE_HTTPONLY = True
CSRF_COOKIE_HTTPONLY = False

SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"

SECURE_CONTENT_TYPE_NOSNIFF = True

SECURE_REFERRER_POLICY = "same-origin"

X_FRAME_OPTIONS = "DENY"

SECURE_SSL_REDIRECT = not DEBUG

SECURE_PROXY_SSL_HEADER = (
    None
    if DEBUG
    else ("HTTP_X_FORWARDED_PROTO", "https")
)

SECURE_HSTS_SECONDS = 0 if DEBUG else 3600

SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_HSTS_PRELOAD = False


# ============================================================
# APPLICATIONS
# ============================================================

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",

    "rest_framework",

    "accounts",
    "races",
    "records",
]


MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]


ROOT_URLCONF = "config.urls"

WSGI_APPLICATION = "config.wsgi.application"


# ============================================================
# TEMPLATES
# ============================================================

TEMPLATES = [
    {
        "BACKEND": (
            "django.template.backends.django.DjangoTemplates"
        ),
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]


# ============================================================
# DATABASE
# ============================================================

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": Path(
            os.getenv(
                "DJANGO_DB_PATH",
                str(BASE_DIR / "db.sqlite3"),
            )
        ),
        "OPTIONS": {
            "timeout": 20,
        },
    },
}


# ============================================================
# AUTHENTICATION
# ============================================================

AUTH_USER_MODEL = "accounts.User"

AUTH_PASSWORD_VALIDATORS = [
    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "UserAttributeSimilarityValidator"
        ),
    },
    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "MinimumLengthValidator"
        ),
    },
    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "CommonPasswordValidator"
        ),
    },
    {
        "NAME": (
            "django.contrib.auth.password_validation."
            "NumericPasswordValidator"
        ),
    },
]


# ============================================================
# DJANGO REST FRAMEWORK
# ============================================================

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": [
        "rest_framework.permissions.IsAuthenticated",
    ],
}

if not DEBUG:
    REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = [
        "rest_framework.renderers.JSONRenderer",
    ]


# ============================================================
# INTERNATIONALIZATION
# ============================================================

LANGUAGE_CODE = "ru"

TIME_ZONE = "Europe/Moscow"

USE_I18N = True

USE_TZ = True


# ============================================================
# STATIC FILES
# ============================================================

STATIC_URL = "/static/"

STATIC_ROOT = Path(
    os.getenv(
        "DJANGO_STATIC_ROOT",
        str(BASE_DIR / "staticfiles"),
    )
)


# ============================================================
# PRIVATE MEDIA FILES
# ============================================================

MEDIA_ROOT = Path(
    os.getenv(
        "DJANGO_MEDIA_ROOT",
        str(BASE_DIR / "media"),
    )
)

# Этот URL не публикуется напрямую через Django или Nginx.
# Доступ к фотографиям предоставляется через защищённый API.
MEDIA_URL = "/private-media/"

STORAGES = {
    "default": {
        "BACKEND": (
            "django.core.files.storage.FileSystemStorage"
        ),
    },
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
        ),
    },
}

FILE_UPLOAD_PERMISSIONS = 0o640

FILE_UPLOAD_DIRECTORY_PERMISSIONS = 0o750


# ============================================================
# FILE UPLOADS
# ============================================================

# Файлы больше 1 МБ временно записываются на диск.
FILE_UPLOAD_MAX_MEMORY_SIZE = 1024 * 1024

# Ограничение размера обычных данных запроса.
# Не является ограничением размера загружаемого файла.
DATA_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024


# ============================================================
# RACE PHOTO GALLERY
# ============================================================

# Максимальный размер входного файла — 10 МБ.
RACE_PHOTO_MAX_UPLOAD_SIZE = 10 * 1024 * 1024

# Защита от чрезмерно больших декодированных изображений.
RACE_PHOTO_MAX_PIXELS = 20_000_000

# Максимальная сторона основной фотографии.
RACE_PHOTO_MAX_DIMENSION = 1920

# Максимальная сторона миниатюры.
RACE_PHOTO_THUMBNAIL_SIZE = 480

# Размер квадратной фотографии для карты.
RACE_PHOTO_MARKER_SIZE = 128

# Качество WebP.
RACE_PHOTO_WEBP_QUALITY = 82

RACE_PHOTO_THUMBNAIL_QUALITY = 78

RACE_PHOTO_MARKER_QUALITY = 80

# Скорость и степень сжатия WebP: от 0 до 6.
RACE_PHOTO_WEBP_METHOD = 4

# Допустимые форматы входных изображений.
RACE_PHOTO_ALLOWED_FORMATS = (
    "JPEG",
    "PNG",
    "WEBP",
)


# ============================================================
# DEFAULT PRIMARY KEY
# ============================================================

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"


# ============================================================
# GEOCODING
# ============================================================

GEOCODING_URL = os.getenv(
    "GEOCODING_URL",
    "https://nominatim.openstreetmap.org/search",
)

GEOCODING_USER_AGENT = (
    "RUNHUB-Atlas/1.0 (https://atlas.runhub.fun)"
)

GEOCODING_TIMEOUT = 10

GEOCODING_CACHE_TTL = 60 * 60 * 24 * 365

GEOCODING_MIN_INTERVAL = 1.1


# ============================================================
# CACHE
# ============================================================

CACHES = {
    "default": {
        "BACKEND": (
            "django.core.cache.backends.locmem.LocMemCache"
        ),
    },
    "geocoding": {
        "BACKEND": (
            "django.core.cache.backends.filebased.FileBasedCache"
        ),
        "LOCATION": BASE_DIR / ".cache" / "geocoding",
        "TIMEOUT": GEOCODING_CACHE_TTL,
        "OPTIONS": {
            "MAX_ENTRIES": 10000,
        },
    },
}


# ============================================================
# LOGGING
# ============================================================

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,

    "formatters": {
        "standard": {
            "format": (
                "{asctime} {levelname} "
                "{name} {message}"
            ),
            "style": "{",
        },
    },

    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "standard",
        },
    },

    "root": {
        "handlers": ["console"],
        "level": "INFO",
    },

    "loggers": {
        "django": {
            "handlers": ["console"],
            "level": "INFO",
            "propagate": False,
        },
    },
}
