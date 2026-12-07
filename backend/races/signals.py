from django.db import transaction
from django.db.models.signals import post_delete
from django.dispatch import receiver

from races.models import RaceParticipationPhoto
from races.services.photo_gallery import (
    delete_storage_files,
    get_photo_files,
)


# ============================================================
# PHOTO FILE CLEANUP
# ============================================================

@receiver(
    post_delete,
    sender=RaceParticipationPhoto,
    dispatch_uid="races.delete_participation_photo_files",
)
def delete_participation_photo_files(
    sender,
    instance,
    using,
    **kwargs,
):
    """
    Удаляет физические файлы фотографии после
    успешного завершения транзакции базы данных.

    Поддерживает:
    - удаление отдельной фотографии;
    - удаление участия в соревновании;
    - удаление аккаунта спортсмена;
    - массовое удаление через Django ORM.
    """

    files = get_photo_files(instance)

    transaction.on_commit(
        lambda: delete_storage_files(files),
        using=using,
    )
