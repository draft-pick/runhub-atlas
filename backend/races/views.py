from decimal import Decimal

from django.db import transaction
from django.db.models import Count, Q, Sum
from django.db.models.deletion import ProtectedError
from django.db.models.functions import ExtractYear
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.cache import add_never_cache_headers

from rest_framework import status, viewsets
from rest_framework.exceptions import (
    NotFound,
    ValidationError,
)
from rest_framework.parsers import (
    FormParser,
    MultiPartParser,
)
from rest_framework.permissions import (
    AllowAny,
    BasePermission,
    IsAuthenticated,
)
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AthleteProfile

from .models import (
    Race,
    RaceEdition,
    RaceParticipation,
    RaceParticipationPhoto,
)

from .serializers import (
    RaceSerializer,
    RaceEditionSerializer,
    RaceParticipationSerializer,
    PublicRaceParticipationSerializer,
    RaceMapMarkerSerializer,
    UpcomingRaceSerializer,
    RaceStatisticsSerializer,
    RaceStatusSerializer,
    GeocodingRequestSerializer,
    RaceParticipationPhotoSerializer,
    RacePhotoUploadSerializer,
    RacePhotoReorderSerializer,
    RacePhotoCoverRequestSerializer,
    RaceMapMarkerTypeSerializer,
)

from races.services.geocoding import (
    GeocodingError,
    geocode_city,
)

from races.services.photo_processor import (
    PhotoProcessingError,
    PhotoTooLargeError,
    PhotoInvalidFormatError,
    PhotoInvalidImageError,
)

from races.services.photo_gallery import (
    PhotoGalleryError,
    PhotoLimitError,
    PhotoNotFoundError,
    PhotoOrderError,
    PhotoPermissionError,
    add_photo,
    set_cover,
    reorder_photos,
    delete_photo,
)


# ============================================================
# CONSTANTS
# ============================================================

PAST_STATUSES = (
    RaceParticipation.Status.FINISHED,
    RaceParticipation.Status.DNS,
    RaceParticipation.Status.DNF,
)

FUTURE_STATUSES = (
    RaceParticipation.Status.PLANNED,
    RaceParticipation.Status.WISHLIST,
)

MARATHON_DISTANCE = Decimal("42195")

PHOTO_VARIANTS = {
    "image": "image",
    "thumbnail": "thumbnail",
    "marker": "marker_image",
}


# ============================================================
# PERMISSIONS
# ============================================================

class CatalogPermission(BasePermission):
    """
    Авторизованные спортсмены могут просматривать
    и пополнять каталог.

    Редактирование и удаление — только администратор.
    """

    def has_permission(self, request, view):
        if not request.user.is_authenticated:
            return False

        if request.method in (
            "GET",
            "HEAD",
            "OPTIONS",
            "POST",
        ):
            return True

        return request.user.is_staff


class RacePermission(BasePermission):
    """
    Авторизованные пользователи могут просматривать
    и создавать соревнования.

    Редактирование — автор или администратор.
    Удаление — только администратор.
    """

    def has_permission(self, request, view):
        user = request.user

        if not user.is_authenticated:
            return False

        if request.method in (
            "GET",
            "HEAD",
            "OPTIONS",
            "POST",
            "PUT",
            "PATCH",
        ):
            return True

        if request.method == "DELETE":
            return user.is_staff

        return False

    def has_object_permission(self, request, view, obj):
        user = request.user

        if not user.is_authenticated:
            return False

        if request.method in (
            "GET",
            "HEAD",
            "OPTIONS",
        ):
            return True

        if request.method in ("PUT", "PATCH"):
            return (
                user.is_staff
                or obj.created_by_id == user.pk
            )

        if request.method == "DELETE":
            return user.is_staff

        return False


# ============================================================
# QUERYSETS
# ============================================================

def participation_queryset():
    return RaceParticipation.objects.select_related(
        "athlete",
        "athlete__athlete_profile",
        "race",
        "edition",
    )


