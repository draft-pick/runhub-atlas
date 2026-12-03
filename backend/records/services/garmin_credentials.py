from django.db import transaction

from records.models import GarminCredential
from cryptography.fernet import Fernet, InvalidToken

from django.conf import settings


class GarminCredentialError(Exception):
    """Базовая ошибка работы с ключами Garmin."""


class GarminEncryptionError(GarminCredentialError):
    """Ошибка шифрования или конфигурации."""


class GarminDecryptionError(GarminCredentialError):
    """Ошибка расшифровки ключа Garmin."""


def get_fernet() -> Fernet:
    """Создаёт экземпляр Fernet из настроек Django."""

    encryption_key = getattr(
        settings,
        "GARMIN_ENCRYPTION_KEY",
        "",
    )

    if not encryption_key:
        raise GarminEncryptionError(
            "Не настроен ключ шифрования Garmin."
        )

    try:
        return Fernet(encryption_key.encode("ascii"))

    except (ValueError, TypeError, UnicodeError, AttributeError):
        raise GarminEncryptionError(
            "Некорректный ключ шифрования Garmin."
        ) from None


def normalize_api_key(api_key: str) -> str:
    """Проверяет и нормализует Garmin API Key."""

    if not isinstance(api_key, str):
        raise GarminCredentialError(
            "Garmin API Key должен быть строкой."
        )

    api_key = api_key.strip()

    if not api_key:
        raise GarminCredentialError(
            "Garmin API Key не указан."
        )

    if any(char.isspace() for char in api_key):
        raise GarminCredentialError(
            "Garmin API Key содержит пробельные символы."
        )

    return api_key


def encrypt_api_key(api_key: str) -> str:
    """Шифрует Garmin API Key для хранения в базе данных."""

    api_key = normalize_api_key(api_key)
    fernet = get_fernet()

    try:
        encrypted = fernet.encrypt(
            api_key.encode("utf-8")
        )

        return encrypted.decode("ascii")

    except (ValueError, TypeError, UnicodeError):
        raise GarminEncryptionError(
            "Не удалось зашифровать Garmin API Key."
        ) from None


def decrypt_api_key(encrypted_api_key: str) -> str:
    """Расшифровывает сохранённый Garmin API Key."""

    if (
        not isinstance(encrypted_api_key, str)
        or not encrypted_api_key
    ):
        raise GarminDecryptionError(
            "Зашифрованный Garmin API Key отсутствует."
        )

    fernet = get_fernet()

    try:
        decrypted = fernet.decrypt(
            encrypted_api_key.encode("ascii")
        )

        return normalize_api_key(
            decrypted.decode("utf-8")
        )

    except (
        InvalidToken,
        ValueError,
        TypeError,
        UnicodeError,
        GarminCredentialError,
    ):
        raise GarminDecryptionError(
            "Не удалось расшифровать Garmin API Key."
        ) from None


@transaction.atomic
def save_api_key(*, athlete, api_key: str) -> GarminCredential:
    """Сохраняет или обновляет зашифрованный ключ Garmin."""

    if not athlete.pk or not athlete.is_active:
        raise GarminCredentialError(
            "Некорректный аккаунт спортсмена."
        )

    encrypted_api_key = encrypt_api_key(api_key)

    credential, _ = GarminCredential.objects.update_or_create(
        athlete=athlete,
        defaults={
            "encrypted_api_key": encrypted_api_key,
        },
    )

    return credential


def get_api_key(*, athlete) -> str:
    """Получает и расшифровывает ключ Garmin спортсмена."""

    try:
        credential = GarminCredential.objects.get(
            athlete=athlete,
        )

    except GarminCredential.DoesNotExist:
        raise GarminCredentialError(
            "Garmin API Key не настроен."
        ) from None

    return decrypt_api_key(
        credential.encrypted_api_key
    )


def has_api_key(*, athlete) -> bool:
    """Проверяет наличие сохранённого ключа Garmin."""

    return GarminCredential.objects.filter(
        athlete=athlete,
    ).exists()


@transaction.atomic
def delete_api_key(*, athlete) -> bool:
    """Удаляет сохранённый ключ Garmin спортсмена."""

    deleted_count, _ = GarminCredential.objects.filter(
        athlete=athlete,
    ).delete()

    return deleted_count > 0
