from datetime import datetime, time, timedelta

from django.shortcuts import get_object_or_404
from django.db.models import Q, Sum
from django.utils import timezone

from rest_framework import status
from rest_framework.permissions import (
    AllowAny,
    IsAuthenticated,
)
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import AthleteProfile

from .models import GarminSyncState, PersonalRecord, ProcessedActivity

from .serializers import (
    GarminSyncStateSerializer,
    PersonalRecordSerializer,
    RecordDistanceSerializer,
    GarminConnectSerializer,
    GarminSettingsSerializer,
)

from .services.garmin_connection import (
    connect_garmin,
    disconnect_garmin,
    verify_garmin_connection,
    set_garmin_sync_enabled,
    GarminConnectionError,
    GarminInvalidKeyError,
    GarminUnavailableError,
    GarminAccountMismatchError,
    GarminAccountUnverifiedError,
)

from .services.garmin_credentials import (
    GarminCredentialError,
)

from .services.garmin_sync import (
    GarminSyncAlreadyRunning,
)


# ============================================================
# HELPERS
# ============================================================

def get_athlete_records(athlete):

    records = PersonalRecord.objects.filter(
        athlete=athlete,
    )

    return sorted(
        records,
        key=lambda record: record.sort_order,
    )


def get_garmin_sync_state(athlete):
    """
    Возвращает текущее состояние Garmin.

    Если подключение ещё не создавалось,
    возвращает состояние по умолчанию
    без создания записи в базе данных.
    """

    sync_state = GarminSyncState.objects.filter(
        athlete=athlete,
    ).first()

    if sync_state is None:

        sync_state = GarminSyncState(
            athlete=athlete,
        )

    return sync_state


def garmin_state_response(
    athlete,
    *,
    status_code=status.HTTP_200_OK,
):
    """
    Формирует безопасный ответ
    с текущим состоянием Garmin.
    """

    sync_state = get_garmin_sync_state(athlete)

    serializer = GarminSyncStateSerializer(
        sync_state,
    )

    return Response(
        serializer.data,
        status=status_code,
    )


def garmin_error_response(
    *,
    code,
    detail,
    status_code,
):
    """
    Формирует унифицированный ответ об ошибке.
    """

    return Response(
        {
            "code": code,
            "detail": detail,
        },
        status=status_code,
    )


# ============================================================
# GARMIN BASE VIEW
# ============================================================

