
import fcntl
import logging
import time

from contextlib import contextmanager, ExitStack
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from requests.exceptions import (
    ConnectionError,
    Timeout,
)

from garmin_personal_api import HttpError

from records.models import (
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)

from .garmin_client import garmin_client

from .garmin_credentials import (
    GarminCredentialError,
    get_api_key,
    normalize_api_key,
)

from .garmin_identity import (
    GarminIdentityUnavailableError,
    GarminIdentityMismatchError,
    get_garmin_owner_id,
    verify_owner_id,
    verify_activity_owner,
)

from .fit_parser import (
    parse_garmin_zip,
    FitParserError,
)

from .record_calculator import calculate_records
from .record_updater import RecordUpdateResult, update_personal_records
from .activity_tracks import parse_garmin_track, save_activity_track
from .activity_summary import activity_summary


logger = logging.getLogger(__name__)


PAGE_SIZE = 20

MAX_RETRIES = 3

RETRY_DELAY = 3

REQUEST_DELAY = 0.5

SYNC_LOOKBACK_DAYS = 7

RETRYABLE_STATUS_CODES = {
    408,
    429,
    500,
    502,
    503,
    504,
}


# ============================================================
# EXCEPTIONS
# ============================================================

class GarminSyncError(Exception):
    """Базовая ошибка синхронизации Garmin."""


class GarminSyncAlreadyRunning(GarminSyncError):
    """Синхронизация уже выполняется."""


class GarminAuthorizationError(GarminSyncError):
    """Ошибка авторизации Garmin."""


class GarminNotConnectedError(GarminSyncError):
    """Garmin не подключён."""


class GarminKeyExpiredError(GarminSyncError):
    """Срок действия Garmin API Key истёк."""


class GarminSyncDisabledError(GarminSyncError):
    """Автоматическая синхронизация отключена."""


class GarminSyncIdentityError(GarminSyncError):
    """Ошибка идентификации владельца Garmin."""


class GarminSyncOwnerMismatchError(GarminSyncIdentityError):
    """Обнаружен другой владелец аккаунта Garmin."""


class GarminSyncOwnerUnverifiedError(GarminSyncIdentityError):
    """Не удалось подтвердить владельца Garmin."""


# ============================================================
# SYNC RESULT
# ============================================================

@dataclass(slots=True)
class GarminSyncResult:

    activities_checked: int = 0

    activities_completed: int = 0

    activities_processed: int = 0

    activities_skipped: int = 0

    records_created: int = 0

    records_improved: int = 0

    errors_count: int = 0

    completed: bool = False

    full_sync: bool = False

    start_date: date | None = None

    @property
    def records_updated(self) -> int:

        return (
            self.records_created
            + self.records_improved
        )


# ============================================================
# PROCESS LOCK
# ============================================================

@contextmanager
def garmin_sync_lock():
    """
    Запрещает одновременный запуск нескольких
    процессов синхронизации Garmin.
    """

    lock_directory = (
        Path(settings.BASE_DIR)
        / ".locks"
    )

    lock_directory.mkdir(
        parents=True,
        exist_ok=True,
        mode=0o700,
    )

    lock_path = (
        lock_directory
        / "garmin_sync.lock"
    )

    with lock_path.open("a+") as lock_file:

        try:

            fcntl.flock(
                lock_file.fileno(),
                fcntl.LOCK_EX | fcntl.LOCK_NB,
            )

        except BlockingIOError as exc:

            raise GarminSyncAlreadyRunning(
                "Синхронизация Garmin уже выполняется."
            ) from exc

        try:

            yield

        finally:

            fcntl.flock(
                lock_file.fileno(),
                fcntl.LOCK_UN,
            )


# ============================================================
# RETRY MECHANISM
# ============================================================

