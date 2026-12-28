from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q


# ============================================================
# PERSONAL RECORD
# ============================================================

class PersonalRecord(models.Model):

    class Distance(models.TextChoices):
        M400 = "400m", "400 м"
        M800 = "800m", "800 м"
        KM1 = "1km", "1 км"
        MILE = "1mile", "1 миля"
        KM3 = "3km", "3 км"
        KM5 = "5km", "5 км"
        KM10 = "10km", "10 км"
        HALF_MARATHON = "half_marathon", "Полумарафон"
        MARATHON = "marathon", "Марафон"
        LONGEST = "longest", "Самая длинная тренировка"

    DISTANCE_METERS = {
        Distance.M400: Decimal("400"),
        Distance.M800: Decimal("800"),
        Distance.KM1: Decimal("1000"),
        Distance.MILE: Decimal("1609.344"),
        Distance.KM3: Decimal("3000"),
        Distance.KM5: Decimal("5000"),
        Distance.KM10: Decimal("10000"),
        Distance.HALF_MARATHON: Decimal("21097.5"),
        Distance.MARATHON: Decimal("42195"),
    }

    DISTANCE_ORDER = {
        value: index
        for index, value in enumerate(Distance.values)
    }

    athlete = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="personal_records",
        verbose_name="Спортсмен",
    )

    distance_type = models.CharField(
        max_length=30,
        choices=Distance.choices,
        verbose_name="Тип дистанции",
    )

    distance_meters = models.DecimalField(
        max_digits=12,
        decimal_places=3,
        validators=[MinValueValidator(Decimal("0.001"))],
        verbose_name="Дистанция, м",
    )

    elapsed_time_ms = models.PositiveBigIntegerField(
        validators=[MinValueValidator(1)],
        verbose_name="Полное время, мс",
    )

    achieved_at = models.DateTimeField(
        verbose_name="Дата и время рекорда",
    )

    source_activity_id = models.CharField(
        max_length=100,
        verbose_name="ID исходной тренировки",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="Создано",
    )

    updated_at = models.DateTimeField(
        auto_now=True,
        verbose_name="Обновлено",
    )

    class Meta:
        verbose_name = "Личный рекорд"
        verbose_name_plural = "Личные рекорды"

        constraints = [
            models.UniqueConstraint(
                fields=["athlete", "distance_type"],
                name="unique_athlete_personal_record",
            ),
            models.CheckConstraint(
                condition=Q(
                    distance_type__in=[
                        "400m",
                        "800m",
                        "1km",
                        "1mile",
                        "3km",
                        "5km",
                        "10km",
                        "half_marathon",
                        "marathon",
                        "longest",
                    ]
                ),
                name="record_valid_distance_type",
            ),
            models.CheckConstraint(
                condition=Q(distance_meters__gt=0),
                name="record_positive_distance",
            ),
            models.CheckConstraint(
                condition=Q(elapsed_time_ms__gt=0),
                name="record_positive_elapsed_time",
            ),
        ]

    def clean(self):
        super().clean()

        errors = {}

        expected_distance = self.DISTANCE_METERS.get(
            self.distance_type,
        )

        if (
            expected_distance is not None
            and self.distance_meters is not None
            and self.distance_meters != expected_distance
        ):
            errors["distance_meters"] = (
                f"Дистанция должна составлять "
                f"{expected_distance} м."
            )

        if (
            self.distance_meters is not None
            and self.distance_meters <= 0
        ):
            errors["distance_meters"] = (
                "Дистанция должна быть больше нуля."
            )

        if (
            self.elapsed_time_ms is not None
            and self.elapsed_time_ms <= 0
        ):
            errors["elapsed_time_ms"] = (
                "Время должно быть больше нуля."
            )

        if errors:
            raise ValidationError(errors)

    @property
    def distance_km(self):
        return self.distance_meters / Decimal("1000")

    @property
    def elapsed_time_seconds(self):
        return (
            Decimal(self.elapsed_time_ms)
            / Decimal("1000")
        )

    @property
    def average_pace_seconds(self):
        if not self.distance_meters:
            return None

        return round(
            Decimal(self.elapsed_time_ms)
            / self.distance_meters
        )

    @property
    def sort_order(self):
        return self.DISTANCE_ORDER.get(
            self.distance_type,
            999,
        )

    def is_better_result(
        self,
        *,
        distance_meters,
        elapsed_time_ms,
    ):
        distance_meters = Decimal(str(distance_meters))

        if distance_meters <= 0 or elapsed_time_ms <= 0:
            return False

        if self.distance_type == self.Distance.LONGEST:
            if distance_meters != self.distance_meters:
                return distance_meters > self.distance_meters

            return elapsed_time_ms < self.elapsed_time_ms

        if distance_meters != self.distance_meters:
            return False

        return elapsed_time_ms < self.elapsed_time_ms

    def __str__(self):
        return (
            f"{self.athlete.username} — "
            f"{self.get_distance_type_display()}"
        )


# ============================================================
# GARMIN SYNC STATE
# ============================================================

