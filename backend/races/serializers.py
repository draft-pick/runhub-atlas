from copy import copy

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .models import (
    Race,
    RaceEdition,
    RaceParticipation,
    RaceParticipationPhoto,
)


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
# PHOTO URL HELPERS
# ============================================================

def build_photo_url(photo, variant):
    """
    Формирует URL защищённого API.

    Прямые пути файлового хранилища
    не передаются клиенту.
    """

    return (
        f"/api/races/photos/"
        f"{photo.pk}/"
        f"{variant}/"
    )


def get_participation_photos(participation):
    """
    Использует prefetched фотографии, если они
    уже были загружены вместе с участием.
    """

    return list(
        participation.photos.all()
    )


def get_participation_cover(participation):
    """
    Возвращает обложку участия.

    Если обложка не назначена, используется
    первая фотография галереи.
    """

    photos = get_participation_photos(
        participation,
    )

    if not photos:
        return None

    return next(
        (
            photo
            for photo in photos
            if photo.is_cover
        ),
        photos[0],
    )


# ============================================================
# RACE PARTICIPATION PHOTO
# ============================================================

class RaceParticipationPhotoSerializer(
    serializers.ModelSerializer
):

    image_url = serializers.SerializerMethodField()

    thumbnail_url = serializers.SerializerMethodField()

    marker_url = serializers.SerializerMethodField()

    class Meta:
        model = RaceParticipationPhoto

        fields = (
            "id",
            "participation",

            "image_url",
            "thumbnail_url",
            "marker_url",

            "width",
            "height",
            "size_bytes",

            "position",
            "is_cover",

            "created_at",
        )

        read_only_fields = fields

    def get_image_url(self, obj):
        return build_photo_url(
            obj,
            "image",
        )

    def get_thumbnail_url(self, obj):
        return build_photo_url(
            obj,
            "thumbnail",
        )

    def get_marker_url(self, obj):
        return build_photo_url(
            obj,
            "marker",
        )


# ============================================================
# RACE PHOTO COVER
# ============================================================

class RacePhotoCoverSerializer(
    serializers.ModelSerializer
):

    thumbnail_url = serializers.SerializerMethodField()

    marker_url = serializers.SerializerMethodField()

    class Meta:
        model = RaceParticipationPhoto

        fields = (
            "id",
            "thumbnail_url",
            "marker_url",
        )

        read_only_fields = fields

    def get_thumbnail_url(self, obj):
        return build_photo_url(
            obj,
            "thumbnail",
        )

    def get_marker_url(self, obj):
        return build_photo_url(
            obj,
            "marker",
        )


# ============================================================
# PHOTO UPLOAD
# ============================================================

class RacePhotoUploadSerializer(serializers.Serializer):

    image = serializers.FileField(
        allow_empty_file=False,
        write_only=True,
    )

    def validate_image(self, value):
        if value.size > settings.RACE_PHOTO_MAX_UPLOAD_SIZE:
            raise serializers.ValidationError(
                "Размер фотографии превышает допустимый лимит.",
                code="photo_too_large",
            )

        return value


# ============================================================
# PHOTO REORDER
# ============================================================

class RacePhotoReorderSerializer(serializers.Serializer):

    photo_ids = serializers.ListField(
        child=serializers.IntegerField(
            min_value=1,
        ),
        allow_empty=True,
        max_length=RaceParticipationPhoto.MAX_PHOTOS,
    )

    def validate_photo_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError(
                "Идентификаторы фотографий не должны повторяться.",
                code="duplicate_photo_ids",
            )

        return value


# ============================================================
# PHOTO COVER REQUEST
# ============================================================

class RacePhotoCoverRequestSerializer(
    serializers.Serializer
):

    photo_id = serializers.IntegerField(
        min_value=1,
    )


# ============================================================
# MAP MARKER TYPE REQUEST
# ============================================================

class RaceMapMarkerTypeSerializer(
    serializers.Serializer
):

    map_marker_type = serializers.ChoiceField(
        choices=RaceParticipation.MapMarkerType.choices,
    )


# ============================================================
# RACE PARTICIPATION BASE
# ============================================================

class RaceParticipationBaseSerializer(
    ValidatedModelSerializer
):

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
# RACE GALLERY SERIALIZER MIXIN
# ============================================================

class RaceGallerySerializerMixin:

    def get_photos(self, obj):
        photos = get_participation_photos(obj)

        return RaceParticipationPhotoSerializer(
            photos,
            many=True,
            context=self.context,
        ).data

    def get_photos_count(self, obj):
        return len(
            get_participation_photos(obj)
        )

    def get_cover_photo(self, obj):
        cover = get_participation_cover(obj)

        if cover is None:
            return None

        return RacePhotoCoverSerializer(
            cover,
            context=self.context,
        ).data

    def get_effective_map_marker_type(self, obj):
        if (
            obj.map_marker_type
            != RaceParticipation.MapMarkerType.PHOTO
        ):
            return RaceParticipation.MapMarkerType.MARKER

        cover = get_participation_cover(obj)

        if cover is None:
            return RaceParticipation.MapMarkerType.MARKER

        return RaceParticipation.MapMarkerType.PHOTO


# ============================================================
# PRIVATE RACE PARTICIPATION
# ============================================================

class RaceParticipationSerializer(
    RaceGallerySerializerMixin,
    RaceParticipationBaseSerializer,
):

    photos = serializers.SerializerMethodField()

    photos_count = serializers.SerializerMethodField()

    cover_photo = serializers.SerializerMethodField()

    effective_map_marker_type = (
        serializers.SerializerMethodField()
    )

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

            "photos",
            "photos_count",
            "cover_photo",

            "map_marker_type",
            "effective_map_marker_type",

            "is_finished",

            "created_at",
            "updated_at",
        )

        read_only_fields = (
            "id",
            "athlete",

            "photos",
            "photos_count",
            "cover_photo",

            "map_marker_type",
            "effective_map_marker_type",

            "created_at",
            "updated_at",
        )


# ============================================================
# PUBLIC RACE PARTICIPATION
# ============================================================

class PublicRaceParticipationSerializer(
    RaceGallerySerializerMixin,
    RaceParticipationBaseSerializer,
):

    photos = serializers.SerializerMethodField()

    photos_count = serializers.SerializerMethodField()

    cover_photo = serializers.SerializerMethodField()

    effective_map_marker_type = (
        serializers.SerializerMethodField()
    )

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

            "photos",
            "photos_count",
            "cover_photo",

            "map_marker_type",
            "effective_map_marker_type",

            "is_finished",
        )

        read_only_fields = fields


# ============================================================
# MAP MARKER
# ============================================================

class RaceMapMarkerSerializer(
    RaceGallerySerializerMixin,
    RaceParticipationBaseSerializer,
):

    photos_count = serializers.SerializerMethodField()

    cover_photo = serializers.SerializerMethodField()

    effective_map_marker_type = (
        serializers.SerializerMethodField()
    )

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

            "photos_count",
            "cover_photo",

            "map_marker_type",
            "effective_map_marker_type",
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

class RaceYearStatisticsSerializer(
    serializers.Serializer
):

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
