from datetime import datetime

from django.db import transaction
from django.utils import timezone

from garmin_personal_api import (
    GarminPersonalApiError,
    HttpError,
)

from requests.exceptions import RequestException

from records.models import (
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)

from .garmin_client import garmin_client

from .garmin_credentials import (
    normalize_api_key,
    save_api_key,
    delete_api_key,
    has_api_key,
    get_api_key,
)

from .garmin_identity import (
    get_garmin_owner_id,
    verify_owner_id,
    GarminIdentityUnavailableError,
    GarminIdentityMismatchError,
)

from .garmin_sync import garmin_sync_lock


# ============================================================
# EXCEPTIONS
# ============================================================

class GarminConnectionError(Exception):
    """Базовая ошибка подключения Garmin."""


class GarminInvalidKeyError(GarminConnectionError):
    """Недействительный ключ Garmin."""


class GarminUnavailableError(GarminConnectionError):
    """Сервис Garmin временно недоступен."""


class GarminAccountMismatchError(GarminConnectionError):
    """API Key принадлежит другому аккаунту Garmin."""


class GarminAccountUnverifiedError(GarminConnectionError):
    """Не удалось подтвердить владельца аккаунта Garmin."""


# ============================================================
# VALIDATION
# ============================================================

def validate_athlete(
    athlete,
    *,
    require_active: bool = True,
) -> None:
    """Проверяет аккаунт спортсмена."""

    if athlete is None or not getattr(athlete, "pk", None):

        raise GarminConnectionError(
            "Некорректный аккаунт спортсмена."
        )

    if require_active and not athlete.is_active:

        raise GarminConnectionError(
            "Аккаунт спортсмена неактивен."
        )


def validate_key_expiration(
    key_expires_at: datetime | None,
) -> None:
    """Проверяет срок действия Garmin API Key."""

    if key_expires_at is None:

        return

    if not isinstance(key_expires_at, datetime):

        raise GarminConnectionError(
            "Некорректный формат срока действия Garmin API Key."
        )

    if timezone.is_naive(key_expires_at):

        raise GarminConnectionError(
            "Срок действия ключа должен содержать часовой пояс."
        )

    if key_expires_at <= timezone.now():

        raise GarminConnectionError(
            "Срок действия Garmin API Key истёк."
        )


# ============================================================
# GARMIN ACCOUNT IDENTIFICATION
# ============================================================

def identify_garmin_account(
    api_key: str,
) -> int | None:
    """
    Проверяет API Key и определяет владельца Garmin.

    None означает, что Garmin не вернул тренировок,
    по которым можно определить владельца.
    """

    api_key = normalize_api_key(api_key)

    try:

        with garmin_client(api_key) as client:

            return get_garmin_owner_id(client)

    except HttpError as exc:

        if exc.status_code in (401, 403):

            raise GarminInvalidKeyError(
                "Garmin отклонил API Key."
            ) from None

        raise GarminUnavailableError(
            f"Ошибка Garmin API: HTTP {exc.status_code}."
        ) from None

    except GarminIdentityUnavailableError:

        raise GarminAccountUnverifiedError(
            "Не удалось определить владельца аккаунта Garmin."
        ) from None

    except GarminIdentityMismatchError:

        raise GarminAccountUnverifiedError(
            "Garmin вернул тренировки разных владельцев."
        ) from None

    except (GarminPersonalApiError, RequestException):

        raise GarminUnavailableError(
            "Не удалось подключиться к Garmin."
        ) from None


def validate_garmin_api_key(api_key: str) -> bool:
    """
    Проверяет авторизацию и доступ к тренировкам Garmin.

    Сохраняет прежний интерфейс функции.
    """

    identify_garmin_account(api_key)

    return True


# ============================================================
# EXISTING GARMIN DATA
# ============================================================

def has_existing_garmin_data(
    *,
    athlete,
    state: GarminSyncState,
) -> bool:
    """
    Проверяет наличие ранее импортированных данных.
    """

    if state.initial_sync_completed:

        return True

    if state.last_successful_sync_at is not None:

        return True

    if PersonalRecord.objects.filter(
        athlete=athlete,
    ).exists():

        return True

    return ProcessedActivity.objects.filter(
        athlete=athlete,
    ).exists()


