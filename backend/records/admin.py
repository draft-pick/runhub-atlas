
from django.contrib import admin

from .models import (
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)


# ============================================================
# READ-ONLY ADMIN
# ============================================================

class ReadOnlyAdmin(admin.ModelAdmin):

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


# ============================================================
# PERSONAL RECORDS
# ============================================================

@admin.register(PersonalRecord)
class PersonalRecordAdmin(ReadOnlyAdmin):

    list_display = (
        "athlete",
        "distance_type",
        "display_distance",
        "display_elapsed_time",
        "display_pace",
        "achieved_at",
        "updated_at",
    )

    list_filter = (
        "distance_type",
        "achieved_at",
    )

    search_fields = (
        "athlete__username",
        "athlete__first_name",
        "athlete__last_name",
        "source_activity_id",
    )

    list_select_related = ("athlete",)

    ordering = (
        "athlete__username",
        "distance_meters",
    )

    list_per_page = 50

    @admin.display(description="Дистанция")
    def display_distance(self, obj):
        return f"{obj.distance_km:.3f} км"

    @admin.display(description="Результат")
    def display_elapsed_time(self, obj):
        seconds = obj.elapsed_time_ms // 1000
        milliseconds = obj.elapsed_time_ms % 1000

        hours, remainder = divmod(seconds, 3600)
        minutes, seconds = divmod(remainder, 60)

        return (
            f"{hours:02d}:{minutes:02d}:"
            f"{seconds:02d}.{milliseconds:03d}"
        )

    @admin.display(description="Темп")
    def display_pace(self, obj):
        pace = obj.average_pace_seconds

        if pace is None:
            return "—"

        minutes, seconds = divmod(pace, 60)

        return f"{minutes}:{seconds:02d} /км"


# ============================================================
# GARMIN SYNC STATE
# ============================================================

@admin.register(GarminSyncState)
class GarminSyncStateAdmin(ReadOnlyAdmin):

    list_display = (
        "athlete",
        "is_connected",
        "sync_enabled",
        "initial_sync_completed",
        "status",
        "last_successful_sync_at",
        "key_expires_at",
        "activities_processed",
        "records_updated",
        "errors_count",
    )

    list_filter = (
        "is_connected",
        "sync_enabled",
        "initial_sync_completed",
        "status",
        "last_sync_mode",
    )

    search_fields = (
        "athlete__username",
        "athlete__first_name",
        "athlete__last_name",
    )

    list_select_related = ("athlete",)

    ordering = ("athlete__username",)

    exclude = ("last_error",)

    list_per_page = 50


# ============================================================
# PROCESSED ACTIVITIES
# ============================================================

@admin.register(ProcessedActivity)
class ProcessedActivityAdmin(ReadOnlyAdmin):

    list_display = (
        "athlete",
        "activity_id",
        "processed_at",
    )

    list_filter = ("processed_at",)

    search_fields = (
        "athlete__username",
        "activity_id",
    )

    list_select_related = ("athlete",)

    ordering = ("-processed_at",)

    list_per_page = 100
