from .common_races import common_races_by_athlete
from django.middleware.csrf import get_token
from django.contrib.auth import (
    authenticate,
    login,
    logout,
    update_session_auth_hash,
)
from django.http import FileResponse, Http404
from django.db.models import Q
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.cache import never_cache
from django.shortcuts import get_object_or_404

from rest_framework import status
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from races.services.photo_processor import (
    PhotoProcessingError,
    PhotoTooLargeError,
)

from .models import AthleteProfile

from .services.avatar_service import (
    save_avatar,
    delete_avatar,
)

from .serializers import (
    AthleteProfileSerializer,
    PasswordChangeSerializer,
    PublicAthleteSerializer,
    UserSerializer,
    UserUpdateSerializer,
)


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserSerializer(request.user)
        return Response(serializer.data)

    def patch(self, request):
        serializer = UserUpdateSerializer(
            request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(UserSerializer(request.user).data)


class CSRFTokenView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({
            "csrfToken": get_token(request),
        })


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username")
        password = request.data.get("password")

        if not isinstance(username, str) or not isinstance(password, str):
            return Response(
                {"detail": "Введите логин и пароль."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = authenticate(
            request,
            username=username,
            password=password,
        )

        if user is None:
            return Response(
                {"detail": "Неверный логин или пароль."},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        login(request, user)

        return Response({
            "user": UserSerializer(user).data,
            "csrfToken": get_token(request),
        })


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)

        return Response(
            status=status.HTTP_204_NO_CONTENT,
        )


class AthleteProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile = request.user.athlete_profile
        return Response(AthleteProfileSerializer(profile).data)

    def patch(self, request):
        profile = request.user.athlete_profile

        serializer = AthleteProfileSerializer(
            profile,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(serializer.data)


class OnboardingCompleteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        profile = request.user.athlete_profile

        if not profile.onboarding_completed:
            profile.onboarding_completed = True

            profile.save(
                update_fields=[
                    "onboarding_completed",
                    "updated_at",
                ],
            )

        return Response(
            UserSerializer(request.user).data,
            status=status.HTTP_200_OK,
        )


class PasswordChangeView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)

        user = request.user
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["password"])

        update_session_auth_hash(request, user)

        return Response({
            "detail": "Пароль успешно изменён.",
        })


class PublicAthleteView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        profile = get_object_or_404(
            AthleteProfile.objects.select_related("user"),
            user__username=username,
            user__is_active=True,
            is_public=True,
        )

        return Response(PublicAthleteSerializer(
            profile,
            context={"common_races": common_races_by_athlete(
                request.user, [profile.user_id],
            )},
        ).data)


# ============================================================
# ATHLETE AVATAR
# ============================================================

class AthleteAvatarView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def post(self, request):
        profile = get_object_or_404(
            AthleteProfile,
            user=request.user,
        )

        uploaded_file = request.FILES.get("avatar")

        try:
            profile = save_avatar(
                profile,
                uploaded_file,
            )

        except PhotoTooLargeError as exc:
            return Response(
                {
                    "code": "avatar_too_large",
                    "detail": str(exc),
                },
                status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            )

        except PhotoProcessingError as exc:
            return Response(
                {
                    "code": "avatar_invalid",
                    "detail": str(exc),
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(
            AthleteProfileSerializer(profile).data,
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        profile = get_object_or_404(
            AthleteProfile,
            user=request.user,
        )

        profile = delete_avatar(profile)

        return Response(
            AthleteProfileSerializer(profile).data,
            status=status.HTTP_200_OK,
        )


@method_decorator(never_cache, name="dispatch")
class PublicAthleteAvatarView(APIView):
    permission_classes = [AllowAny]

    def get(self, request, username):
        queryset = (
            AthleteProfile.objects
            .select_related("user")
            .filter(
                user__username=username,
                user__is_active=True,
            )
        )

        if request.user.is_authenticated:
            queryset = queryset.filter(
                Q(is_public=True)
                | Q(user_id=request.user.pk)
            )

        else:
            queryset = queryset.filter(
                is_public=True,
            )

        profile = get_object_or_404(queryset)

        if not profile.avatar:
            raise Http404

        try:
            avatar_file = profile.avatar.open("rb")

        except FileNotFoundError as exc:
            raise Http404 from exc

        response = FileResponse(
            avatar_file,
            content_type="image/webp",
        )

        response["X-Content-Type-Options"] = "nosniff"

        return response


class AthleteListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profiles = (
            AthleteProfile.objects
            .select_related("user")
            .filter(
                user__is_active=True,
                is_public=True,
            )
            .order_by("user__username")
        )

        serializer = PublicAthleteSerializer(
            profiles,
            many=True,
            context={"common_races": common_races_by_athlete(
                request.user, [profile.user_id for profile in profiles],
            )},
        )

        return Response(serializer.data)