def execute_with_retry(
    operation,
    *args,
    **kwargs,
):
    """
    Повторяет запросы при временных
    сетевых ошибках и ошибках Garmin API.
    """

    for attempt in range(1, MAX_RETRIES + 1):

        try:

            return operation(
                *args,
                **kwargs,
            )

        except HttpError as exc:

            status_code = exc.status_code

            if status_code in (401, 403):

                raise GarminAuthorizationError(
                    "Garmin отклонил авторизацию."
                ) from None

            if (
                status_code not in RETRYABLE_STATUS_CODES
                or attempt >= MAX_RETRIES
            ):
                raise

        except (ConnectionError, Timeout):

            if attempt >= MAX_RETRIES:
                raise

        delay = RETRY_DELAY * (2 ** (attempt - 1))

        logger.warning(
            "Garmin API: повторная попытка %s/%s через %s сек.",
            attempt + 1,
            MAX_RETRIES,
            delay,
        )

        time.sleep(delay)


# ============================================================
# CLIENT AUTHORIZATION
# ============================================================

@contextmanager
def authorized_garmin_client(api_key):
    """
    Повторяет подключение к Garmin при
    временных сетевых ошибках.
    """

    with ExitStack() as stack:

        client = execute_with_retry(
            lambda: stack.enter_context(
                garmin_client(api_key)
            )
        )

        yield client


# ============================================================
# SYNC VALIDATION
# ============================================================

def validate_sync_athlete(athlete):
    """Проверяет аккаунт спортсмена."""

    if athlete is None or athlete.pk is None:

        raise ValueError(
            "Спортсмен не сохранён в базе данных."
        )

    if not athlete.is_active:

        raise GarminSyncError(
            "Учётная запись спортсмена неактивна."
        )


def validate_sync_mode(mode):
    """Проверяет режим синхронизации."""

    if mode not in GarminSyncState.SyncMode.values:

        raise ValueError(
            "Некорректный режим синхронизации."
        )


def validate_sync_connection(
    state: GarminSyncState,
    *,
    mode,
):
    """Проверяет сохранённое подключение Garmin."""

    if not state.is_connected:

        raise GarminNotConnectedError(
            "Garmin не подключён."
        )

    if (
        mode == GarminSyncState.SyncMode.AUTOMATIC
        and not state.sync_enabled
    ):

        raise GarminSyncDisabledError(
            "Автоматическая синхронизация отключена."
        )

    if (
        state.key_expires_at is not None
        and state.key_expires_at <= timezone.now()
    ):

        raise GarminKeyExpiredError(
            "Срок действия Garmin API Key истёк."
        )


def resolve_api_key(
    *,
    athlete,
    state: GarminSyncState,
    mode,
    api_key=None,
) -> str:
    """
    Получает API Key для синхронизации.

    По умолчанию использует сохранённый
    зашифрованный ключ спортсмена.

    Явная передача ключа поддерживается
    для внутренних диагностических команд
    и обратной совместимости.

    Проверка владельца обязательна
    независимо от способа получения ключа.
    """

    if api_key is not None:

        if (
            not isinstance(api_key, str)
            or not api_key.strip()
        ):

            raise ValueError(
                "Не указан Garmin API Key."
            )

        if (
            mode == GarminSyncState.SyncMode.AUTOMATIC
            and not state.sync_enabled
        ):

            raise GarminSyncDisabledError(
                "Автоматическая синхронизация отключена."
            )

        return normalize_api_key(api_key)

    validate_sync_connection(
        state,
        mode=mode,
    )

    try:

        return get_api_key(
            athlete=athlete,
        )

    except GarminCredentialError:

        raise GarminAuthorizationError(
            "Не удалось получить сохранённый Garmin API Key."
        ) from None


# ============================================================
# GARMIN ACCOUNT IDENTITY
# ============================================================

