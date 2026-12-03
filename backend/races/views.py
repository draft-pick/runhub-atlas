from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.deletion import ProtectedError
from django.db.models.functions import ExtractYear
from django.shortcuts import get_object_or_404
from django.utils import timezone

from rest_framework import status, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import (
    AllowAny,
    BasePermission,
    IsAuthenticated,
)
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AthleteProfile

from .models import Race, RaceEdition, RaceParticipation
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
)

from races.services.geocoding import (
    GeocodingError,
    geocode_city,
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

        queryset = map_participations(queryset)

        serializer = RaceMapMarkerSerializer(
            queryset,
            many=True,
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

        queryset = queryset.order_by(
            "-date",
            "-created_at",
            "-id",
        )

        serializer = PublicRaceParticipationSerializer(
            queryset,
            many=True,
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

        queryset = map_participations(queryset)

        serializer = RaceMapMarkerSerializer(
            queryset,
            many=True,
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
