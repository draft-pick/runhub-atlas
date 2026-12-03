from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import AthleteProfile, User


@admin.register(User)
class CustomUserAdmin(UserAdmin):
    pass


@admin.register(AthleteProfile)
class AthleteProfileAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "is_public",
        "show_past_races",
        "show_future_races",
        "show_records",
        "show_statistics",
        "created_at",
    )

    list_filter = (
        "is_public",
        "show_past_races",
        "show_future_races",
        "show_records",
        "show_statistics",
    )

    search_fields = (
        "user__username",
        "user__first_name",
        "user__last_name",
    )

    readonly_fields = ("created_at", "updated_at")
