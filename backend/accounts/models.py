
from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    class Meta:
        verbose_name = "Пользователь"
        verbose_name_plural = "Пользователи"

    def __str__(self):
        return self.username


class AthleteProfile(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="athlete_profile",
    )

    bio = models.TextField(blank=True)

    avatar = models.ImageField(
        upload_to="athletes/avatars/",
        max_length=500,
        blank=True,
        verbose_name="Аватар",
    )

    # Privacy settings

    is_public = models.BooleanField(default=False)
    show_past_races = models.BooleanField(default=False)
    show_future_races = models.BooleanField(default=False)
    show_records = models.BooleanField(default=False)
    show_statistics = models.BooleanField(default=False)

    # Onboarding

    onboarding_completed = models.BooleanField(
        default=False,
        verbose_name="Первоначальная настройка завершена",
    )

    # Timestamps

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Профиль спортсмена"
        verbose_name_plural = "Профили спортсменов"

    def __str__(self):
        return self.user.get_full_name() or self.user.username