class GarminSyncState(models.Model):

    class Status(models.TextChoices):
        IDLE = "idle", "Ожидание"
        SYNCING = "syncing", "Синхронизация"
        SUCCESS = "success", "Завершено"
        ERROR = "error", "Ошибка"

    class SyncMode(models.TextChoices):
        INITIAL = "initial", "Первичная"
        AUTOMATIC = "automatic", "Автоматическая"
        MANUAL = "manual", "Ручная"

    class SyncStage(models.TextChoices):
        IDLE = "idle", "Ожидание"
        AUTHENTICATING = "authenticating", "Авторизация Garmin"
        FETCHING = "fetching", "Получение списка тренировок"
        PROCESSING = "processing", "Обработка тренировок"
        COMPLETED = "completed", "Синхронизация завершена"
        FAILED = "failed", "Ошибка синхронизации"

    class KeyStatus(models.TextChoices):
        UNKNOWN = "unknown", "Не проверен"
        VALID = "valid", "Действителен"
        INVALID = "invalid", "Недействителен"
        UNAVAILABLE = "unavailable", "Проверка недоступна"

    athlete = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="garmin_sync_state",
        verbose_name="Спортсмен",
    )

    garmin_owner_id = models.PositiveBigIntegerField(
        null=True,
        blank=True,
        editable=False,
        validators=[MinValueValidator(1)],
        verbose_name="ID владельца аккаунта Garmin",
    )

    is_connected = models.BooleanField(
        default=False,
        verbose_name="Garmin подключён",
    )

    sync_enabled = models.BooleanField(
        default=False,
        verbose_name="Автоматическая синхронизация",
    )

    manual_sync_requested_at = models.DateTimeField(
        null=True,
        blank=True,
        default=None,
        verbose_name="Запрошена ручная синхронизация",
    )

    initial_sync_completed = models.BooleanField(
        default=False,
        verbose_name="Первичная синхронизация завершена",
    )

    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.IDLE,
        verbose_name="Статус",
    )

    last_sync_mode = models.CharField(
        max_length=20,
        choices=SyncMode.choices,
        blank=True,
        default="",
        verbose_name="Режим последней синхронизации",
    )

    last_sync_started_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Начало синхронизации",
    )

    last_sync_finished_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Окончание синхронизации",
    )

    last_successful_sync_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Последняя успешная синхронизация",
    )

    key_expires_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Срок действия ключа",
    )

    key_status = models.CharField(
        max_length=20,
        choices=KeyStatus.choices,
        default=KeyStatus.UNKNOWN,
        verbose_name="Статус API Key",
    )

    key_checked_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Последняя проверка API Key",
    )

    sync_stage = models.CharField(
        max_length=20,
        choices=SyncStage.choices,
        default=SyncStage.IDLE,
        verbose_name="Этап синхронизации",
    )

    activities_total = models.PositiveIntegerField(
        null=True,
        blank=True,
        default=None,
        verbose_name="Всего тренировок для обработки",
    )

    activities_completed = models.PositiveIntegerField(
        default=0,
        verbose_name="Завершено проверок тренировок",
    )

    activities_skipped = models.PositiveIntegerField(
        default=0,
        verbose_name="Пропущено тренировок",
    )

    sync_progress_updated_at = models.DateTimeField(
        null=True,
        blank=True,
        verbose_name="Последнее обновление прогресса",
    )

    activities_checked = models.PositiveIntegerField(
        default=0,
        verbose_name="Проверено тренировок",
    )

    activities_processed = models.PositiveIntegerField(
        default=0,
        verbose_name="Обработано тренировок",
    )

    records_updated = models.PositiveIntegerField(
        default=0,
        verbose_name="Обновлено рекордов",
    )

    errors_count = models.PositiveIntegerField(
        default=0,
        verbose_name="Количество ошибок",
    )

    last_error = models.TextField(
        blank=True,
        default="",
        verbose_name="Последняя ошибка",
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
    )

    updated_at = models.DateTimeField(
        auto_now=True,
    )

    class Meta:
        verbose_name = "Синхронизация Garmin"
        verbose_name_plural = "Синхронизации Garmin"

    @property
    def sync_progress_percent(self):
        if self.activities_total is None:
            return None
        if self.activities_total == 0:
            return 100 if self.status == self.Status.SUCCESS else 0
        return min(
            100, self.activities_completed * 100 // self.activities_total)

    @property
    def activities_remaining(self):
        if self.activities_total is None:
            return None
        return max(0, self.activities_total - self.activities_completed)

    def __str__(self):
        return f"Garmin — {self.athlete.username}"


# ============================================================
# PROCESSED ACTIVITY
# ============================================================

class ProcessedActivity(models.Model):

    athlete = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="processed_garmin_activities",
        verbose_name="Спортсмен",
    )

    activity_id = models.CharField(
        max_length=100,
        verbose_name="ID тренировки Garmin",
    )

    track = models.JSONField(null=True, blank=True)
    track_point_count = models.PositiveIntegerField(default=0)
    track_checked_at = models.DateTimeField(null=True, blank=True)

    records_processed = models.BooleanField(default=True)
    summary_synced_at = models.DateTimeField(null=True, blank=True)

    started_at = models.DateTimeField(null=True, blank=True)
    distance_meters = models.DecimalField(
        max_digits=12,
        decimal_places=3,
        null=True,
        blank=True,
        validators=[MinValueValidator(Decimal("0"))],
    )

    processed_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="Дата обработки",
    )

    class Meta:
        verbose_name = "Обработанная тренировка"
        verbose_name_plural = "Обработанные тренировки"

        ordering = ["-processed_at"]

        constraints = [
            models.UniqueConstraint(
                fields=["athlete", "activity_id"],
                name="unique_processed_garmin_activity",
            ),
        ]

    def __str__(self):
        return (
            f"{self.athlete.username} — "
            f"{self.activity_id}"
        )


class GarminCredential(models.Model):
    athlete = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="garmin_credential",
        verbose_name="Спортсмен",
    )

    encrypted_api_key = models.TextField(
        verbose_name="Зашифрованный API Key",
        editable=False,
    )

    created_at = models.DateTimeField(
        auto_now_add=True,
        verbose_name="Дата подключения",
    )

    updated_at = models.DateTimeField(
        auto_now=True,
        verbose_name="Дата обновления",
    )

    class Meta:
        verbose_name = "Подключение Garmin"
        verbose_name_plural = "Подключения Garmin"

    def __str__(self):
        return f"Garmin — {self.athlete.username}"
