
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory

from garmin_personal_api import (
    GarminPersonalApiClient,
    PersonalApiAuthenticator,
)


GARMIN_TIMEOUT = 60


@contextmanager
def garmin_client(api_key: str):
    """
    Создаёт изолированную сессию Garmin Personal API.

    API-ключ передаётся явно.
    Bearer Token хранится во временной директории.
    HTTP-сессии и временные файлы очищаются
    после выхода из контекстного менеджера.
    """

    if not isinstance(api_key, str) or not api_key.strip():
        raise ValueError("Не указан Garmin API Key.")

    api_key = api_key.strip()

    with TemporaryDirectory(prefix="atlas_garmin_") as temp_dir:

        token_cache = Path(temp_dir) / "bearer_token.json"

        with PersonalApiAuthenticator(
            timeout=GARMIN_TIMEOUT,
            bearer_token_cache_file=token_cache,
        ) as authenticator:

            token = authenticator.obtain_token(api_key)

            with GarminPersonalApiClient(
                bearer_token=token.access_token,
                timeout=GARMIN_TIMEOUT,
            ) as client:

                yield client
