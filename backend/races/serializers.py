
from copy import copy

from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import Race, RaceEdition, RaceParticipation


# ============================================================
# BASE MODEL SERIALIZER
# ============================================================

class ValidatedModelSerializer(serializers.ModelSerializer):

    def validate(self, attrs):
        attrs = super().validate(attrs)

        if self.instance is None:
            instance = self.Meta.model(**attrs)

            if isinstance(instance, RaceParticipation):
                instance.athlete = self.context["request"].user
        else:
            instance = copy(self.instance)
            instance._state = copy(self.instance._state)

            for field, value in attrs.items():
                setattr(instance, field, value)

        try:
            instance.full_clean()

        except DjangoValidationError as exc:
            errors = exc.message_dict

            if "__all__" in errors:
                errors["non_field_errors"] = errors.pop("__all__")

            raise serializers.ValidationError(errors)

        return attrs


# ============================================================
# ATHLETE SHORT
# ============================================================

class AthleteShortSerializer(serializers.Serializer):

    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)


# ============================================================
# RACE SHORT
# ============================================================

class RaceShortSerializer(serializers.ModelSerializer):

    class Meta:
        model = Race

        fields = (
            "id",
            "name",
            "country",
            "city",
            "latitude",
            "longitude",
        )

        read_only_fields = fields


# ============================================================
# RACE
# ============================================================


class RaceSerializer(ValidatedModelSerializer):

    can_edit = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = Race

        fields = (
            "id",
            "name",
            "country",
            "city",
            "latitude",
            "longitude",
            "website",
            "description",
            "created_by",
            "can_edit",
            "can_delete",
            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "id",
            "created_by",
            "can_edit",
            "can_delete",
            "created_at",
            "updated_at",
        )

    def get_can_edit(self, obj):
        request = self.context.get("request")

        if request is None:
            return False

        user = request.user

        if not user.is_authenticated:
            return False

        return (
            user.is_staff
            or obj.created_by_id == user.pk
        )

    def get_can_delete(self, obj):
        request = self.context.get("request")

        if request is None:
            return False

        user = request.user

        return (
            user.is_authenticated
            and user.is_staff
        )


# ============================================================
# RACE EDITION SHORT
# ============================================================

class RaceEditionShortSerializer(serializers.ModelSerializer):

    class Meta:
        model = RaceEdition

        fields = (
            "id",
            "year",
            "date",
        )

        read_only_fields = fields


# ============================================================
# RACE EDITION
# ============================================================

class RaceEditionSerializer(ValidatedModelSerializer):

    race_details = RaceShortSerializer(
        source="race",
        read_only=True,
    )

    effective_latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )

    effective_longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )

    class Meta:
        model = RaceEdition

        fields = (
            "id",
            "race",
            "race_details",
            "year",
            "date",
            "latitude",
            "longitude",
            "effective_latitude",
            "effective_longitude",
            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "id",
            "created_at",
            "updated_at",
        )

# ============================================================
# RACE PARTICIPATION BASE
# ============================================================


class RaceParticipationBaseSerializer(ValidatedModelSerializer):

    athlete_details = AthleteShortSerializer(
        source="athlete",
        read_only=True,
    )

    race_details = RaceShortSerializer(
        source="race",
        read_only=True,
    )

    edition_details = RaceEditionShortSerializer(
        source="edition",
        read_only=True,
        allow_null=True,
    )

    status_label = serializers.CharField(
        source="get_status_display",
        read_only=True,
    )

    status_color = serializers.CharField(
        read_only=True,
    )

    distance_km = serializers.DecimalField(
        max_digits=10,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )

    average_pace_seconds = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    target_pace_seconds = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    time_difference_seconds = serializers.IntegerField(
        read_only=True,
        allow_null=True,
    )

    target_achieved = serializers.BooleanField(
        read_only=True,
        allow_null=True,
    )

    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )

    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        read_only=True,
        allow_null=True,
    )

    is_finished = serializers.BooleanField(
        read_only=True,
    )


