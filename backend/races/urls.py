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
    RacePhotoListView,
    RacePhotoDetailView,
    RacePhotoCoverView,
    RacePhotoReorderView,
    RaceMapMarkerTypeView,
    RacePhotoFileView,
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

    # ========================================================
    # PHOTO GALLERY
    # ========================================================

    # List and upload photos
    path(
        "participations/<int:participation_id>/photos/",
        RacePhotoListView.as_view(),
        name="participation-photos",
    ),

    # Set cover photo
    path(
        "participations/<int:participation_id>/photos/cover/",
        RacePhotoCoverView.as_view(),
        name="participation-photo-cover",
    ),

    # Reorder photos
    path(
        "participations/<int:participation_id>/photos/reorder/",
        RacePhotoReorderView.as_view(),
        name="participation-photo-reorder",
    ),

    # Delete photo
    path(
        "participations/<int:participation_id>/photos/<int:photo_id>/",
        RacePhotoDetailView.as_view(),
        name="participation-photo-detail",
    ),

    # Map marker type
    path(
        "participations/<int:participation_id>/map-marker-type/",
        RaceMapMarkerTypeView.as_view(),
        name="participation-map-marker-type",
    ),

    # Protected photo delivery
    path(
        "photos/<int:photo_id>/<str:variant>/",
        RacePhotoFileView.as_view(),
        name="photo-file",
    ),

    # ========================================================
    # PUBLIC ATHLETE
    # ========================================================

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
