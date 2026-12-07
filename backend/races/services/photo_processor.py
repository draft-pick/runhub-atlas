from dataclasses import dataclass
from io import BytesIO

from django.conf import settings
from django.core.files.base import ContentFile

from PIL import Image, ImageOps, UnidentifiedImageError


# ============================================================
# EXCEPTIONS
# ============================================================

class PhotoProcessingError(Exception):
    """Базовая ошибка обработки фотографии."""


class PhotoTooLargeError(PhotoProcessingError):
    """Превышен допустимый размер фотографии."""


class PhotoInvalidFormatError(PhotoProcessingError):
    """Недопустимый формат изображения."""


class PhotoInvalidImageError(PhotoProcessingError):
    """Повреждённое или некорректное изображение."""


# ============================================================
# PROCESSING RESULT
# ============================================================

@dataclass(frozen=True)
class ProcessedPhoto:
    image: bytes
    thumbnail: bytes
    marker_image: bytes

    width: int
    height: int

    @property
    def size_bytes(self):
        return len(self.image)

    @property
    def total_size_bytes(self):
        return (
            len(self.image)
            + len(self.thumbnail)
            + len(self.marker_image)
        )

    def get_image_file(self, filename):
        return ContentFile(
            self.image,
            name=filename,
        )

    def get_thumbnail_file(self, filename):
        return ContentFile(
            self.thumbnail,
            name=filename,
        )

    def get_marker_file(self, filename):
        return ContentFile(
            self.marker_image,
            name=filename,
        )


# ============================================================
# UPLOAD VALIDATION
# ============================================================

def validate_upload(uploaded_file):
    if uploaded_file is None:
        raise PhotoInvalidImageError(
            "Фотография не передана."
        )

    size = getattr(uploaded_file, "size", None)

    if size is None or size <= 0:
        raise PhotoInvalidImageError(
            "Файл фотографии пуст."
        )

    if size > settings.RACE_PHOTO_MAX_UPLOAD_SIZE:
        raise PhotoTooLargeError(
            "Размер фотографии превышает допустимый лимит."
        )


def validate_image(image):
    if image.format not in settings.RACE_PHOTO_ALLOWED_FORMATS:
        raise PhotoInvalidFormatError(
            "Поддерживаются только JPEG, PNG и WebP."
        )

    width, height = image.size

    if width <= 0 or height <= 0:
        raise PhotoInvalidImageError(
            "Некорректные размеры изображения."
        )

    if width * height > settings.RACE_PHOTO_MAX_PIXELS:
        raise PhotoTooLargeError(
            "Разрешение фотографии слишком большое."
        )

    if getattr(image, "is_animated", False):
        raise PhotoInvalidFormatError(
            "Анимированные изображения не поддерживаются."
        )


# ============================================================
# IMAGE PREPARATION
# ============================================================

def normalize_image(image):
    """
    Корректирует ориентацию и преобразует изображение в RGB.

    Прозрачные области заменяются белым фоном.
    Метаданные исходного изображения не сохраняются.
    """

    oriented = ImageOps.exif_transpose(image)

    try:
        if (
            oriented.mode in {"RGBA", "LA", "PA"}
            or "transparency" in oriented.info
        ):
            with oriented.convert("RGBA") as rgba:
                normalized = Image.new(
                    "RGB",
                    rgba.size,
                    (255, 255, 255),
                )

                normalized.paste(
                    rgba,
                    mask=rgba.getchannel("A"),
                )

        else:
            normalized = oriented.convert("RGB")

        normalized.info.clear()

        return normalized

    finally:
        if oriented is not image:
            oriented.close()


def resize_image(image, max_dimension):
    """
    Уменьшает изображение с сохранением пропорций.
    Не увеличивает небольшие фотографии.
    """

    resized = image.copy()

    resized.thumbnail(
        (max_dimension, max_dimension),
        resample=Image.Resampling.LANCZOS,
    )

    return resized


def create_marker_image(image):
    """
    Создаёт квадратное изображение для маркера карты.
    Использует центральную область фотографии.
    """

    size = settings.RACE_PHOTO_MARKER_SIZE

    return ImageOps.fit(
        image,
        (size, size),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.5),
    )


# ============================================================
# WEBP ENCODING
# ============================================================

def encode_webp(image, quality):
    """
    Кодирует изображение в WebP без исходных метаданных.
    """

    with BytesIO() as output:
        image.save(
            output,
            format="WEBP",
            quality=quality,
            method=settings.RACE_PHOTO_WEBP_METHOD,
            lossless=False,
            exif=b"",
            icc_profile=b"",
            xmp=b"",
        )

        return output.getvalue()


# ============================================================
# PHOTO PROCESSOR
# ============================================================

def process_photo(uploaded_file):
    """
    Проверяет и обрабатывает загруженную фотографию.

    Возвращает:
        - основное изображение;
        - миниатюру;
        - квадратное изображение для карты;
        - размеры основного изображения.

    Все изображения возвращаются в формате WebP.
    Оригинальный файл не сохраняется.
    """

    validate_upload(uploaded_file)

    try:
        uploaded_file.seek(0)

        # Проверяем формат, размеры и целостность файла.
        with Image.open(uploaded_file) as source:
            validate_image(source)
            source.verify()

        uploaded_file.seek(0)

        # Повторно открываем после verify().
        with Image.open(uploaded_file) as source:
            validate_image(source)

            source.load()

            with normalize_image(source) as normalized:

                # Основное изображение.
                with resize_image(
                    normalized,
                    settings.RACE_PHOTO_MAX_DIMENSION,
                ) as main_image:

                    width, height = main_image.size

                    image_bytes = encode_webp(
                        main_image,
                        settings.RACE_PHOTO_WEBP_QUALITY,
                    )

                    # Миниатюра для галереи.
                    with resize_image(
                        main_image,
                        settings.RACE_PHOTO_THUMBNAIL_SIZE,
                    ) as thumbnail:

                        thumbnail_bytes = encode_webp(
                            thumbnail,
                            settings.RACE_PHOTO_THUMBNAIL_QUALITY,
                        )

                    # Квадратная фотография для карты.
                    with create_marker_image(
                        main_image,
                    ) as marker:

                        marker_bytes = encode_webp(
                            marker,
                            settings.RACE_PHOTO_MARKER_QUALITY,
                        )

        return ProcessedPhoto(
            image=image_bytes,
            thumbnail=thumbnail_bytes,
            marker_image=marker_bytes,
            width=width,
            height=height,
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
            "Не удалось обработать фотографию."
        ) from exc
