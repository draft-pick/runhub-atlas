from django.utils import timezone

from rest_framework import serializers

from .models import GarminSyncState, PersonalRecord, ProcessedActivity


# ============================================================
# PERSONAL RECORD
# ============================================================

class PersonalRecordSerializer(serializers.ModelSerializer):

    distance_label = serializers.CharField(
        source="get_distance_type_display",
        read_only=True,
    )

    distance_km = serializers.DecimalField(
        max_digits=12,
        decimal_places=6,
        read_only=True,
    )

    elapsed_time_seconds = serializers.DecimalField(
        max_digits=19,
        decimal_places=3,
        read_only=True,
    )

    average_pace_seconds = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    sort_order = serializers.IntegerField(
        read_only=True,
    )

    class Meta:
        model = PersonalRecord

        fields = (
            "id",
            "distance_type",
            "distance_label",
            "distance_meters",
            "distance_km",
            "elapsed_time_ms",
            "elapsed_time_seconds",
            "average_pace_seconds",
            "achieved_at",
            "sort_order",
        )

        read_only_fields = fields


# ============================================================
# DISTANCE TYPE
# ============================================================

class RecordDistanceSerializer(serializers.Serializer):

    value = serializers.CharField(
        read_only=True,
    )

    label = serializers.CharField(
        read_only=True,
    )

    distance_meters = serializers.DecimalField(
        max_digits=12,
        decimal_places=3,
        allow_null=True,
        read_only=True,
    )

    sort_order = serializers.IntegerField(
        read_only=True,
    )


# ============================================================
# GARMIN SYNC STATE
# ============================================================

class GarminSyncStateSerializer(serializers.ModelSerializer):

    status_label = serializers.CharField(
        source="get_status_display",
        read_only=True,
    )

    key_status_label = serializers.CharField(
        source="get_key_status_display",
        read_only=True,
    )

    key_expired = serializers.SerializerMethodField()

    processed_activities_count = (
        serializers.SerializerMethodField()
    )

    # --------------------------------------------------------
    # SYNC PROGRESS
    # --------------------------------------------------------

    sync_stage_label = serializers.CharField(
        source="get_sync_stage_display",
        read_only=True,
    )

    sync_progress_percent = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    activities_remaining = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = GarminSyncState

        fields = (
            "is_connected",
            "sync_enabled",
            "initial_sync_completed",

            # Manual sync request
            "manual_sync_requested_at",

            # Sync status
            "status",
            "status_label",
            "last_sync_mode",
            "last_sync_started_at",
            "last_sync_finished_at",
            "last_successful_sync_at",

            # API Key
            "key_status",
            "key_status_label",
            "key_checked_at",
            "key_expires_at",
            "key_expired",

            # Sync progress
            "sync_stage",
            "sync_stage_label",
            "sync_progress_percent",
            "sync_progress_updated_at",

            # Current sync counters
            "activities_total",
            "activities_checked",
            "activities_completed",
            "activities_processed",
            "activities_skipped",
            "activities_remaining",
            "records_updated",
            "errors_count",

            # Total processed activities
            "processed_activities_count",

            "updated_at",
        )

        read_only_fields = fields

    def get_key_expired(self, obj):

        if obj.key_expires_at is None:
            return None

        return obj.key_expires_at <= timezone.now()

    def get_processed_activities_count(self, obj):

        return (
            obj.athlete
            .processed_garmin_activities
            .filter(records_processed=True)
            .count()
        )


# ============================================================
# GARMIN CONNECT
# ============================================================

class GarminConnectSerializer(serializers.Serializer):
    """
    Входные данные для подключения Garmin Connect.
    """

    api_key = serializers.CharField(
        write_only=True,
        required=True,
        allow_blank=False,
        trim_whitespace=True,
        max_length=8192,
        style={
            "input_type": "password",
        },
        error_messages={
            "required": "Укажите Garmin API Key.",
            "blank": "Garmin API Key не может быть пустым.",
            "max_length": "Garmin API Key слишком длинный.",
        },
    )

    key_expires_at = serializers.DateTimeField(
        required=False,
        allow_null=True,
        default=None,
    )

    def validate_api_key(self, value):

        if any(character.isspace() for character in value):

            raise serializers.ValidationError(
                "Garmin API Key не должен содержать пробелы."
            )

        return value

    def validate_key_expires_at(self, value):

        if value is None:

            return None

        if value <= timezone.now():

            raise serializers.ValidationError(
                "Срок действия Garmin API Key уже истёк."
            )

        return value


# ============================================================
# GARMIN SETTINGS
# ============================================================

class GarminSettingsSerializer(serializers.Serializer):
    """
    Настройки автоматической синхронизации Garmin.
    """

    sync_enabled = serializers.BooleanField(
        required=True,
        error_messages={
            "required": (
                "Укажите состояние автоматической синхронизации."
            ),
            "invalid": (
                "Допустимые значения: true или false."
            ),
        },
    )

    def validate(self, attrs):

        if "sync_enabled" not in attrs:

            raise serializers.ValidationError({
                "sync_enabled": (
                    "Укажите состояние автоматической синхронизации."
                ),
            })

        return attrs


# ============================================================
# GARMIN SYNC REQUEST
# ============================================================

class GarminSyncRequestSerializer(serializers.Serializer):
    """
    Параметры ручного запуска синхронизации Garmin.
    """

    full_sync = serializers.BooleanField(
        required=False,
        default=False,
        error_messages={
            "invalid": (
                "Допустимые значения: true или false."
            ),
        },
    )


class ActivitySummarySerializer(serializers.ModelSerializer):
    has_track = serializers.SerializerMethodField()

    class Meta:
        model = ProcessedActivity
        fields = (
            "activity_id", "started_at", "distance_meters",
            "has_track", "track_point_count", "track_checked_at",
        )
        read_only_fields = fields

    def get_has_track(self, obj):
        return obj.track_point_count >= 2
