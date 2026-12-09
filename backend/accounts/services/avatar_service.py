from django.db import transaction

from ..models import AthleteProfile
from .avatar_processor import process_avatar


def save_avatar(profile, uploaded_file):
    """
    Обрабатывает и сохраняет новый аватар.
    Предыдущий файл удаляется после фиксации транзакции.
    """

    processed_file = process_avatar(uploaded_file)

    new_name = None
    storage = profile.avatar.storage

    try:
        with transaction.atomic():
            profile = (
                AthleteProfile.objects
                .select_for_update()
                .get(pk=profile.pk)
            )

            old_name = profile.avatar.name

            profile.avatar.save(
                processed_file.name,
                processed_file,
                save=False,
            )

            new_name = profile.avatar.name

            profile.save(
                update_fields=["avatar", "updated_at"],
            )

            if old_name and old_name != new_name:
                transaction.on_commit(
                    lambda: storage.delete(old_name),
                    robust=True,
                )

    except Exception:
        if new_name:
            storage.delete(new_name)

        raise

    finally:
        processed_file.close()

    return profile


def delete_avatar(profile):
    """
    Удаляет аватар спортсмена.
    Файл удаляется после фиксации транзакции.
    """

    with transaction.atomic():
        profile = (
            AthleteProfile.objects
            .select_for_update()
            .get(pk=profile.pk)
        )

        old_name = profile.avatar.name

        if not old_name:
            return profile

        storage = profile.avatar.storage

        profile.avatar = ""

        profile.save(
            update_fields=["avatar", "updated_at"],
        )

        transaction.on_commit(
            lambda: storage.delete(old_name),
            robust=True,
        )

    return profile
