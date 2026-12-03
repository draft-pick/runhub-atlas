from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import AthleteProfile, User


@receiver(post_save, sender=User)
def create_athlete_profile(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        AthleteProfile.objects.get_or_create(user=instance)
