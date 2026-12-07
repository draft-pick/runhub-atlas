import logging

from uuid import uuid4

from django.db import transaction
from django.utils import timezone

from races.models import (
    RaceParticipation,
    RaceParticipationPhoto,
)
from races.services.photo_processor import process_photo


logger = logging.getLogger(__name__)


# ============================================================
# EXCEPTIONS
# ============================================================

class PhotoGalleryError(Exception):
    """Базовая ошибка фотогалереи."""


class PhotoLimitError(PhotoGalleryError):
    """Достигнут лимит фотографий."""


class PhotoNotFoundError(PhotoGalleryError):
    """Фотография не найдена."""


class PhotoOrderError(PhotoGalleryError):
    """Некорректный порядок фотографий."""


class PhotoPermissionError(PhotoGalleryError):
    """Нет доступа к управлению галереей."""


# ============================================================
# HELPERS
# ============================================================

def get_owned_participation(participation_id, athlete):
    """
    Возвращает участие, принадлежащее спортсмену.

    Запись блокируется на время транзакции.
    """

    if not athlete or not athlete.is_authenticated:
        raise PhotoPermissionError(
            "Необходима авторизация."
        )

    try:
        return (
            RaceParticipation.objects
            .select_for_update()
            .get(
                pk=participation_id,
                athlete=athlete,
            )
        )

    except RaceParticipation.DoesNotExist as exc:
        raise PhotoPermissionError(
            "Участие не найдено."
        ) from exc


def lock_gallery(participation):
    """
    Получает блокировку записи для изменения галереи.

    Дополнительный UPDATE необходим для SQLite,
    где select_for_update не блокирует строки.
    """

    RaceParticipation.objects.filter(
        pk=participation.pk,
    ).update(
        updated_at=timezone.now(),
    )


def get_gallery_photos(participation):
    return list(
        participation.photos.order_by(
            "position",
            "pk",
        )
    )


def get_gallery_photo(participation, photo_id):
    try:
        return participation.photos.get(
            pk=photo_id,
        )

    except RaceParticipationPhoto.DoesNotExist as exc:
        raise PhotoNotFoundError(
            "Фотография не найдена."
        ) from exc


def delete_storage_files(files):
    """
    Удаляет физические файлы через Storage API.
    """

    for storage, filename in files:
        if not filename:
            continue

        try:
            storage.delete(filename)

        except Exception:
            logger.exception(
                "Failed to delete gallery file: %s",
                filename,
            )


def get_photo_files(photo):
    return [
        (photo.image.storage, photo.image.name),
        (photo.thumbnail.storage, photo.thumbnail.name),
        (
            photo.marker_image.storage,
            photo.marker_image.name,
        ),
    ]


def normalize_positions(photos):
    """
    Восстанавливает последовательную нумерацию
    фотографий от 0 до N-1.
    """

    changed = []

    for position, photo in enumerate(photos):
        if photo.position != position:
            photo.position = position
            changed.append(photo)

    if changed:
        RaceParticipationPhoto.objects.bulk_update(
            changed,
            ["position"],
        )


# ============================================================
# ADD PHOTO
# ============================================================

def add_photo(
    *,
    participation_id,
    athlete,
    uploaded_file,
):
    """
    Обрабатывает и сохраняет фотографию.

    Первая фотография автоматически становится обложкой.
    """

    participation = get_owned_participation(
        participation_id,
        athlete,
    )

    if (
        participation.photos.count()
        >= RaceParticipationPhoto.MAX_PHOTOS
    ):
        raise PhotoLimitError(
            "Можно добавить не более 10 фотографий."
        )

    # Обрабатываем изображение вне транзакции,
    # чтобы не блокировать SQLite во время сжатия.
    processed = process_photo(uploaded_file)

    saved_files = []

    try:
        with transaction.atomic():
            participation = get_owned_participation(
                participation_id,
                athlete,
            )

            lock_gallery(participation)

            photos = get_gallery_photos(
                participation,
            )

            if (
                len(photos)
                >= RaceParticipationPhoto.MAX_PHOTOS
            ):
                raise PhotoLimitError(
                    "Можно добавить не более 10 фотографий."
                )

            normalize_positions(photos)

            filename = f"{uuid4().hex}.webp"

            photo = RaceParticipationPhoto(
                participation=participation,
                width=processed.width,
                height=processed.height,
                size_bytes=processed.size_bytes,
                position=len(photos),
                is_cover=not any(
                    item.is_cover
                    for item in photos
                ),
            )

            photo.image.save(
                filename,
                processed.get_image_file(filename),
                save=False,
            )

            saved_files.append(
                (
                    photo.image.storage,
                    photo.image.name,
                )
            )

            photo.thumbnail.save(
                filename,
                processed.get_thumbnail_file(filename),
                save=False,
            )

            saved_files.append(
                (
                    photo.thumbnail.storage,
                    photo.thumbnail.name,
                )
            )

            photo.marker_image.save(
                filename,
                processed.get_marker_file(filename),
                save=False,
            )

            saved_files.append(
                (
                    photo.marker_image.storage,
                    photo.marker_image.name,
                )
            )

            photo.save(force_insert=True)

        return photo

    except Exception:
        delete_storage_files(saved_files)
        raise


