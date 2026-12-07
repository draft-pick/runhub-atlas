from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q


# ============================================================
# Соревнование
# ============================================================

class Race(models.Model):
    name = models.CharField(max_length=255)
    country = models.CharField(max_length=100)
    city = models.CharField(max_length=150)

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(Decimal("-90")),
            MaxValueValidator(Decimal("90")),
        ],
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(Decimal("-180")),
            MaxValueValidator(Decimal("180")),
        ],
    )

    website = models.URLField(max_length=500, blank=True)
    description = models.TextField(blank=True)

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        related_name="created_races",
        null=True,
        blank=True,
        editable=False,
        verbose_name="Автор соревнования",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Соревнование"
        verbose_name_plural = "Соревнования"
        ordering = ["name"]

        constraints = [
            models.UniqueConstraint(
                fields=["name", "country", "city"],
                name="unique_race_location",
            ),
            models.CheckConstraint(
                condition=(
                    Q(latitude__isnull=True, longitude__isnull=True)
                    | Q(
                        latitude__isnull=False,
                        longitude__isnull=False,
                        latitude__gte=-90,
                        latitude__lte=90,
                        longitude__gte=-180,
                        longitude__lte=180,
                    )
                ),
                name="race_valid_coordinates",
            ),
        ]

        indexes = [
            models.Index(fields=["country", "city"]),
        ]

    def clean(self):
        super().clean()

        if (self.latitude is None) != (self.longitude is None):
            raise ValidationError(
                "Широта и долгота должны быть указаны вместе."
            )

    def __str__(self):
        return self.name


# ============================================================
# Проведение соревнования
# ============================================================

class RaceEdition(models.Model):
    race = models.ForeignKey(
        Race,
        on_delete=models.CASCADE,
        related_name="editions",
    )

    year = models.PositiveSmallIntegerField(
        validators=[
            MinValueValidator(1),
            MaxValueValidator(9999),
        ],
    )

    date = models.DateField(null=True, blank=True)

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(Decimal("-90")),
            MaxValueValidator(Decimal("90")),
        ],
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(Decimal("-180")),
            MaxValueValidator(Decimal("180")),
        ],
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Проведение соревнования"
        verbose_name_plural = "Проведения соревнований"
        ordering = ["-year", "-date"]

        constraints = [
            models.UniqueConstraint(
                fields=["race", "year"],
                name="unique_race_edition_year",
            ),
            models.CheckConstraint(
                condition=Q(year__gte=1, year__lte=9999),
                name="race_edition_valid_year",
            ),
            models.CheckConstraint(
                condition=(
                    Q(latitude__isnull=True, longitude__isnull=True)
                    | Q(
                        latitude__isnull=False,
                        longitude__isnull=False,
                        latitude__gte=-90,
                        latitude__lte=90,
                        longitude__gte=-180,
                        longitude__lte=180,
                    )
                ),
                name="edition_valid_coordinates",
            ),
        ]

    def clean(self):
        super().clean()

        errors = {}

        # Проверяем соответствие даты году проведения
        if self.date and self.date.year != self.year:
            errors["date"] = (
                "Дата должна соответствовать году проведения."
            )

        # Проверяем наличие обеих координат
        if (self.latitude is None) != (self.longitude is None):
            errors["latitude"] = (
                "Широта и долгота должны быть указаны вместе."
            )

        # Защищаем связанные участия спортсменов
        if self.pk:
            original = (
                RaceEdition.objects
                .filter(pk=self.pk)
                .values("race_id", "year")
                .first()
            )

            if original and self.participations.exists():
                if self.race_id != original["race_id"]:
                    errors["race"] = (
                        "Нельзя изменить соревнование, "
                        "если существуют связанные участия."
                    )

                if self.year != original["year"]:
                    errors["year"] = (
                        "Нельзя изменить год проведения, "
                        "если существуют связанные участия."
                    )

        if errors:
            raise ValidationError(errors)

    @property
    def effective_latitude(self):
        if self.latitude is not None:
            return self.latitude

        return self.race.latitude

    @property
    def effective_longitude(self):
        if self.longitude is not None:
            return self.longitude

        return self.race.longitude

    def __str__(self):
        return f"{self.race.name} — {self.year}"


# ============================================================
# Участие спортсмена
# ============================================================