def resolve_connection_owner_id(
    *,
    athlete,
    state: GarminSyncState,
    actual_owner_id: int | None,
) -> int | None:
    """
    Проверяет возможность подключения аккаунта Garmin.

    Не допускает автоматической привязки нового владельца
    к ранее импортированным данным неизвестного владельца.
    """

    expected_owner_id = state.garmin_owner_id

    # Аккаунт уже идентифицирован.

    if expected_owner_id is not None:

        try:

            return verify_owner_id(
                expected_owner_id=expected_owner_id,
                actual_owner_id=actual_owner_id,
            )

        except GarminIdentityMismatchError:

            raise GarminAccountMismatchError(
                "API Key принадлежит другому аккаунту Garmin."
            ) from None

        except GarminIdentityUnavailableError:

            raise GarminAccountUnverifiedError(
                "Не удалось подтвердить владельца аккаунта Garmin."
            ) from None

    # Старое подключение без сохранённого ownerId.
    # Нельзя автоматически присвоить существующие данные
    # владельцу нового API Key.

    if has_existing_garmin_data(
        athlete=athlete,
        state=state,
    ):

        raise GarminAccountUnverifiedError(
            "Существующие данные Garmin требуют "
            "подтверждения владельца."
        )

    # Первое подключение без ранее импортированных данных.
    # Если тренировок ещё нет, ownerId останется None.

    return actual_owner_id


# ============================================================
# CONNECTION
# ============================================================

def connect_garmin(
    *,
    athlete,
    api_key: str,
    key_expires_at: datetime | None = None,
) -> GarminSyncState:
    """
    Подключает Garmin к аккаунту спортсмена.

    Проверяет API Key и владельца аккаунта,
    сохраняет ключ в зашифрованном виде
    и активирует автоматическую синхронизацию.

    Существующие рекорды, обработанные тренировки
    и история синхронизации сохраняются.

    Ожидающие ручные запросы сбрасываются.
    """

    validate_athlete(athlete)

    api_key = normalize_api_key(api_key)

    validate_key_expiration(key_expires_at)

    with garmin_sync_lock():

        actual_owner_id = identify_garmin_account(
            api_key,
        )

        # Повторная проверка после сетевого запроса.

        validate_key_expiration(key_expires_at)

        with transaction.atomic():

            state, _ = GarminSyncState.objects.get_or_create(
                athlete=athlete,
            )

            owner_id = resolve_connection_owner_id(
                athlete=athlete,
                state=state,
                actual_owner_id=actual_owner_id,
            )

            # Ключ сохраняется только после проверки владельца.

            save_api_key(
                athlete=athlete,
                api_key=api_key,
            )

            state.garmin_owner_id = owner_id
            state.is_connected = True
            state.sync_enabled = True
            state.key_expires_at = key_expires_at

            state.key_status = GarminSyncState.KeyStatus.VALID
            state.key_checked_at = timezone.now()

            state.status = GarminSyncState.Status.IDLE
            state.last_error = ""

            # Отменяем запросы предыдущего подключения.

            state.manual_sync_requested_at = None

            # Сбрасываем этап синхронизации,
            # сохраняя статистику предыдущего запуска.

            state.sync_stage = GarminSyncState.SyncStage.IDLE

            state.save(
                update_fields=[
                    "garmin_owner_id",
                    "is_connected",
                    "sync_enabled",
                    "key_expires_at",
                    "key_status",
                    "key_checked_at",
                    "status",
                    "last_error",
                    "manual_sync_requested_at",
                    "sync_stage",
                    "updated_at",
                ]
            )

    return state


# ============================================================
# KEY VERIFICATION
# ============================================================

