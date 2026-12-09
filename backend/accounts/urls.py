from django.urls import path

from .views import (
    AthleteAvatarView,
    AthleteProfileView,
    CSRFTokenView,
    CurrentUserView,
    LoginView,
    LogoutView,
    OnboardingCompleteView,
    PasswordChangeView,
    PublicAthleteAvatarView,
    PublicAthleteView,
    AthleteListView,
)

app_name = "accounts"

urlpatterns = [
    path("me/", CurrentUserView.as_view(), name="me"),
    path("csrf/", CSRFTokenView.as_view(), name="csrf"),
    path("login/", LoginView.as_view(), name="login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("profile/", AthleteProfileView.as_view(), name="profile"),
    path(
        "profile/avatar/",
        AthleteAvatarView.as_view(),
        name="profile-avatar",
    ),
    path(
        "onboarding/complete/",
        OnboardingCompleteView.as_view(),
        name="onboarding-complete",
    ),
    path(
        "password/change/",
        PasswordChangeView.as_view(),
        name="password-change",
    ),
    path(
        "public/<str:username>/",
        PublicAthleteView.as_view(),
        name="public-athlete",
    ),
    path(
        "public/<str:username>/avatar/",
        PublicAthleteAvatarView.as_view(),
        name="public-athlete-avatar",
    ),
    path(
        "athletes/",
        AthleteListView.as_view(),
        name="athletes",
    ),
]
