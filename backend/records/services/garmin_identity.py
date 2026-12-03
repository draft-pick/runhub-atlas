
# ============================================================
# GARMIN ACCOUNT IDENTITY
# ============================================================

IDENTITY_SAMPLE_SIZE = 20

MAX_OWNER_ID = 2**63 - 1


# ============================================================
# EXCEPTIONS
# ============================================================

class GarminIdentityError(Exception):
    """Базовая ошибка идентификации аккаунта Garmin."""


class GarminIdentityUnavailableError(GarminIdentityError):
    """Не удалось определить владельца аккаунта."""


class GarminIdentityMismatchError(GarminIdentityError):
    """Идентификаторы владельцев не совпадают."""


# ============================================================
# OWNER ID VALIDATION
# ============================================================

def normalize_owner_id(value) -> int:
    """
    Проверяет и нормализует идентификатор владельца Garmin.
    """

    if isinstance(value, bool):

        raise GarminIdentityUnavailableError(
            "Некорректный идентификатор владельца Garmin."
        )

    if isinstance(value, str):

        value = value.strip()

        if (
            not value
            or len(value) > 19
            or not value.isascii()
            or not value.isdecimal()
        ):

            raise GarminIdentityUnavailableError(
                "Некорректный идентификатор владельца Garmin."
            )

        value = int(value)

    if (
        not isinstance(value, int)
        or value <= 0
        or value > MAX_OWNER_ID
    ):

        raise GarminIdentityUnavailableError(
            "Некорректный идентификатор владельца Garmin."
        )

    return value


# ============================================================
# ACTIVITY OWNER
# ============================================================

def get_activity_owner_id(activity: dict) -> int:
    """
    Возвращает идентификатор владельца тренировки.
    """

    if not isinstance(activity, dict):

        raise GarminIdentityUnavailableError(
            "Garmin вернул некорректные данные тренировки."
        )

    owner_id = activity.get("ownerId")

    if owner_id is None:

        raise GarminIdentityUnavailableError(
            "В тренировке отсутствует идентификатор владельца."
        )

    return normalize_owner_id(owner_id)


# ============================================================
# ACCOUNT IDENTIFICATION
# ============================================================

def resolve_owner_id(activities: list) -> int | None:
    """
    Определяет владельца по списку тренировок.

    None означает, что аккаунт пока не содержит тренировок.

    Если тренировки принадлежат разным владельцам
    или идентификаторы отсутствуют, возникает ошибка.
    """

    if not isinstance(activities, list):

        raise GarminIdentityUnavailableError(
            "Garmin вернул некорректный список тренировок."
        )

    if not activities:

        return None

    owner_ids = {
        get_activity_owner_id(activity)
        for activity in activities
    }

    if len(owner_ids) != 1:

        raise GarminIdentityMismatchError(
            "Обнаружены тренировки разных владельцев Garmin."
        )

    return owner_ids.pop()


def get_garmin_owner_id(client) -> int | None:
    """
    Определяет владельца авторизованного аккаунта Garmin
    по последним тренировкам.

    Проверяются все виды активности, а не только бег.
    """

    activities = client.search_activities(
        start=0,
        limit=IDENTITY_SAMPLE_SIZE,
    )

    return resolve_owner_id(activities)


# ============================================================
# ACCOUNT VERIFICATION
# ============================================================

def verify_owner_id(
    *,
    expected_owner_id: int,
    actual_owner_id: int | None,
) -> int:
    """
    Проверяет соответствие аккаунта сохранённому владельцу.
    """

    expected_owner_id = normalize_owner_id(
        expected_owner_id,
    )

    if actual_owner_id is None:

        raise GarminIdentityUnavailableError(
            "Не удалось подтвердить владельца аккаунта Garmin."
        )

    actual_owner_id = normalize_owner_id(
        actual_owner_id,
    )

    if expected_owner_id != actual_owner_id:

        raise GarminIdentityMismatchError(
            "Обнаружен другой аккаунт Garmin."
        )

    return actual_owner_id


def verify_activity_owner(
    *,
    activity: dict,
    expected_owner_id: int,
) -> int:
    """
    Проверяет принадлежность отдельной тренировки
    сохранённому аккаунту Garmin.
    """

    actual_owner_id = get_activity_owner_id(
        activity,
    )

    return verify_owner_id(
        expected_owner_id=expected_owner_id,
        actual_owner_id=actual_owner_id,
    )