def public_visibility_filter():
    return (
        Q(
            athlete__is_active=True,
            athlete__athlete_profile__is_public=True,
        )
        & (
            Q(
                status__in=PAST_STATUSES,
                athlete__athlete_profile__show_past_races=True,
            )
            | Q(
                status__in=FUTURE_STATUSES,
                athlete__athlete_profile__show_future_races=True,
            )
        )
    )


def visible_participations(user):
    queryset = participation_queryset()

    visibility = public_visibility_filter()

    if user.is_authenticated:
        visibility |= Q(athlete=user)

    return queryset.filter(visibility)


def get_public_profile(username):
    return get_object_or_404(
        AthleteProfile.objects.select_related("user"),
        user__username=username,
        user__is_active=True,
        is_public=True,
    )


def public_participations(profile):
    return participation_queryset().filter(
        athlete=profile.user,
    ).filter(
        public_visibility_filter(),
    )


def apply_participation_filters(queryset, params):
    athlete = params.get("athlete")
    year = params.get("year")
    race_status = params.get("status")
    country = params.get("country")
    city = params.get("city")

    if athlete:
        athletes = list(dict.fromkeys(
            value.strip()
            for value in athlete.split(",")
            if value.strip()
        ))

        if not athletes:
            raise ValidationError({
                "athlete": "Укажите корректных спортсменов.",
            })

        queryset = queryset.filter(
            athlete__username__in=athletes,
        )

    if year:
        try:
            year = int(year)

            if not 1 <= year <= 9999:
                raise ValueError

        except (ValueError, TypeError):
            raise ValidationError({
                "year": "Укажите корректный год.",
            })

        queryset = queryset.filter(
            Q(date__year=year)
            | Q(date__isnull=True, edition__year=year)
        )

    if race_status:
        statuses = [
            value.strip()
            for value in race_status.split(",")
            if value.strip()
        ]

        allowed_statuses = {
            value
            for value, label
            in RaceParticipation.Status.choices
        }

        if not statuses or not set(statuses).issubset(
            allowed_statuses
        ):
            raise ValidationError({
                "status": "Указан некорректный статус.",
            })

        queryset = queryset.filter(
            status__in=statuses,
        )

    if country:
        queryset = queryset.filter(
            race__country__iexact=country,
        )

    if city:
        queryset = queryset.filter(
            race__city__iexact=city,
        )

    return queryset


def map_participations(queryset):
    return queryset.filter(
        Q(
            edition__latitude__isnull=False,
            edition__longitude__isnull=False,
        )
        | Q(
            race__latitude__isnull=False,
            race__longitude__isnull=False,
        )
    )


# ============================================================
# PHOTO GALLERY HELPERS
# ============================================================

def get_owned_photo_participation(
    user,
    participation_id,
):
    return get_object_or_404(
        participation_queryset(),
        pk=participation_id,
        athlete=user,
    )


def get_visible_photo_participation(
    user,
    participation_id,
):
    return get_object_or_404(
        visible_participations(user),
        pk=participation_id,
    )


def serialize_gallery(
    participation_id,
    user,
    request,
):
    participation = get_object_or_404(
        participation_queryset().prefetch_related(
            "photos",
        ),
        pk=participation_id,
        athlete=user,
    )

    serializer = RaceParticipationSerializer(
        participation,
        context={"request": request},
    )

    return {
        "photos": serializer.data["photos"],
        "photos_count": serializer.data["photos_count"],
        "cover_photo": serializer.data["cover_photo"],
        "map_marker_type": serializer.data[
            "map_marker_type"
        ],
        "effective_map_marker_type": serializer.data[
            "effective_map_marker_type"
        ],
    }


