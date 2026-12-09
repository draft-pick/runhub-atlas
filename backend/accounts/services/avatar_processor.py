from uuid import uuid4

from django.core.files.base import ContentFile

from PIL import Image, ImageOps, UnidentifiedImageError

from races.services.photo_processor import (
    PhotoProcessingError,
    PhotoTooLargeError,
    PhotoInvalidImageError,
    validate_upload,
    validate_image,
    normalize_image,
    encode_webp,
)


AVATAR_SIZE = 512
AVATAR_WEBP_QUALITY = 85


def process_avatar(uploaded_file):
    """
    Проверяет и обрабатывает аватар спортсмена.

    Результат:
    - квадратное изображение 512 × 512 px;
    - формат WebP;
    - уникальное имя файла;
    - отсутствие исходных метаданных.

    Оригинальный файл не сохраняется.
    """

    validate_upload(uploaded_file)

    try:
        uploaded_file.seek(0)

        with Image.open(uploaded_file) as source:
            validate_image(source)
            source.verify()

        uploaded_file.seek(0)

        with Image.open(uploaded_file) as source:
            validate_image(source)
            source.load()

            with normalize_image(source) as normalized:

                with ImageOps.fit(
                    normalized,
                    (AVATAR_SIZE, AVATAR_SIZE),
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5),
                ) as avatar:

                    avatar_bytes = encode_webp(
                        avatar,
                        AVATAR_WEBP_QUALITY,
                    )

        return ContentFile(
            avatar_bytes,
            name=f"{uuid4().hex}.webp",
        )

    except PhotoProcessingError:
        raise

    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as exc:
        raise PhotoTooLargeError(
            "Разрешение фотографии слишком большое."
        ) from exc

    except UnidentifiedImageError as exc:
        raise PhotoInvalidImageError(
            "Не удалось распознать изображение."
        ) from exc

    except (
        OSError,
        ValueError,
        SyntaxError,
        EOFError,
    ) as exc:
        raise PhotoInvalidImageError(
            "Не удалось обработать аватар."
        ) from exc
