
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import (
    RaceViewSet,
    RaceEditionViewSet,
    RaceParticipationViewSet,
    RaceMapView,
    UpcomingRaceView,
    RaceStatisticsView,
    RaceStatusView,
    PublicRaceParticipationView,
    PublicRaceMapView,
    PublicRaceStatisticsView,
    RaceMapFiltersView,
    GeocodingView,
)


app_name = "races"


# ============================================================
# ROUTER
# ============================================================

router = DefaultRouter()

router.register(
    r"editions",
    RaceEditionViewSet,
    basename="race-edition",
)

router.register(
    r"participations",
    RaceParticipationViewSet,
    basename="race-participation",
)

router.register(
    r"",
    RaceViewSet,
    basename="race",
)


# ============================================================
# URLS
# ============================================================

urlpatterns = [
    # Global map
    path(
        "map/",
        RaceMapView.as_view(),
        name="map",
    ),

    # Map filters
    path(
        "map/filters/",
        RaceMapFiltersView.as_view(),
        name="race-map-filters",
    ),

    # Upcoming races
    path(
        "upcoming/",
        UpcomingRaceView.as_view(),
        name="upcoming",
    ),

    # Private statistics
    path(
        "statistics/",
        RaceStatisticsView.as_view(),
        name="statistics",
    ),

    # Race statuses
    path(
        "statuses/",
        RaceStatusView.as_view(),
        name="statuses",
    ),

    # Geocoding endpoint
    path(
        "geocoding/",
        GeocodingView.as_view(),
        name="race-geocoding",
    ),

    # Public athlete participations
    path(
        "public/<str:username>/",
        PublicRaceParticipationView.as_view(),
        name="public-participations",
    ),

    # Public athlete map
    path(
        "public/<str:username>/map/",
        PublicRaceMapView.as_view(),
        name="public-map",
    ),

    # Public athlete statistics
    path(
        "public/<str:username>/statistics/",
        PublicRaceStatisticsView.as_view(),
        name="public-statistics",
    ),

    # CRUD endpoints — always last
    path("", include(router.urls)),
]