def photo_error_response(error):
    """
    Преобразует ошибки сервисного слоя
    в стабильные ответы API.
    """

    if isinstance(
        error,
        (PhotoNotFoundError, PhotoPermissionError),
    ):
        return Response(
            {
                "code": "photo_not_found",
                "detail": str(error),
            },
            status=status.HTTP_404_NOT_FOUND,
        )

    if isinstance(error, PhotoTooLargeError):
        return Response(
            {
                "code": "photo_too_large",
                "detail": str(error),
            },
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )

    if isinstance(error, PhotoLimitError):
        code = "photo_limit_reached"

    elif isinstance(error, PhotoInvalidFormatError):
        code = "photo_invalid_format"

    elif isinstance(error, PhotoInvalidImageError):
        code = "photo_invalid_image"

    elif isinstance(error, PhotoOrderError):
        code = "photo_invalid_order"

    else:
        code = "photo_gallery_error"

    return Response(
        {
            "code": code,
            "detail": str(error),
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


# ============================================================
# STATISTICS
# ============================================================

def calculate_statistics(queryset):
    today = timezone.localdate()

    finished = queryset.filter(
        status=RaceParticipation.Status.FINISHED,
    )

    totals = queryset.aggregate(
        finished_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.FINISHED,
            ),
        ),
        planned_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.PLANNED,
            ),
        ),
        upcoming_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.PLANNED,
                date__gte=today,
            ),
        ),
        wishlist_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.WISHLIST,
            ),
        ),
        dns_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.DNS,
            ),
        ),
        dnf_count=Count(
            "id",
            filter=Q(
                status=RaceParticipation.Status.DNF,
            ),
        ),
    )

    total_distance = finished.aggregate(
        total=Sum("distance_meters"),
    )["total"] or Decimal("0")

    countries_count = (
        finished
        .order_by()
        .values("race__country")
        .distinct()
        .count()
    )

    cities_count = (
        finished
        .order_by()
        .values(
            "race__country",
            "race__city",
        )
        .distinct()
        .count()
    )

    marathons_count = finished.filter(
        distance_meters=MARATHON_DISTANCE,
    ).count()

    yearly_queryset = (
        finished
        .filter(date__isnull=False)
        .annotate(year=ExtractYear("date"))
        .values("year")
        .annotate(
            finished_count=Count("id"),
            total_distance=Sum("distance_meters"),
        )
        .order_by("-year")
    )

    by_year = [
        {
            "year": item["year"],
            "finished_count": item["finished_count"],
            "total_distance_km": (
                item["total_distance"] or Decimal("0")
            ) / Decimal("1000"),
        }
        for item in yearly_queryset
    ]

    return {
        **totals,
        "countries_count": countries_count,
        "cities_count": cities_count,
        "marathons_count": marathons_count,
        "total_distance_km": (
            total_distance / Decimal("1000")
        ),
        "by_year": by_year,
    }


# ============================================================
# CATALOG BASE
# ============================================================

class CatalogViewSet(viewsets.ModelViewSet):
    permission_classes = [CatalogPermission]

    def perform_destroy(self, instance):
        try:
            instance.delete()

        except ProtectedError:
            raise ValidationError({
                "detail": (
                    "Нельзя удалить запись, "
                    "поскольку существуют связанные участия."
                ),
            })


# ============================================================
# RACES
# ============================================================

class RaceViewSet(CatalogViewSet):
    serializer_class = RaceSerializer
    permission_classes = [RacePermission]

    def get_queryset(self):
        queryset = Race.objects.all()

        search = self.request.query_params.get("search")
        country = self.request.query_params.get("country")
        city = self.request.query_params.get("city")

        if search:
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(country__icontains=search)
                | Q(city__icontains=search)
            )

        if country:
            queryset = queryset.filter(
                country__iexact=country,
            )

        if city:
            queryset = queryset.filter(
                city__iexact=city,
            )

        return queryset.order_by("name", "id")

    def perform_create(self, serializer):
        serializer.save(
            created_by=self.request.user,
        )


# ============================================================
# RACE EDITIONS
# ============================================================