class GarminBaseView(APIView):

    permission_classes = [IsAuthenticated]

    def handle_exception(self, exc):

        if isinstance(exc, GarminSyncAlreadyRunning):

            return garmin_error_response(
                code="garmin_sync_running",
                detail=(
                    "Сейчас выполняется синхронизация Garmin. "
                    "Повторите попытку позже."
                ),
                status_code=status.HTTP_409_CONFLICT,
            )

        if isinstance(exc, GarminInvalidKeyError):

            return garmin_error_response(
                code="garmin_invalid_key",
                detail=(
                    "Garmin отклонил API Key. "
                    "Проверьте правильность и срок действия ключа."
                ),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if isinstance(exc, GarminUnavailableError):

            return garmin_error_response(
                code="garmin_unavailable",
                detail=(
                    "Сервис Garmin временно недоступен. "
                    "Повторите попытку позже."
                ),
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if isinstance(exc, GarminAccountMismatchError):

            return garmin_error_response(
                code="garmin_account_mismatch",
                detail=(
                    "API Key принадлежит другому аккаунту Garmin. "
                    "Используйте ключ ранее подключённого аккаунта."
                ),
                status_code=status.HTTP_409_CONFLICT,
            )

        if isinstance(exc, GarminAccountUnverifiedError):

            return garmin_error_response(
                code="garmin_account_unverified",
                detail=(
                    "Не удалось подтвердить владельца "
                    "аккаунта Garmin."
                ),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        if isinstance(exc, GarminCredentialError):

            return garmin_error_response(
                code="garmin_credentials_error",
                detail=(
                    "Не удалось выполнить операцию "
                    "с ключом Garmin."
                ),
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        if isinstance(exc, GarminConnectionError):

            return garmin_error_response(
                code="garmin_connection_error",
                detail=(
                    "Не удалось выполнить операцию "
                    "с подключением Garmin."
                ),
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        return super().handle_exception(exc)


# ============================================================
# PERSONAL RECORDS
# ============================================================

class PersonalRecordListView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        records = get_athlete_records(
            request.user,
        )

        serializer = PersonalRecordSerializer(
            records,
            many=True,
        )

        return Response(serializer.data)


# ============================================================
# PUBLIC RECORDS
# ============================================================

class PublicPersonalRecordListView(APIView):

    permission_classes = [AllowAny]

    def get(self, request, username):

        profile = get_object_or_404(
            AthleteProfile.objects.select_related("user"),
            user__username=username,
            user__is_active=True,
            is_public=True,
            show_records=True,
        )

        records = get_athlete_records(
            profile.user,
        )

        serializer = PersonalRecordSerializer(
            records,
            many=True,
        )

        return Response(serializer.data)


# ============================================================
# RECORD DISTANCES
# ============================================================

class RecordDistanceListView(APIView):

    permission_classes = [IsAuthenticated]

    def get(self, request):

        distances = [
            {
                "value": value,
                "label": label,
                "distance_meters": (
                    PersonalRecord.DISTANCE_METERS.get(value)
                ),
                "sort_order": (
                    PersonalRecord.DISTANCE_ORDER[value]
                ),
            }
            for value, label in PersonalRecord.Distance.choices
        ]

        serializer = RecordDistanceSerializer(
            distances,
            many=True,
        )

        return Response(serializer.data)


# ============================================================
# GARMIN SYNC STATE
# ============================================================

class GarminSyncStateView(GarminBaseView):

    def get(self, request):

        return garmin_state_response(
            request.user,
        )


# ============================================================
# GARMIN MANUAL SYNC REQUEST
# ============================================================

class GarminSyncRequestView(GarminBaseView):
    """
    Ставит ручную синхронизацию Garmin в очередь.

    Синхронизация выполняется фоновым процессом.

    Не зависит от настройки автоматической синхронизации.
    Повторные запросы не создают дубликаты.
    """

    def post(self, request):

        athlete = request.user

        now = timezone.now()

        sync_state = get_garmin_sync_state(
            athlete,
        )

        # Проверяем подключение Garmin.

        if not sync_state.is_connected:

            return garmin_error_response(
                code="garmin_not_connected",
                detail="Garmin не подключён.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # Проверяем срок действия API Key.

        if (
            sync_state.key_expires_at is not None
            and sync_state.key_expires_at <= now
        ):

            return garmin_error_response(
                code="garmin_key_expired",
                detail="Срок действия Garmin API Key истёк.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # Проверяем известный статус ключа.

        if (
            sync_state.key_status
            == GarminSyncState.KeyStatus.INVALID
        ):

            raise GarminInvalidKeyError(
                "Garmin API Key недействителен."
            )

        # Проверяем наличие сохранённого ключа.

        if not GarminSyncState.objects.filter(
            athlete=athlete,
            athlete__garmin_credential__isnull=False,
        ).exists():

            return garmin_error_response(
                code="garmin_credentials_error",
                detail="Не найден сохранённый Garmin API Key.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )

        # Если синхронизация уже выполняется,
        # возвращаем её текущее состояние.

        if (
            sync_state.status
            == GarminSyncState.Status.SYNCING
        ):

            return garmin_state_response(
                athlete,
                status_code=status.HTTP_202_ACCEPTED,
            )

        # Если запрос уже находится в очереди,
        # повторно его не создаём.

        if sync_state.manual_sync_requested_at is not None:

            return garmin_state_response(
                athlete,
                status_code=status.HTTP_202_ACCEPTED,
            )

        # Атомарно добавляем запрос в очередь.
        # Условный UPDATE защищает от дублирования
        # при одновременных запросах.

        updated = (
            GarminSyncState.objects
            .filter(
                athlete=athlete,
                athlete__is_active=True,
                athlete__garmin_credential__isnull=False,
                is_connected=True,
                manual_sync_requested_at__isnull=True,
            )
            .exclude(
                status=GarminSyncState.Status.SYNCING,
            )
            .exclude(
                key_status=GarminSyncState.KeyStatus.INVALID,
            )
            .filter(
                Q(key_expires_at__isnull=True)
                | Q(key_expires_at__gt=now)
            )
            .update(
                manual_sync_requested_at=now,
                updated_at=now,
            )
        )

        if not updated:

            current_state = get_garmin_sync_state(
                athlete,
            )

            if (
                current_state.is_connected
                and (
                    current_state.status
                    == GarminSyncState.Status.SYNCING
                    or current_state.manual_sync_requested_at
                    is not None
                )
            ):

                return garmin_state_response(
                    athlete,
                    status_code=status.HTTP_202_ACCEPTED,
                )

            return garmin_error_response(
                code="garmin_connection_error",
                detail=(
                    "Не удалось поставить синхронизацию "
                    "Garmin в очередь."
                ),
                status_code=status.HTTP_409_CONFLICT,
            )

        return garmin_state_response(
            athlete,
            status_code=status.HTTP_202_ACCEPTED,
        )


# ============================================================
# GARMIN CONNECT
# ============================================================

class GarminConnectView(GarminBaseView):
    """
    Подключение Garmin Connect.

    Проверяет API Key через Garmin,
    сохраняет его в зашифрованном виде
    и возвращает состояние подключения.

    Синхронизация тренировок здесь не запускается.
    """

    def post(self, request):

        serializer = GarminConnectSerializer(
            data=request.data,
        )

        serializer.is_valid(
            raise_exception=True,
        )

        connect_garmin(
            athlete=request.user,
            api_key=serializer.validated_data["api_key"],
            key_expires_at=(
                serializer.validated_data.get(
                    "key_expires_at"
                )
            ),
        )

        return garmin_state_response(
            request.user,
        )


# ============================================================
# GARMIN KEY VERIFICATION
# ============================================================

class GarminVerifyView(GarminBaseView):
    """
    Проверяет сохранённый Garmin API Key.

    Выполняет запрос к Garmin и сохраняет
    результат проверки ключа.

    Не требует повторного ввода API Key.
    Не запускает синхронизацию тренировок.
    Не изменяет личные рекорды.
    """

    def post(self, request):

        sync_state = verify_garmin_connection(
            athlete=request.user,
        )

        serializer = GarminSyncStateSerializer(
            sync_state,
        )

        return Response(
            serializer.data,
            status=status.HTTP_200_OK,
        )


# ============================================================
# GARMIN DISCONNECT
# ============================================================

class GarminDisconnectView(GarminBaseView):
    """
    Отключение Garmin Connect.

    Удаляет сохранённый API Key
    и отключает автоматическую синхронизацию.

    Личные рекорды и обработанные
    идентификаторы тренировок сохраняются.
    """

    def post(self, request):

        disconnect_garmin(
            athlete=request.user,
        )

        return garmin_state_response(
            request.user,
        )


# ============================================================
# GARMIN SETTINGS
# ============================================================

class GarminSettingsView(GarminBaseView):
    """
    Управление настройками Garmin Connect.
    """

    def patch(self, request):

        serializer = GarminSettingsSerializer(
            data=request.data,
        )

        serializer.is_valid(
            raise_exception=True,
        )

        set_garmin_sync_enabled(
            athlete=request.user,
            enabled=(
                serializer.validated_data["sync_enabled"]
            ),
        )

        return garmin_state_response(
            request.user,
        )

class RunningStatisticsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        now = timezone.now()
        today = timezone.localdate(now)
        dates = {
            "year": today.replace(month=1, day=1),
            "month": today.replace(day=1),
            "week": today - timedelta(days=today.weekday()),
        }
        activities = ProcessedActivity.objects.filter(
            athlete=request.user,
            started_at__lte=now,
            distance_meters__isnull=False,
        )
        totals = activities.aggregate(
            total=Sum("distance_meters", default=0),
            **{
                period: Sum(
                    "distance_meters",
                    filter=Q(started_at__gte=timezone.make_aware(
                        datetime.combine(start, time.min),
                    )),
                    default=0,
                )
                for period, start in dates.items()
            },
        )
        return Response({
            "distance_meters": {key: str(value) for key, value in totals.items()},
            "as_of": now.isoformat(),
            "timezone": timezone.get_current_timezone_name(),
            "pending_activities": ProcessedActivity.objects.filter(
                athlete=request.user, distance_meters__isnull=True,
            ).count(),
        })


class ActivityListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from rest_framework.pagination import LimitOffsetPagination
        from .serializers import ActivitySummarySerializer

        paginator = LimitOffsetPagination()
        paginator.default_limit = 50
        paginator.max_limit = 100
        activities = ProcessedActivity.objects.filter(athlete=request.user).only(
            "activity_id", "started_at", "distance_meters",
            "track_point_count", "track_checked_at",
        ).order_by("-started_at", "-pk")
        page = paginator.paginate_queryset(activities, request, view=self)
        response = paginator.get_paginated_response(ActivitySummarySerializer(page, many=True).data)
        response["Cache-Control"] = "private, no-store"
        return response


class ActivityTrackView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, activity_id):
        activity = get_object_or_404(
            ProcessedActivity, athlete=request.user, activity_id=activity_id,
        )
        response = Response({
            "activity_id": activity.activity_id,
            "started_at": activity.started_at,
            "distance_meters": str(activity.distance_meters) if activity.distance_meters is not None else None,
            "track": activity.track,
            "track_point_count": activity.track_point_count,
            "track_checked_at": activity.track_checked_at,
        })
        response["Cache-Control"] = "private, no-store"
        return response


class RecapView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        from rest_framework import serializers
        from .services.recap import build_recap

        class Parameters(serializers.Serializer):
            period = serializers.ChoiceField(choices=["month", "year"], default="year")
            year = serializers.IntegerField(min_value=1900, max_value=9998, default=timezone.localdate().year)
            month = serializers.IntegerField(min_value=1, max_value=12, required=False)

            def validate(self, attrs):
                if attrs["period"] == "month" and "month" not in attrs:
                    raise serializers.ValidationError({"month": "Укажите месяц."})
                return attrs

        parameters = Parameters(data=request.query_params)
        parameters.is_valid(raise_exception=True)
        response = Response(build_recap(athlete=request.user, **parameters.validated_data))
        response["Cache-Control"] = "private, no-store"
        return response