def verify_garmin_connection(
    *,
    athlete,
) -> GarminSyncState:
    """
    Проверяет сохранённый Garmin API Key.

    Выполняет реальный запрос к Garmin
    и проверяет принадлежность ключа аккаунту.

    Не запускает синхронизацию тренировок.
    Не изменяет рекорды и настройки подключения.
    """

    validate_athlete(athlete)

    with garmin_sync_lock():

        state = GarminSyncState.objects.filter(
            athlete=athlete,
        ).first()

        if state is None or not state.is_connected:

            raise GarminConnectionError(
                "Garmin не подключён."
            )

        # Получаем сохранённый ключ.
        # Ошибки расшифровки не являются ошибками Garmin API.

        api_key = get_api_key(
            athlete=athlete,
        )

        try:

            actual_owner_id = identify_garmin_account(
                api_key,
            )

            resolve_connection_owner_id(
                athlete=athlete,
                state=state,
                actual_owner_id=actual_owner_id,
            )

        except (
            GarminInvalidKeyError,
            GarminAccountMismatchError,
        ):

            key_status = GarminSyncState.KeyStatus.INVALID

        except (
            GarminUnavailableError,
            GarminAccountUnverifiedError,
        ):

            key_status = GarminSyncState.KeyStatus.UNAVAILABLE

        else:

            key_status = GarminSyncState.KeyStatus.VALID

        # Сохраняем результат проверки независимо
        # от текущего состояния синхронизации.

        state.key_status = key_status
        state.key_checked_at = timezone.now()

        update_fields = [
            "key_status",
            "key_checked_at",
            "updated_at",
        ]

        # Недействительный или просроченный ключ
        # не должен оставлять запрос в очереди.

        key_expired = (
            state.key_expires_at is not None
            and state.key_expires_at <= timezone.now()
        )

        if (
            key_status == GarminSyncState.KeyStatus.INVALID
            or key_expired
        ):

            state.manual_sync_requested_at = None

            update_fields.append(
                "manual_sync_requested_at"
            )

        state.save(
            update_fields=update_fields,
        )

    return state


# ============================================================
# DISCONNECTION
# ============================================================

def disconnect_garmin(
    *,
    athlete,
) -> GarminSyncState:
    """
    Отключает Garmin от аккаунта спортсмена.

    Удаляет сохранённый API Key и отключает
    автоматическую синхронизацию.

    Отменяет ожидающие ручные запросы.

    Идентификатор владельца, личные рекорды,
    обработанные тренировки, даты и статистика
    предыдущей синхронизации сохраняются.
    """

    validate_athlete(
        athlete,
        require_active=False,
    )

    with garmin_sync_lock():

        with transaction.atomic():

            delete_api_key(athlete=athlete)

            state, _ = GarminSyncState.objects.get_or_create(
                athlete=athlete,
            )

            state.is_connected = False
            state.sync_enabled = False
            state.key_expires_at = None

            state.key_status = GarminSyncState.KeyStatus.UNKNOWN
            state.key_checked_at = None

            state.status = GarminSyncState.Status.IDLE
            state.last_error = ""

            # Отменяем ожидающую ручную синхронизацию.

            state.manual_sync_requested_at = None

            # Сбрасываем этап синхронизации,
            # сохраняя статистику предыдущего запуска.

            state.sync_stage = GarminSyncState.SyncStage.IDLE

            state.save(
                update_fields=[
                    "is_connected",
                    "sync_enabled",
                    "key_expires_at",
                    "key_status",
                    "key_checked_at",
                    "status",
                    "last_error",
                    "manual_sync_requested_at",
                    "sync_stage",
                    "updated_at",
                ]
            )

    return state


# ============================================================
# AUTOMATIC SYNCHRONIZATION SETTINGS
# ============================================================

def set_garmin_sync_enabled(
    *,
    athlete,
    enabled: bool,
) -> GarminSyncState:
    """
    Включает или отключает автоматическую синхронизацию.

    API Key, идентификатор владельца и существующие
    рекорды сохраняются.

    Ручная синхронизация остаётся доступной
    при действующем подключении Garmin.
    """

    validate_athlete(athlete)

    if not isinstance(enabled, bool):

        raise GarminConnectionError(
            "Некорректное значение настройки синхронизации."
        )

    with garmin_sync_lock():

        with transaction.atomic():

            state = GarminSyncState.objects.filter(
                athlete=athlete,
            ).first()

            if state is None or not state.is_connected:

                raise GarminConnectionError(
                    "Garmin не подключён."
                )

            if enabled:

                if not has_api_key(athlete=athlete):

                    raise GarminConnectionError(
                        "Garmin API Key не настроен."
                    )

                validate_key_expiration(
                    state.key_expires_at,
                )

            if state.sync_enabled == enabled:

                return state

            state.sync_enabled = enabled

            state.save(
                update_fields=[
                    "sync_enabled",
                    "updated_at",
                ]
            )

    return state
