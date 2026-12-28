from django.urls import path

from .views import (
    GarminSyncStateView,
    GarminSyncRequestView,
    GarminConnectView,
    GarminVerifyView,
    GarminDisconnectView,
    GarminSettingsView,
    PersonalRecordListView,
    PublicPersonalRecordListView,
    RecordDistanceListView,
    RunningStatisticsView,
    ActivityListView,
    ActivityTrackView,
    RecapView,
)


app_name = "records"


urlpatterns = [
    # Personal records
    path(
        "",
        PersonalRecordListView.as_view(),
        name="personal-records",
    ),
    path(
        "distances/",
        RecordDistanceListView.as_view(),
        name="record-distances",
    ),

    path("statistics/", RunningStatisticsView.as_view(), name="running-statistics"),

    path("activities/", ActivityListView.as_view(), name="activity-list"),
    path("activities/<str:activity_id>/track/", ActivityTrackView.as_view(), name="activity-track"),

    path("recap/", RecapView.as_view(), name="recap"),

    # Garmin integration
    path(
        "garmin/status/",
        GarminSyncStateView.as_view(),
        name="garmin-sync-status",
    ),
    path(
        "garmin/sync/",
        GarminSyncRequestView.as_view(),
        name="garmin-sync-request",
    ),
    path(
        "garmin/connect/",
        GarminConnectView.as_view(),
        name="garmin-connect",
    ),
    path(
        "garmin/verify/",
        GarminVerifyView.as_view(),
        name="garmin-verify",
    ),
    path(
        "garmin/disconnect/",
        GarminDisconnectView.as_view(),
        name="garmin-disconnect",
    ),
    path(
        "garmin/settings/",
        GarminSettingsView.as_view(),
        name="garmin-settings",
    ),

    # Public records
    path(
        "public/<str:username>/",
        PublicPersonalRecordListView.as_view(),
        name="public-records",
    ),
]