
import fcntl
import hashlib
import time
from pathlib import Path

import requests

from django.conf import settings
from django.core.cache import caches


class GeocodingError(Exception):
    pass


def geocode_city(country, city):
    """Определяет координаты города с кешированием."""

    country = country.strip()
    city = city.strip()

    if not country or not city:
        raise GeocodingError(
            "Необходимо указать страну и город."
        )

    cache = caches["geocoding"]

    normalized_query = (
        f"{settings.GEOCODING_URL}|"
        f"{country.casefold()}|{city.casefold()}"
    )

    query_hash = hashlib.sha256(
        normalized_query.encode("utf-8")
    ).hexdigest()

    cache_key = f"geocoding:city:{query_hash}"

    cached = cache.get(cache_key)

    if cached is not None:
        return cached["result"]

    lock_directory = Path(settings.BASE_DIR) / ".cache"
    lock_directory.mkdir(parents=True, exist_ok=True)

    lock_path = lock_directory / "geocoding.lock"

    with lock_path.open("a+") as lock_file:
        fcntl.flock(lock_file, fcntl.LOCK_EX)

        try:
            # Повторная проверка кеша после получения блокировки.

            cached = cache.get(cache_key)

            if cached is not None:
                return cached["result"]

            lock_file.seek(0)

            try:
                last_request = float(
                    lock_file.read().strip() or 0
                )
            except ValueError:
                last_request = 0

            elapsed = time.monotonic() - last_request

            if 0 <= elapsed < settings.GEOCODING_MIN_INTERVAL:
                time.sleep(
                    settings.GEOCODING_MIN_INTERVAL - elapsed
                )

            try:
                response = requests.get(
                    settings.GEOCODING_URL,
                    params={
                        "city": city,
                        "country": country,
                        "format": "jsonv2",
                        "limit": 1,
                        "addressdetails": 1,
                    },
                    headers={
                        "User-Agent": settings.GEOCODING_USER_AGENT,
                    },
                    timeout=settings.GEOCODING_TIMEOUT,
                    allow_redirects=False,
                )

                response.raise_for_status()

                if response.status_code != 200:
                    raise GeocodingError(
                        "Неожиданный ответ сервиса геокодирования."
                    )

                data = response.json()

            except (requests.RequestException, ValueError) as error:
                raise GeocodingError(
                    "Сервис геокодирования временно недоступен."
                ) from error

            finally:
                lock_file.seek(0)
                lock_file.truncate()
                lock_file.write(str(time.monotonic()))
                lock_file.flush()

            if not isinstance(data, list):
                raise GeocodingError(
                    "Некорректный ответ сервиса геокодирования."
                )

            if not data:
                cache.set(
                    cache_key,
                    {"result": None},
                    timeout=60 * 60 * 24,
                )

                return None

            item = data[0]

            try:
                latitude = float(item["lat"])
                longitude = float(item["lon"])

                if not (
                    -90 <= latitude <= 90
                    and -180 <= longitude <= 180
                ):
                    raise ValueError("Invalid coordinates")

                result = {
                    "latitude": round(latitude, 6),
                    "longitude": round(longitude, 6),
                    "display_name": item.get("display_name", ""),
                }

            except (KeyError, TypeError, ValueError) as error:
                raise GeocodingError(
                    "Не удалось получить корректные координаты."
                ) from error

            cache.set(
                cache_key,
                {"result": result},
                timeout=settings.GEOCODING_CACHE_TTL,
            )

            return result

        finally:
            fcntl.flock(lock_file, fcntl.LOCK_UN)