def has_existing_sync_data(
    *,
    athlete,
    state: GarminSyncState,
) -> bool:
    """
    Проверяет наличие ранее импортированных данных.

    Используется для защиты старых подключений,
    у которых ещё отсутствует garmin_owner_id.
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


def resolve_sync_owner_id(
    *,
    client,
    athlete,
    state: GarminSyncState,
) -> int:
    """
    Определяет владельца текущего аккаунта Garmin.

    Если владелец уже сохранён, проверяет совпадение.

    Если владелец ещё не сохранён, разрешает
    первоначальную привязку только при отсутствии
    ранее импортированных данных.

    Не изменяет базу данных.
    """

    try:

        actual_owner_id = execute_with_retry(
            get_garmin_owner_id,
            client,
        )

    except GarminIdentityMismatchError:

        raise GarminSyncOwnerMismatchError(
            "Garmin вернул тренировки разных владельцев."
        ) from None

    except GarminIdentityUnavailableError:

        raise GarminSyncOwnerUnverifiedError(
            "Не удалось определить владельца Garmin."
        ) from None

    if actual_owner_id is None:

        raise GarminSyncOwnerUnverifiedError(
            "В аккаунте Garmin пока нет тренировок "
            "для подтверждения владельца."
        )

    expected_owner_id = state.garmin_owner_id

    # Аккаунт уже идентифицирован.

    if expected_owner_id is not None:

        try:

            return verify_owner_id(
                expected_owner_id=expected_owner_id,
                actual_owner_id=actual_owner_id,
            )

        except GarminIdentityMismatchError:

            raise GarminSyncOwnerMismatchError(
                "API Key принадлежит другому аккаунту Garmin."
            ) from None

        except GarminIdentityUnavailableError:

            raise GarminSyncOwnerUnverifiedError(
                "Не удалось подтвердить владельца Garmin."
            ) from None

    # Старые данные без подтверждённого владельца.

    if has_existing_sync_data(
        athlete=athlete,
        state=state,
    ):

        raise GarminSyncOwnerUnverifiedError(
            "Существующие данные Garmin требуют "
            "подтверждения владельца."
        )

    # Новый аккаунт без ранее импортированных данных.

    return actual_owner_id


def save_sync_owner_id(
    *,
    state: GarminSyncState,
    owner_id: int,
) -> None:
    """
    Сохраняет подтверждённого владельца Garmin.

    Вызывается после проверки всех полученных
    метаданных тренировок и до импорта рекордов.
    """

    if state.garmin_owner_id is not None:

        try:

            verify_owner_id(
                expected_owner_id=state.garmin_owner_id,
                actual_owner_id=owner_id,
            )

        except GarminIdentityMismatchError:

            raise GarminSyncOwnerMismatchError(
                "Владелец Garmin не совпадает."
            ) from None

        except GarminIdentityUnavailableError:

            raise GarminSyncOwnerUnverifiedError(
                "Не удалось подтвердить владельца Garmin."
            ) from None

        return

    state.garmin_owner_id = owner_id

    state.save(
        update_fields=[
            "garmin_owner_id",
            "updated_at",
        ]
    )


def validate_activity_owner(
    *,
    activity,
    owner_id: int,
) -> None:
    """
    Проверяет принадлежность тренировки
    подтверждённому аккаунту Garmin.
    """

    try:

        verify_activity_owner(
            activity=activity,
            expected_owner_id=owner_id,
        )

    except GarminIdentityMismatchError:

        raise GarminSyncOwnerMismatchError(
            "Обнаружена тренировка другого владельца Garmin."
        ) from None

    except GarminIdentityUnavailableError:

        raise GarminSyncOwnerUnverifiedError(
            "Не удалось подтвердить владельца тренировки Garmin."
        ) from None


# ============================================================
# SYNC PERIOD
# ============================================================

def resolve_sync_start_date(
    *,
    state: GarminSyncState,
    mode,
    full_sync: bool = False,
) -> date | None:
    """
    Определяет начальную дату синхронизации.

    None означает проверку всей истории Garmin.
    """

    if full_sync:
        return None

    if mode == GarminSyncState.SyncMode.INITIAL:
        return None

    if not state.initial_sync_completed:
        return None

    if ProcessedActivity.objects.filter(
        athlete_id=state.athlete_id,
        summary_synced_at__isnull=True,
    ).exists():
        return None

    if ProcessedActivity.objects.filter(
        athlete_id=state.athlete_id,
        track_checked_at__isnull=True,
    ).exists():
        return None

    if state.last_successful_sync_at is None:
        return None

    last_successful_date = timezone.localdate(
        state.last_successful_sync_at,
    )

    return (
        last_successful_date
        - timedelta(days=SYNC_LOOKBACK_DAYS)
    )


# ============================================================
# SYNC STATE
# ============================================================

def start_sync(
    state: GarminSyncState,
    mode: str,
):

    state.status = GarminSyncState.Status.SYNCING
    state.manual_sync_requested_at = None
    state.sync_stage = GarminSyncState.SyncStage.AUTHENTICATING
    state.activities_total = None
    state.activities_completed = 0
    state.activities_skipped = 0
    state.sync_progress_updated_at = timezone.now()

    state.last_sync_mode = mode

    state.last_sync_started_at = timezone.now()

    state.last_sync_finished_at = None

    state.activities_checked = 0

    state.activities_processed = 0

    state.records_updated = 0

    state.errors_count = 0

    state.last_error = ""

    state.save()


def set_sync_stage(state: GarminSyncState, stage: str):
    state.sync_stage = stage
    state.sync_progress_updated_at = timezone.now()
    state.save(update_fields=[
        "sync_stage",
        "activities_total",
        "sync_progress_updated_at",
        "updated_at",
    ])


def update_sync_progress(
    state: GarminSyncState,
    result: GarminSyncResult,
):

    state.activities_checked = (
        result.activities_checked
    )

    state.activities_processed = (
        result.activities_processed
    )

    state.records_updated = (
        result.records_updated
    )

    state.errors_count = result.errors_count
    state.activities_completed = result.activities_completed
    state.activities_skipped = result.activities_skipped
    state.sync_progress_updated_at = timezone.now()

    state.save(
        update_fields=[
            "activities_checked",
            "activities_completed",
            "activities_skipped",
            "sync_progress_updated_at",
            "activities_processed",
            "records_updated",
            "errors_count",
            "updated_at",
        ]
    )


def finish_sync(
    state: GarminSyncState,
    result: GarminSyncResult,
    *,
    error_message="",
):

    now = timezone.now()

    state.last_sync_finished_at = now

    state.activities_checked = (
        result.activities_checked
    )

    state.activities_processed = (
        result.activities_processed
    )

    state.records_updated = (
        result.records_updated
    )

    state.errors_count = result.errors_count
    state.activities_completed = result.activities_completed
    state.activities_skipped = result.activities_skipped
    state.sync_progress_updated_at = timezone.now()

    state.last_error = error_message

    if result.completed and result.errors_count == 0:

        state.status = GarminSyncState.Status.SUCCESS
        state.sync_stage = GarminSyncState.SyncStage.COMPLETED

        state.last_successful_sync_at = now

        if (
            result.full_sync
            or state.last_sync_mode
            == GarminSyncState.SyncMode.INITIAL
        ):

            state.initial_sync_completed = True

    else:

        state.status = GarminSyncState.Status.ERROR
        state.sync_stage = GarminSyncState.SyncStage.FAILED

        # При ошибке дата последней успешной
        # синхронизации не изменяется.

    state.save()


# ============================================================
# ACTIVITY ID
# ============================================================

def get_activity_id(activity):

    if not isinstance(activity, dict):

        raise GarminSyncError(
            "Некорректный формат тренировки Garmin."
        )

    activity_id = str(
        activity.get("activityId", "")
    ).strip()

    if (
        not activity_id
        or len(activity_id) > 100
        or not activity_id.isascii()
        or not activity_id.isdecimal()
        or int(activity_id) <= 0
    ):

        raise GarminSyncError(
            "Некорректный Garmin Activity ID."
        )

    return activity_id


# ============================================================
# PROCESS SINGLE ACTIVITY
# ============================================================

def process_activity(
    *,
    client,
    athlete,
    activity_id,
):

    content = execute_with_retry(
        client.download_activity,
        activity_id,
    )

    stored = ProcessedActivity.objects.filter(
        athlete=athlete, activity_id=activity_id,
    ).first()
    if stored is None or stored.track_checked_at is None:
        track = parse_garmin_track(content)
        stored = save_activity_track(
            athlete=athlete, activity_id=activity_id, track=track,
        )
    if stored.records_processed and stored.distance_meters is not None and stored.started_at is not None:
        return RecordUpdateResult(activity_id=activity_id, already_processed=True)

    activity = parse_garmin_zip(content)

    candidates = calculate_records(activity)

    if not candidates:

        raise GarminSyncError(
            "Не удалось рассчитать рекорды тренировки."
        )

    return update_personal_records(
        athlete=athlete,
        activity_id=activity_id,
        candidates=candidates,
        activity=activity,
    )


# ============================================================
# ACTIVITY PAGINATION
# ============================================================

def iterate_running_activities(
    client,
    *,
    start_date: date | None = None,
):
    """
    Получает беговые тренировки Garmin постранично.

    Если start_date не указана, запрашивается
    вся доступная история тренировок.
    """

    start = 0

    previous_page_ids = None

    search_filters = {
        "activity_type": "running",
    }

    if start_date is not None:

        search_filters["start_date"] = (
            start_date.isoformat()
        )

    while True:

        activities = execute_with_retry(
            client.search_activities,
            start=start,
            limit=PAGE_SIZE,
            **search_filters,
        )

        if not isinstance(activities, list):

            raise GarminSyncError(
                "Garmin вернул некорректный список тренировок."
            )

        if not activities:
            break

        page_ids = tuple(
            str(activity.get("activityId", ""))
            if isinstance(activity, dict)
            else ""
            for activity in activities
        )

        if page_ids == previous_page_ids:

            raise GarminSyncError(
                "Garmin повторно вернул ту же страницу."
            )

        previous_page_ids = page_ids

        yield activities

        start += len(activities)

        time.sleep(REQUEST_DELAY)


# ============================================================
# VERIFIED ACTIVITY COLLECTION
# ============================================================

def collect_verified_activity_ids(
    *,
    client,
    state: GarminSyncState,
    result: GarminSyncResult,
    owner_id: int,
    start_date: date | None = None,
) -> list[str]:
    """
    Получает и проверяет все тренировки
    за выбранный период синхронизации.

    Проверяет ownerId каждой тренировки,
    включая ранее обработанные.

    Сохраняет ID, дату и дистанцию тренировок.
    Записывает сводки после проверки всех владельцев.

    FIT-файлы на этом этапе не загружаются.
    """

    activity_ids = []

    seen_ids = set()
    summaries = []

    if start_date is None:

        activity_pages = iterate_running_activities(
            client,
        )

    else:

        activity_pages = iterate_running_activities(
            client,
            start_date=start_date,
        )

    for activities in activity_pages:

        for activity in activities:

            result.activities_checked += 1

            # Проверка владельца обязательна.
            # При несовпадении останавливаем
            # всю синхронизацию до импорта.

            validate_activity_owner(
                activity=activity,
                owner_id=owner_id,
            )

            try:

                activity_id = get_activity_id(
                    activity,
                )

            except GarminSyncError:

                result.errors_count += 1

                logger.warning(
                    "Garmin вернул некорректный Activity ID."
                )

                continue

            # Повторный ID не должен приводить
            # к повторной загрузке FIT-файла.

            if activity_id in seen_ids:

                result.activities_skipped += 1

                continue

            seen_ids.add(activity_id)

            activity_ids.append(activity_id)
            summary = activity_summary(activity)
            if summary is not None:
                summaries.append((activity_id, summary))

        update_sync_progress(
            state,
            result,
        )

    # Store only after every returned activity has passed owner validation.
    with transaction.atomic():
        for activity_id, summary in summaries:
            ProcessedActivity.objects.update_or_create(
                athlete=state.athlete,
                activity_id=activity_id,
                defaults=summary,
                create_defaults={**summary, "records_processed": False},
            )

    return activity_ids


# ============================================================
# VERIFIED ACTIVITY PROCESSING
# ============================================================

def process_verified_activities(
    *,
    client,
    athlete,
    state: GarminSyncState,
    result: GarminSyncResult,
    activity_ids: list[str],
) -> None:
    """
    Обрабатывает предварительно проверенные
    идентификаторы тренировок.

    Запрашивает обработанные ID небольшими
    группами, чтобы не перегружать SQLite.
    """

    for offset in range(
        0,
        len(activity_ids),
        PAGE_SIZE,
    ):

        page_ids = activity_ids[
            offset:offset + PAGE_SIZE
        ]

        processed_ids = set(
            ProcessedActivity.objects.filter(
                athlete=athlete,
                activity_id__in=page_ids,
                records_processed=True,
                track_checked_at__isnull=False,
                distance_meters__isnull=False,
                started_at__isnull=False,
            ).values_list(
                "activity_id",
                flat=True,
            )
        )

        for activity_id in page_ids:

            if activity_id in processed_ids:

                result.activities_skipped += 1
                result.activities_completed += 1
                update_sync_progress(state, result)

                continue

            try:

                update_result = process_activity(
                    client=client,
                    athlete=athlete,
                    activity_id=activity_id,
                )

            except GarminAuthorizationError:

                raise

            except GarminSyncIdentityError:

                raise

            except (
                FitParserError,
                HttpError,
                ConnectionError,
                Timeout,
                GarminSyncError,
            ) as exc:

                result.errors_count += 1

                logger.warning(
                    "Garmin Activity %s: %s",
                    activity_id,
                    get_safe_error_message(exc),
                )

            else:

                if update_result.already_processed:

                    result.activities_skipped += 1

                else:

                    result.activities_processed += 1

                    result.records_created += (
                        update_result.records_created
                    )

                    result.records_improved += (
                        update_result.records_improved
                    )

                processed_ids.add(activity_id)

            result.activities_completed += 1

            update_sync_progress(
                state,
                result,
            )

            time.sleep(REQUEST_DELAY)

        update_sync_progress(
            state,
            result,
        )


# ============================================================
# SAFE ERROR MESSAGE
# ============================================================

def get_safe_error_message(exc):

    if isinstance(exc, GarminSyncOwnerMismatchError):

        return (
            "Обнаружен другой владелец Garmin. "
            "Синхронизация остановлена."
        )

    if isinstance(exc, GarminSyncOwnerUnverifiedError):

        return (
            "Не удалось подтвердить владельца Garmin. "
            "Синхронизация остановлена."
        )

    if isinstance(exc, GarminIdentityMismatchError):

        return (
            "Идентификаторы владельцев Garmin не совпадают."
        )

    if isinstance(exc, GarminIdentityUnavailableError):

        return (
            "Не удалось определить владельца Garmin."
        )

    if isinstance(exc, GarminKeyExpiredError):

        return "Срок действия Garmin API Key истёк."

    if isinstance(exc, GarminNotConnectedError):

        return "Garmin не подключён."

    if isinstance(exc, GarminSyncDisabledError):

        return "Автоматическая синхронизация отключена."

    if isinstance(exc, GarminAuthorizationError):

        return "Garmin отклонил авторизацию."

    if isinstance(exc, GarminCredentialError):

        return "Ошибка получения Garmin API Key."

    if isinstance(exc, HttpError):

        return (
            f"Ошибка Garmin API: HTTP {exc.status_code}."
        )

    if isinstance(exc, (ConnectionError, Timeout)):

        return "Ошибка сетевого подключения к Garmin."

    if isinstance(exc, FitParserError):

        return "Не удалось обработать FIT-файл."

    if isinstance(exc, GarminSyncError):

        return str(exc)

    return (
        f"Внутренняя ошибка синхронизации: "
        f"{type(exc).__name__}."
    )


# ============================================================
# MAIN GARMIN SYNC
# ============================================================

def sync_garmin_records(
    *,
    athlete,
    api_key: str | None = None,
    mode=GarminSyncState.SyncMode.MANUAL,
    full_sync: bool = False,
) -> GarminSyncResult:
    """
    Синхронизирует личные рекорды спортсмена
    с Garmin Connect Personal API.

    Этапы синхронизации:

    1. Получение API Key.
    2. Определение периода синхронизации.
    3. Авторизация Garmin.
    4. Проверка владельца аккаунта.
    5. Проверка владельцев всех тренировок.
    6. Сохранение подтверждённого ownerId.
    7. Загрузка новых FIT-файлов.
    8. Расчёт и обновление личных рекордов.

    FIT-файлы не сохраняются. Сохраняются сводки
    тренировок и GPS-маршруты.

    Уже обработанные тренировки с проверенным треком пропускаются.
    """

    validate_sync_athlete(athlete)

    validate_sync_mode(mode)

    if not isinstance(full_sync, bool):

        raise ValueError(
            "full_sync должен быть логическим значением."
        )

    if api_key is not None:

        if (
            not isinstance(api_key, str)
            or not api_key.strip()
        ):

            raise ValueError(
                "Не указан Garmin API Key."
            )

    result = GarminSyncResult()

    with garmin_sync_lock():

        state, _ = GarminSyncState.objects.get_or_create(
            athlete=athlete,
        )

        # Получаем ключ внутри блокировки,
        # чтобы исключить его замену или удаление
        # во время синхронизации.

        try:
            resolved_api_key = resolve_api_key(
                athlete=athlete,
                state=state,
                mode=mode,
                api_key=api_key,
            )

        except GarminSyncError as exc:

            start_sync(state, mode)

            result.errors_count += 1

            error_message = get_safe_error_message(exc)

            resolved_api_key = resolve_api_key(
                athlete=athlete,
                state=state,
                mode=mode,
                api_key=api_key,
            )

            finish_sync(
                state,
                result,
                error_message=error_message,
            )

            return result

        # Определяем период до изменения
        # состояния синхронизации.

        sync_start_date = resolve_sync_start_date(
            state=state,
            mode=mode,
            full_sync=full_sync,
        )

        result.start_date = sync_start_date

        result.full_sync = sync_start_date is None

        start_sync(state, mode)

        if result.full_sync:

            logger.info(
                "Garmin Sync: %s — полная синхронизация.",
                athlete.username,
            )

        else:

            logger.info(
                "Garmin Sync: %s — синхронизация с %s.",
                athlete.username,
                sync_start_date.isoformat(),
            )

        try:

            with authorized_garmin_client(
                resolved_api_key
            ) as client:

                # ============================================
                # PHASE 1. ACCOUNT VERIFICATION
                # ============================================

                owner_id = resolve_sync_owner_id(
                    client=client,
                    athlete=athlete,
                    state=state,
                )

                logger.info(
                    "Garmin Sync: владелец аккаунта подтверждён."
                )

                # ============================================
                # PHASE 2. ACTIVITY VERIFICATION
                # ============================================

                set_sync_stage(state, GarminSyncState.SyncStage.FETCHING)

                activity_ids = collect_verified_activity_ids(
                    client=client,
                    state=state,
                    result=result,
                    owner_id=owner_id,
                    start_date=sync_start_date,
                )

                logger.info(
                    "Garmin Sync: проверено идентификаторов "
                    "тренировок: %s.",
                    len(activity_ids),
                )

                # ============================================
                # PHASE 3. OWNER BINDING
                # ============================================

                save_sync_owner_id(
                    state=state,
                    owner_id=owner_id,
                )

                # ============================================
                # PHASE 4. ACTIVITY PROCESSING
                # ============================================

                state.activities_total = len(activity_ids)
                set_sync_stage(state, GarminSyncState.SyncStage.PROCESSING)

                process_verified_activities(
                    client=client,
                    athlete=athlete,
                    state=state,
                    result=result,
                    activity_ids=activity_ids,
                )

            result.completed = True

        except Exception as exc:

            result.errors_count += 1

            error_message = get_safe_error_message(exc)

            logger.error(
                "Garmin Sync: %s",
                error_message,
            )

            finish_sync(
                state,
                result,
                error_message=error_message,
            )

            return result

        error_message = ""

        if result.errors_count:

            error_message = (
                "Синхронизация завершена с ошибками. "
                f"Количество ошибок: {result.errors_count}."
            )

        finish_sync(
            state,
            result,
            error_message=error_message,
        )

    return result