class RaceEditionViewSet(CatalogViewSet):
    serializer_class = RaceEditionSerializer

    def get_queryset(self):
        queryset = RaceEdition.objects.select_related(
            "race",
        )

        race = self.request.query_params.get("race")
        year = self.request.query_params.get("year")

        if race:
            try:
                race = int(race)

                if race < 1:
                    raise ValueError

            except (ValueError, TypeError):
                raise ValidationError({
                    "race": "Некорректный ID соревнования.",
                })

            queryset = queryset.filter(race_id=race)

        if year:
            try:
                year = int(year)

                if not 1 <= year <= 9999:
                    raise ValueError

            except (ValueError, TypeError):
                raise ValidationError({
                    "year": "Укажите корректный год.",
                })

            queryset = queryset.filter(year=year)

        return queryset.order_by(
            "-year",
            "-date",
            "id",
        )


# ============================================================
# PRIVATE PARTICIPATIONS
# ============================================================

class RaceParticipationViewSet(viewsets.ModelViewSet):
    serializer_class = RaceParticipationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        queryset = participation_queryset().filter(
            athlete=self.request.user,
        ).prefetch_related(
            "photos",
        )

        queryset = apply_participation_filters(
            queryset,
            self.request.query_params,
        )

        return queryset.order_by(
            "-date",
            "-created_at",
            "-id",
        )

    def perform_create(self, serializer):
        serializer.save(
            athlete=self.request.user,
        )


# ============================================================
# PHOTO GALLERY
# ============================================================

class RacePhotoListView(APIView):
    """
    GET — просмотр доступной галереи.
    POST — загрузка фотографии в собственную галерею.
    """

    parser_classes = [
        MultiPartParser,
        FormParser,
    ]

    def get_permissions(self):
        if self.request.method in (
            "GET",
            "HEAD",
            "OPTIONS",
        ):
            return [AllowAny()]

        return [IsAuthenticated()]

    def get(self, request, participation_id):
        participation = get_visible_photo_participation(
            request.user,
            participation_id,
        )

        photos = participation.photos.all()

        serializer = RaceParticipationPhotoSerializer(
            photos,
            many=True,
            context={"request": request},
        )

        response = Response(serializer.data)

        add_never_cache_headers(response)

        return response

    def post(self, request, participation_id):
        get_owned_photo_participation(
            request.user,
            participation_id,
        )

        serializer = RacePhotoUploadSerializer(
            data=request.data,
        )

        serializer.is_valid(raise_exception=True)

        try:
            add_photo(
                participation_id=participation_id,
                athlete=request.user,
                uploaded_file=(
                    serializer.validated_data["image"]
                ),
            )

        except (
            PhotoGalleryError,
            PhotoProcessingError,
        ) as error:
            return photo_error_response(error)

        return Response(
            serialize_gallery(
                participation_id,
                request.user,
                request,
            ),
            status=status.HTTP_201_CREATED,
        )


# ============================================================
# DELETE PHOTO
# ============================================================

class RacePhotoDetailView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(
        self,
        request,
        participation_id,
        photo_id,
    ):
        try:
            delete_photo(
                participation_id=participation_id,
                photo_id=photo_id,
                athlete=request.user,
            )

        except PhotoGalleryError as error:
            return photo_error_response(error)

        return Response(
            serialize_gallery(
                participation_id,
                request.user,
                request,
            ),
            status=status.HTTP_200_OK,
        )


# ============================================================
# PHOTO COVER
# ============================================================

class RacePhotoCoverView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, participation_id):
        serializer = RacePhotoCoverRequestSerializer(
            data=request.data,
        )

        serializer.is_valid(raise_exception=True)

        try:
            set_cover(
                participation_id=participation_id,
                photo_id=(
                    serializer.validated_data["photo_id"]
                ),
                athlete=request.user,
            )

        except PhotoGalleryError as error:
            return photo_error_response(error)

        return Response(
            serialize_gallery(
                participation_id,
                request.user,
                request,
            ),
        )