# ============================================================
# SET COVER
# ============================================================

@transaction.atomic
def set_cover(
    *,
    participation_id,
    photo_id,
    athlete,
):
    """
    Назначает фотографию обложкой участия.
    """

    participation = get_owned_participation(
        participation_id,
        athlete,
    )

    lock_gallery(participation)

    photo = get_gallery_photo(
        participation,
        photo_id,
    )

    if photo.is_cover:
        return photo

    participation.photos.filter(
        is_cover=True,
    ).update(
        is_cover=False,
    )

    photo.is_cover = True

    photo.save(
        update_fields=["is_cover"],
    )

    return photo


# ============================================================
# REORDER PHOTOS
# ============================================================

@transaction.atomic
def reorder_photos(
    *,
    participation_id,
    athlete,
    photo_ids,
):
    """
    Сохраняет новый порядок фотографий.

    photo_ids должен содержать идентификаторы
    всех фотографий галереи без повторений.
    """

    participation = get_owned_participation(
        participation_id,
        athlete,
    )

    lock_gallery(participation)

    photos = get_gallery_photos(
        participation,
    )

    if not isinstance(photo_ids, (list, tuple)):
        raise PhotoOrderError(
            "Передан некорректный список фотографий."
        )

    if any(
        type(photo_id) is not int or photo_id <= 0
        for photo_id in photo_ids
    ):
        raise PhotoOrderError(
            "Некорректный идентификатор фотографии."
        )

    photo_map = {
        photo.pk: photo
        for photo in photos
    }

    if (
        len(photo_ids) != len(photos)
        or len(set(photo_ids)) != len(photo_ids)
        or set(photo_ids) != set(photo_map)
    ):
        raise PhotoOrderError(
            "Необходимо передать все фотографии "
            "галереи без повторений."
        )

    ordered_photos = [
        photo_map[photo_id]
        for photo_id in photo_ids
    ]

    normalize_positions(ordered_photos)

    return ordered_photos


# ============================================================
# DELETE PHOTO
# ============================================================

@transaction.atomic
def delete_photo(
    *,
    participation_id,
    photo_id,
    athlete,
):
    """
    Удаляет фотографию из галереи.

    Если удалена обложка, обложкой становится
    первая оставшаяся фотография.

    Если галерея опустела, возвращается
    стандартный маркер карты.

    Физические файлы удаляются обработчиком
    сигнала post_delete после завершения транзакции.
    """

    participation = get_owned_participation(
        participation_id,
        athlete,
    )

    lock_gallery(participation)

    photo = get_gallery_photo(
        participation,
        photo_id,
    )

    was_cover = photo.is_cover

    photo.delete()

    remaining_photos = get_gallery_photos(
        participation,
    )

    normalize_positions(remaining_photos)

    if remaining_photos:
        if was_cover or not any(
            item.is_cover
            for item in remaining_photos
        ):
            new_cover = remaining_photos[0]

            new_cover.is_cover = True

            new_cover.save(
                update_fields=["is_cover"],
            )

    else:
        if (
            participation.map_marker_type
            == RaceParticipation.MapMarkerType.PHOTO
        ):
            participation.map_marker_type = (
                RaceParticipation.MapMarkerType.MARKER
            )

            participation.save(
                update_fields=[
                    "map_marker_type",
                    "updated_at",
                ],
            )

    return remaining_photos