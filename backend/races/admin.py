
from django.contrib import admin

from .models import Race, RaceEdition, RaceParticipation


class RaceEditionInline(admin.TabularInline):
    model = RaceEdition
    extra = 0
    fields = (
        "year",
        "date",
        "latitude",
        "longitude",
    )
    show_change_link = True


@admin.register(Race)
class RaceAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "country",
        "city",
        "has_coordinates",
        "updated_at",
    )

    list_filter = ("country", "city")

    search_fields = ("name", "country", "city")

    readonly_fields = ("created_at", "updated_at")

    ordering = ("name",)

    inlines = [RaceEditionInline]

    fieldsets = (
        ("Основная информация", {
            "fields": ("name", "country", "city"),
        }),
        ("Координаты", {
            "fields": ("latitude", "longitude"),
        }),
        ("Дополнительная информация", {
            "fields": ("website", "description"),
        }),
        ("Служебная информация", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",),
        }),
    )

    @admin.display(boolean=True, description="Координаты")
    def has_coordinates(self, obj):
        return (
            obj.latitude is not None
            and obj.longitude is not None
        )


@admin.register(RaceEdition)
class RaceEditionAdmin(admin.ModelAdmin):
    list_display = (
        "race",
        "year",
        "date",
        "updated_at",
    )

    list_filter = ("year", "race__country")

    search_fields = (
        "race__name",
        "race__city",
        "race__country",
    )

    autocomplete_fields = ("race",)

    readonly_fields = ("created_at", "updated_at")

    list_select_related = ("race",)

    ordering = ("-year", "-date")

    fieldsets = (
        ("Соревнование", {
            "fields": ("race", "year", "date"),
        }),
        ("Координаты проведения", {
            "fields": ("latitude", "longitude"),
        }),
        ("Служебная информация", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",),
        }),
    )


@admin.register(RaceParticipation)
class RaceParticipationAdmin(admin.ModelAdmin):
    list_display = (
        "athlete",
        "race",
        "date",
        "status",
        "display_distance",
        "display_finish_time",
        "display_average_pace",
        "target_achieved",
    )

    list_filter = (
        "status",
        "date",
        "race__country",
        "athlete",
    )

    search_fields = (
        "athlete__username",
        "athlete__first_name",
        "athlete__last_name",
        "race__name",
        "race__city",
        "bib_number",
    )

    autocomplete_fields = (
        "athlete",
        "race",
        "edition",
    )

    list_select_related = (
        "athlete",
        "race",
        "edition",
    )

    readonly_fields = (
        "display_average_pace",
        "display_target_pace",
        "display_time_difference",
        "target_achieved",
        "created_at",
        "updated_at",
    )

    date_hierarchy = "date"

    ordering = ("-date", "-created_at")

    list_per_page = 50

    fieldsets = (
        ("Спортсмен и соревнование", {
            "fields": ("athlete", "race", "edition"),
        }),
        ("Участие", {
            "fields": (
                "status",
                "date",
                "distance_meters",
                "bib_number",
            ),
        }),
        ("Цель и результат", {
            "fields": (
                "target_time_seconds",
                "finish_time_seconds",
                "display_target_pace",
                "display_average_pace",
                "display_time_difference",
                "target_achieved",
            ),
        }),
        ("Дополнительная информация", {
            "fields": ("result_url", "comment"),
        }),
        ("Служебная информация", {
            "fields": ("created_at", "updated_at"),
            "classes": ("collapse",),
        }),
    )

    @staticmethod
    def format_duration(seconds):
        if seconds is None:
            return "—"

        hours, remainder = divmod(abs(seconds), 3600)
        minutes, seconds = divmod(remainder, 60)

        return f"{hours:02d}:{minutes:02d}:{seconds:02d}"

    @staticmethod
    def format_pace(seconds):
        if seconds is None:
            return "—"

        minutes, seconds = divmod(seconds, 60)

        return f"{minutes}:{seconds:02d} мин/км"

    @admin.display(
        description="Дистанция",
        ordering="distance_meters",
    )
    def display_distance(self, obj):
        if obj.distance_km is None:
            return "—"

        return f"{obj.distance_km:.3f}".rstrip("0").rstrip(".") + " км"

    @admin.display(
        description="Время финиша",
        ordering="finish_time_seconds",
    )
    def display_finish_time(self, obj):
        return self.format_duration(obj.finish_time_seconds)

    @admin.display(description="Средний темп")
    def display_average_pace(self, obj):
        return self.format_pace(obj.average_pace_seconds)

    @admin.display(description="Целевой темп")
    def display_target_pace(self, obj):
        return self.format_pace(obj.target_pace_seconds)

    @admin.display(description="Отклонение от цели")
    def display_time_difference(self, obj):
        difference = obj.time_difference_seconds

        if difference is None:
            return "—"

        sign = "-" if difference < 0 else "+" if difference > 0 else ""

        return f"{sign}{self.format_duration(difference)}"

    @admin.display(boolean=True, description="Цель достигнута")
    def target_achieved(self, obj):
        return obj.target_achieved