# ============================================================
# PRIVATE RACE PARTICIPATION
# ============================================================

class RaceParticipationSerializer(
    RaceParticipationBaseSerializer
):

    class Meta:
        model = RaceParticipation

        fields = (
            "id",

            "athlete",
            "athlete_details",

            "race",
            "race_details",

            "edition",
            "edition_details",

            "status",
            "status_label",
            "status_color",

            "date",
            "distance_meters",
            "distance_km",

            "target_time_seconds",
            "finish_time_seconds",

            "target_pace_seconds",
            "average_pace_seconds",
            "time_difference_seconds",
            "target_achieved",

            "bib_number",
            "result_url",
            "comment",

            "latitude",
            "longitude",

            "is_finished",

            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "id",
            "athlete",
            "created_at",
            "updated_at",
        )


# ============================================================
# PUBLIC RACE PARTICIPATION
# ============================================================

class PublicRaceParticipationSerializer(
    RaceParticipationBaseSerializer
):

    class Meta:
        model = RaceParticipation

        fields = (
            "id",

            "athlete_details",

            "race_details",
            "edition_details",

            "status",
            "status_label",
            "status_color",

            "date",
            "distance_meters",
            "distance_km",

            "finish_time_seconds",
            "average_pace_seconds",

            "latitude",
            "longitude",

            "is_finished",
        )

        read_only_fields = fields


# ============================================================
# MAP MARKER
# ============================================================

class RaceMapMarkerSerializer(
    RaceParticipationBaseSerializer
):

    class Meta:
        model = RaceParticipation

        fields = (
            "id",

            "athlete_details",

            "race_details",
            "edition_details",

            "status",
            "status_label",
            "status_color",

            "date",
            "distance_km",

            "latitude",
            "longitude",
        )

        read_only_fields = fields


# ============================================================
# UPCOMING RACE
# ============================================================

class UpcomingRaceSerializer(
    RaceParticipationBaseSerializer
):

    class Meta:
        model = RaceParticipation

        fields = (
            "id",

            "athlete_details",

            "race_details",
            "edition_details",

            "status",
            "status_label",
            "status_color",

            "date",
            "distance_km",

            "latitude",
            "longitude",
        )

        read_only_fields = fields


# ============================================================
# YEARLY STATISTICS
# ============================================================

class RaceYearStatisticsSerializer(serializers.Serializer):

    year = serializers.IntegerField()

    finished_count = serializers.IntegerField()

    total_distance_km = serializers.DecimalField(
        max_digits=15,
        decimal_places=6,
    )


# ============================================================
# ATHLETE STATISTICS
# ============================================================

class RaceStatisticsSerializer(serializers.Serializer):

    finished_count = serializers.IntegerField()

    planned_count = serializers.IntegerField()

    upcoming_count = serializers.IntegerField()

    wishlist_count = serializers.IntegerField()

    dns_count = serializers.IntegerField()

    dnf_count = serializers.IntegerField()

    countries_count = serializers.IntegerField()

    cities_count = serializers.IntegerField()

    marathons_count = serializers.IntegerField()

    total_distance_km = serializers.DecimalField(
        max_digits=15,
        decimal_places=6,
    )

    by_year = RaceYearStatisticsSerializer(
        many=True,
    )


# ============================================================
# RACE STATUS
# ============================================================

class RaceStatusSerializer(serializers.Serializer):

    value = serializers.CharField()

    label = serializers.CharField()

    color = serializers.CharField()


# ============================================================
# GEOCODING REQUEST
# ============================================================

class GeocodingRequestSerializer(serializers.Serializer):
    country = serializers.CharField(
        max_length=100,
        trim_whitespace=True,
        allow_blank=False,
    )

    city = serializers.CharField(
        max_length=150,
        trim_whitespace=True,
        allow_blank=False,
    )
