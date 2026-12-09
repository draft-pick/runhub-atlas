from django.db import transaction
from django.db.models.signals import post_save, post_delete
from django.dispatch import receiver

from .models import AthleteProfile, User


@receiver(post_save, sender=User)
def create_athlete_profile(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        AthleteProfile.objects.get_or_create(user=instance)


@receiver(post_delete, sender=AthleteProfile)
def delete_athlete_avatar(sender, instance, using, **kwargs):
    if not instance.avatar:
        return

    storage = instance.avatar.storage
    filename = instance.avatar.name

    transaction.on_commit(
        lambda: storage.delete(filename),
        using=using,
        robust=True,
    )