class RaceParticipation(models.Model):

    class Status(models.TextChoices):
        WISHLIST = "wishlist", "Хочу участвовать"
        PLANNED = "planned", "Запланировано"
        FINISHED = "finished", "Финишировал"
        DNS = "dns", "Не стартовал"
        DNF = "dnf", "Не финишировал"

    class MapMarkerType(models.TextChoices):
        MARKER = "marker", "Маркер"
        PHOTO = "photo", "Фото"

    STATUS_COLORS = {
        Status.WISHLIST: "#F59E0B",
        Status.PLANNED: "#3B82F6",
        Status.FINISHED: "#22C55E",
        Status.DNS: "#94A3B8",
        Status.DNF: "#EF4444",
    }

    athlete = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="race_participations",
    )

    race = models.ForeignKey(
        Race,
        on_delete=models.PROTECT,
        related_name="participations",
    )

    edition = models.ForeignKey(
        RaceEdition,
        on_delete=models.PROTECT,
        related_name="participations",
        null=True,
        blank=True,
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.WISHLIST,
    )

    date = models.DateField(null=True, blank=True)

    distance_meters = models.DecimalField(
        max_digits=10,
        decimal_places=3,
        null=True,
        blank=True,
        validators=[
            MinValueValidator(Decimal("0.001")),
        ],
    )

    target_time_seconds = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )

    finish_time_seconds = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
    )

    bib_number = models.CharField(
        max_length=30,
        blank=True,
    )

    result_url = models.URLField(
        max_length=500,
        blank=True,
    )

    comment = models.TextField(blank=True)

    map_marker_type = models.CharField(
        max_length=10,
        choices=MapMarkerType.choices,
        default=MapMarkerType.MARKER,
        verbose_name="Отображение на карте",
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Участие в соревновании"
        verbose_name_plural = "Участия в соревнованиях"
        ordering = ["-date", "-created_at"]

        indexes = [
            models.Index(fields=["athlete", "status"]),
            models.Index(fields=["athlete", "date"]),
            models.Index(fields=["status", "date"]),
        ]

        constraints = [
            models.CheckConstraint(
                condition=Q(
                    status__in=[
                        "wishlist",
                        "planned",
                        "finished",
                        "dns",
                        "dnf",
                    ]
                ),
                name="participation_valid_status",
            ),
            models.CheckConstraint(
                condition=(
                    Q(distance_meters__isnull=True)
                    | Q(distance_meters__gt=0)
                ),
                name="participation_positive_distance",
            ),
            models.CheckConstraint(
                condition=(
                    Q(target_time_seconds__isnull=True)
                    | Q(target_time_seconds__gt=0)
                ),
                name="participation_positive_target_time",
            ),
            models.CheckConstraint(
                condition=(
                    Q(finish_time_seconds__isnull=True)
                    | Q(finish_time_seconds__gt=0)
                ),
                name="participation_positive_finish_time",
            ),
            models.CheckConstraint(
                condition=(
                    Q(status="wishlist")
                    | Q(
                        date__isnull=False,
                        distance_meters__isnull=False,
                    )
                ),
                name="participation_required_race_data",
            ),
            models.CheckConstraint(
                condition=(
                    Q(finish_time_seconds__isnull=True)
                    | Q(status="finished")
                ),
                name="participation_finish_time_status",
            ),
            models.CheckConstraint(
                condition=Q(
                    map_marker_type__in=[
                        "marker",
                        "photo",
                    ]
                ),
                name="participation_valid_map_marker_type",
            ),
        ]

    # --------------------------------------------------------
    # Валидация
    # --------------------------------------------------------

    def clean(self):
        super().clean()

        errors = {}

        if self.edition_id and self.race_id:
            if self.edition.race_id != self.race_id:
                errors["edition"] = (
                    "Год проведения относится "
                    "к другому соревнованию."
                )

            if self.date and self.date.year != self.edition.year:
                errors["date"] = (
                    "Дата участия должна соответствовать "
                    "году проведения."
                )

        if self.status != self.Status.WISHLIST:
            if not self.date:
                errors["date"] = "Укажите дату соревнования."

            if self.distance_meters is None:
                errors["distance_meters"] = "Укажите дистанцию."

        if self.distance_meters is not None:
            if self.distance_meters <= 0:
                errors["distance_meters"] = (
                    "Дистанция должна быть больше нуля."
                )

        if self.target_time_seconds is not None:
            if self.target_time_seconds <= 0:
                errors["target_time_seconds"] = (
                    "Целевое время должно быть больше нуля."
                )

        if self.finish_time_seconds is not None:
            if self.finish_time_seconds <= 0:
                errors["finish_time_seconds"] = (
                    "Время финиша должно быть больше нуля."
                )

            elif self.status != self.Status.FINISHED:
                errors["finish_time_seconds"] = (
                    "Время финиша доступно только "
                    "для завершённых стартов."
                )

        if errors:
            raise ValidationError(errors)

    # --------------------------------------------------------
    # Дистанция и время
    # --------------------------------------------------------

    @property
    def distance_km(self):
        if self.distance_meters is None:
            return None

        return self.distance_meters / Decimal("1000")

    @property
    def average_pace_seconds(self):
        if not self.distance_meters or not self.finish_time_seconds:
            return None

        return round(
            self.finish_time_seconds * 1000 / self.distance_meters
        )

    @property
    def target_pace_seconds(self):
        if not self.distance_meters or not self.target_time_seconds:
            return None

        return round(
            self.target_time_seconds * 1000 / self.distance_meters
        )

    @property
    def time_difference_seconds(self):
        if not self.target_time_seconds or not self.finish_time_seconds:
            return None

        return self.finish_time_seconds - self.target_time_seconds

    @property
    def target_achieved(self):
        difference = self.time_difference_seconds

        if difference is None:
            return None

        return difference <= 0

    # --------------------------------------------------------
    # Координаты для карты
    # --------------------------------------------------------

    @property
    def latitude(self):
        if self.edition_id:
            return self.edition.effective_latitude

        return self.race.latitude

    @property
    def longitude(self):
        if self.edition_id:
            return self.edition.effective_longitude

        return self.race.longitude

    # --------------------------------------------------------
    # Статус
    # --------------------------------------------------------

    @property
    def status_color(self):
        return self.STATUS_COLORS.get(self.status, "#94A3B8")

    @property
    def is_finished(self):
        return self.status == self.Status.FINISHED

    def __str__(self):
        return f"{self.athlete.username} — {self.race.name}"


# ============================================================
# Фотографии участия в соревновании
# ============================================================

class RaceParticipationPhoto(models.Model):

    MAX_PHOTOS = 10

    participation = models.ForeignKey(
        RaceParticipation,
        on_delete=models.CASCADE,
        related_name="photos",
        verbose_name="Участие в соревновании",
    )

    # --------------------------------------------------------
    # Изображения
    # --------------------------------------------------------

    image = models.FileField(
        upload_to="races/photos/",
        max_length=500,
        verbose_name="Фотография",
    )

    thumbnail = models.FileField(
        upload_to="races/thumbnails/",
        max_length=500,
        verbose_name="Миниатюра",
    )

    marker_image = models.FileField(
        upload_to="races/markers/",
        max_length=500,
        verbose_name="Фотография для карты",
    )

    # --------------------------------------------------------
    # Метаданные
    # --------------------------------------------------------

    width = models.PositiveIntegerField(
        verbose_name="Ширина",
    )

    height = models.PositiveIntegerField(
        verbose_name="Высота",
    )

    size_bytes = models.PositiveIntegerField(
        verbose_name="Размер фотографии",
    )

    # --------------------------------------------------------
    # Настройки галереи
    # --------------------------------------------------------

    position = models.PositiveSmallIntegerField(
        default=0,
        verbose_name="Порядок отображения",
    )

    is_cover = models.BooleanField(
        default=False,
        verbose_name="Обложка",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    class Meta:
        verbose_name = "Фотография соревнования"
        verbose_name_plural = "Фотографии соревнований"

        ordering = ["position", "pk"]

        constraints = [
            models.UniqueConstraint(
                fields=["participation"],
                condition=Q(is_cover=True),
                name="unique_participation_photo_cover",
            ),
            models.CheckConstraint(
                condition=Q(
                    position__gte=0,
                    position__lt=10,
                ),
                name="participation_photo_valid_position",
            ),
        ]

    def __str__(self):
        return (
            f"{self.participation} — "
            f"Фото {self.position + 1}"
        )