# ============================================================
# PHOTO REORDER
# ============================================================

class RacePhotoReorderView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, participation_id):
        serializer = RacePhotoReorderSerializer(
            data=request.data,
        )

        serializer.is_valid(raise_exception=True)

        try:
            reorder_photos(
                participation_id=participation_id,
                athlete=request.user,
                photo_ids=(
                    serializer.validated_data["photo_ids"]
                ),
            )

        except PhotoGalleryError as error:
            return photo_error_response(error)

        return Response(
            serialize_gallery(
                participation_id,
                request.user,
                request,
            ),
        )


# ============================================================
# MAP MARKER TYPE
# ============================================================

class RaceMapMarkerTypeView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, participation_id):
        serializer = RaceMapMarkerTypeSerializer(
            data=request.data,
        )

        serializer.is_valid(raise_exception=True)

        marker_type = serializer.validated_data[
            "map_marker_type"
        ]

        with transaction.atomic():

            # Сначала выполняем UPDATE для получения
            # блокировки записи в SQLite.
            updated = RaceParticipation.objects.filter(
                pk=participation_id,
                athlete=request.user,
            ).update(
                updated_at=timezone.now(),
            )

            if not updated:
                raise NotFound(
                    "Участие не найдено."
                )

            participation = get_owned_photo_participation(
                request.user,
                participation_id,
            )

            if (
                marker_type
                == RaceParticipation.MapMarkerType.PHOTO
                and not participation.photos.exists()
            ):
                raise ValidationError({
                    "code": "photo_required",
                    "detail": (
                        "Добавьте хотя бы одну фотографию."
                    ),
                })

            if participation.map_marker_type != marker_type:
                participation.map_marker_type = marker_type

                participation.save(
                    update_fields=[
                        "map_marker_type",
                        "updated_at",
                    ],
                )

        return Response(
            serialize_gallery(
                participation_id,
                request.user,
                request,
            ),
        )


# ============================================================
# PROTECTED PHOTO DELIVERY
# ============================================================

class RacePhotoFileView(APIView):
    """
    Выдаёт изображение только при наличии
    доступа к соответствующему участию.

    Прямой доступ к файловому хранилищу
    не предоставляется.
    """

    permission_classes = [AllowAny]

    def get(self, request, photo_id, variant):
        field_name = PHOTO_VARIANTS.get(variant)

        if field_name is None:
            raise Http404(
                "Изображение не найдено."
            )

        visible_ids = visible_participations(
            request.user,
        ).order_by().values("pk")

        photo = get_object_or_404(
            RaceParticipationPhoto.objects.filter(
                participation_id__in=visible_ids,
            ),
            pk=photo_id,
        )

        image_field = getattr(
            photo,
            field_name,
        )

        if not image_field.name:
            raise Http404(
                "Изображение не найдено."
            )

        try:
            image_file = image_field.storage.open(
                image_field.name,
                mode="rb",
            )

        except FileNotFoundError as exc:
            raise Http404(
                "Изображение не найдено."
            ) from exc

        response = FileResponse(
            image_file,
            content_type="image/webp",
            as_attachment=False,
            filename=f"{photo.pk}-{variant}.webp",
        )

        # Не разрешаем браузеру и прокси хранить
        # приватные изображения в HTTP-кеше.
        add_never_cache_headers(response)

        response["X-Content-Type-Options"] = "nosniff"

        return response


# ============================================================
# GLOBAL MAP
# ============================================================

class RaceMapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = visible_participations(
            request.user,
        )

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        queryset = map_participations(
            queryset,
        ).prefetch_related(
            "photos",
        )

        serializer = RaceMapMarkerSerializer(
            queryset,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)


class RaceMapFiltersView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = map_participations(
            visible_participations(request.user)
        )

        athletes = list(
            queryset
            .order_by(
                "athlete__first_name",
                "athlete__last_name",
                "athlete__username",
            )
            .values(
                "athlete_id",
                "athlete__username",
                "athlete__first_name",
                "athlete__last_name",
            )
            .distinct()
        )

        date_years = (
            queryset
            .filter(date__isnull=False)
            .order_by()
            .annotate(year=ExtractYear("date"))
            .values_list("year", flat=True)
            .distinct()
        )

        edition_years = (
            queryset
            .filter(
                date__isnull=True,
                edition__isnull=False,
            )
            .order_by()
            .values_list("edition__year", flat=True)
            .distinct()
        )

        years = sorted(
            set(date_years) | set(edition_years),
            reverse=True,
        )

        return Response({
            "athletes": [
                {
                    "id": athlete["athlete_id"],
                    "username": athlete["athlete__username"],
                    "first_name": athlete["athlete__first_name"],
                    "last_name": athlete["athlete__last_name"],
                }
                for athlete in athletes
            ],
            "years": years,
        })


# ============================================================
# UPCOMING RACES
# ============================================================

class UpcomingRaceView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()

        queryset = visible_participations(
            request.user,
        ).filter(
            status=RaceParticipation.Status.PLANNED,
            date__gte=today,
        )

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        queryset = queryset.order_by(
            "date",
            "id",
        )

        serializer = UpcomingRaceSerializer(
            queryset,
            many=True,
        )

        return Response(serializer.data)


# ============================================================
# PRIVATE STATISTICS
# ============================================================

class RaceStatisticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        queryset = participation_queryset().filter(
            athlete=request.user,
        )

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        statistics = calculate_statistics(queryset)

        serializer = RaceStatisticsSerializer(
            statistics,
        )

        return Response(serializer.data)


# ============================================================
# RACE STATUSES
# ============================================================

class RaceStatusView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        statuses = [
            {
                "value": value,
                "label": label,
                "color": RaceParticipation.STATUS_COLORS[
                    value
                ],
            }
            for value, label
            in RaceParticipation.Status.choices
        ]

        serializer = RaceStatusSerializer(
            statuses,
            many=True,
        )

        return Response(serializer.data)


# ============================================================
# PUBLIC PARTICIPATIONS
# ============================================================

class PublicRaceParticipationView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        profile = get_public_profile(username)

        queryset = public_participations(profile)

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        queryset = queryset.prefetch_related(
            "photos",
        ).order_by(
            "-date",
            "-created_at",
            "-id",
        )

        serializer = PublicRaceParticipationSerializer(
            queryset,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)


# ============================================================
# PUBLIC MAP
# ============================================================

class PublicRaceMapView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        profile = get_public_profile(username)

        queryset = public_participations(profile)

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        queryset = map_participations(
            queryset,
        ).prefetch_related(
            "photos",
        )

        serializer = RaceMapMarkerSerializer(
            queryset,
            many=True,
            context={"request": request},
        )

        return Response(serializer.data)


# ============================================================
# PUBLIC STATISTICS
# ============================================================

class PublicRaceStatisticsView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        profile = get_public_profile(username)

        if not profile.show_statistics:
            return Response(
                {
                    "detail": (
                        "Статистика спортсмена скрыта."
                    ),
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        queryset = public_participations(profile)

        queryset = apply_participation_filters(
            queryset,
            request.query_params,
        )

        statistics = calculate_statistics(queryset)

        serializer = RaceStatisticsSerializer(
            statistics,
        )

        return Response(serializer.data)


# ============================================================
# GEOCODING
# ============================================================

class GeocodingView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = GeocodingRequestSerializer(
            data=request.query_params,
        )

        serializer.is_valid(raise_exception=True)

        try:
            result = geocode_city(
                country=serializer.validated_data["country"],
                city=serializer.validated_data["city"],
            )

        except GeocodingError as error:
            return Response(
                {"detail": str(error)},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if result is None:
            return Response(
                {"detail": "Город не найден."},
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response(
            result,
            status=status.HTTP_200_OK,
        )
