
from time import perf_counter

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Q
from django.utils import timezone

from records.models import GarminSyncState

from records.services.garmin_sync import (
    sync_garmin_records,
    GarminSyncError,
    GarminSyncAlreadyRunning,
    GarminNotConnectedError,
    GarminKeyExpiredError,
    GarminSyncDisabledError,
    GarminAuthorizationError,
)


class Command(BaseCommand):

    help = "Синхронизация личных рекордов RUNHUB Atlas с Garmin."

    def add_arguments(self, parser):

        group = parser.add_mutually_exclusive_group(
            required=True,
        )

        group.add_argument(
            "--username",
            type=str,
            help="Имя пользователя для синхронизации.",
        )

        group.add_argument(
            "--automatic",
            action="store_true",
            help="Синхронизация всех подключённых спортсменов.",
        )

        group.add_argument(
            "--pending",
            action="store_true",
            help="Обработка ручных запросов и новых подключений Garmin.",
        )

        sync_group = parser.add_mutually_exclusive_group()

        sync_group.add_argument(
            "--initial",
            action="store_true",
            help="Первичная синхронизация спортсмена.",
        )

        sync_group.add_argument(
            "--full",
            action="store_true",
            help="Принудительная проверка всей истории тренировок.",
        )

    def handle(self, *args, **options):

        username = options["username"]
        automatic = options["automatic"]
        pending = options["pending"]
        initial = options["initial"]
        full_sync = options["full"]

        if (automatic or pending) and initial:

            raise CommandError(
                "--initial используется только вместе с --username."
            )

        if (automatic or pending) and full_sync:

            raise CommandError(
                "--full используется только вместе с --username."
            )

        if pending:

            self.sync_pending()

            return

        if automatic:

            self.sync_automatic()

            return

        mode = (
            GarminSyncState.SyncMode.INITIAL
            if initial
            else GarminSyncState.SyncMode.MANUAL
        )

        self.sync_single_user(
            username=username,
            mode=mode,
            full_sync=full_sync,
        )

    # ========================================================
    # SINGLE USER
    # ========================================================

    def sync_single_user(
        self,
        *,
        username,
        mode,
        full_sync=False,
    ):

        User = get_user_model()

        try:

            athlete = User.objects.get(
                username=username,
                is_active=True,
            )

        except User.DoesNotExist:

            raise CommandError(
                "Активный пользователь не найден."
            ) from None

        success = self.sync_athlete(
            athlete=athlete,
            mode=mode,
            full_sync=full_sync,
        )

        if not success:

            raise CommandError(
                "Синхронизация завершилась с ошибкой."
            )

    # ========================================================
    # PENDING SYNCHRONIZATION
    # ========================================================

    def sync_pending(self):

        now = timezone.now()

        invalid_requests = (
            GarminSyncState.objects
            .filter(
                manual_sync_requested_at__isnull=False,
            )
            .exclude(
                status=GarminSyncState.Status.SYNCING,
            )
            .filter(
                Q(is_connected=False)
                | Q(athlete__is_active=False)
                | Q(athlete__garmin_credential__isnull=True)
                | Q(key_status=GarminSyncState.KeyStatus.INVALID)
                | Q(key_expires_at__lte=now)
            )
        )

        invalid_requests.update(
            manual_sync_requested_at=None,
            updated_at=now,
        )

        states = (
            GarminSyncState.objects
            .filter(
                is_connected=True,
                athlete__is_active=True,
                athlete__garmin_credential__isnull=False,
            )
            .exclude(
                status=GarminSyncState.Status.SYNCING,
            )
            .exclude(
                key_status=GarminSyncState.KeyStatus.INVALID,
            )
            .filter(
                Q(key_expires_at__isnull=True)
                | Q(key_expires_at__gt=timezone.now())
            )
            .select_related("athlete")
        )

        # ====================================================
        # MANUAL SYNC REQUEST
        # ====================================================

        manual_state = (
            states
            .filter(
                manual_sync_requested_at__isnull=False,
            )
            .order_by(
                "manual_sync_requested_at",
                "pk",
            )
            .first()
        )

        if manual_state is not None:

            self.stdout.write(
                "Запуск ручной синхронизации Garmin."
            )

            success = self.sync_athlete(
                athlete=manual_state.athlete,
                mode=GarminSyncState.SyncMode.MANUAL,
            )

            if not success:

                raise CommandError(
                    "Ручная синхронизация не завершена."
                )

            return

        # ====================================================
        # INITIAL SYNCHRONIZATION
        # ====================================================

        initial_state = (
            states
            .filter(
                sync_enabled=True,
                initial_sync_completed=False,
                status=GarminSyncState.Status.IDLE,
            )
            .order_by(
                "created_at",
                "pk",
            )
            .first()
        )

        if initial_state is None:

            return

        self.stdout.write(
            "Запуск первоначальной синхронизации Garmin."
        )

        success = self.sync_athlete(
            athlete=initial_state.athlete,
            mode=GarminSyncState.SyncMode.AUTOMATIC,
        )

        if not success:

            raise CommandError(
                "Первоначальная синхронизация не завершена."
            )

    # ========================================================
    # AUTOMATIC SYNCHRONIZATION
    # ========================================================

    def sync_automatic(self):

        started_at = perf_counter()

        states = list(
            GarminSyncState.objects
            .filter(
                is_connected=True,
                sync_enabled=True,
                athlete__is_active=True,
            )
            .select_related("athlete")
            .order_by("athlete_id")
        )

        total = len(states)

        if not total:

            self.stdout.write(
                "Нет спортсменов для автоматической синхронизации."
            )

            return

        self.stdout.write(
            f"Спортсменов для синхронизации: {total}"
        )

        successful = 0

        failed = 0

        for state in states:

            success = self.sync_athlete(
                athlete=state.athlete,
                mode=GarminSyncState.SyncMode.AUTOMATIC,
            )

            if success:

                successful += 1

            else:

                failed += 1

        elapsed = perf_counter() - started_at

        self.stdout.write("\n" + "=" * 50)

        self.stdout.write(
            "Автоматическая синхронизация завершена"
        )

        self.stdout.write(
            f"Всего спортсменов: {total}"
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"Успешно: {successful}"
            )
        )

        if failed:

            self.stderr.write(
                self.style.ERROR(
                    f"С ошибками: {failed}"
                )
            )

        else:

            self.stdout.write(
                "С ошибками: 0"
            )

        self.stdout.write(
            f"Общее время выполнения: {elapsed:.2f} сек."
        )

        if failed:

            raise CommandError(
                "Не все спортсмены успешно синхронизированы."
            )

    # ========================================================
    # ATHLETE SYNCHRONIZATION
    # ========================================================

    def sync_athlete(
        self,
        *,
        athlete,
        mode,
        full_sync=False,
    ):

        started_at = perf_counter()

        self.stdout.write("\n" + "-" * 50)

        self.stdout.write(
            f"Спортсмен: {athlete.username}"
        )

        self.stdout.write(
            f"Режим: {mode}"
        )

        try:

            result = sync_garmin_records(
                athlete=athlete,
                mode=mode,
                full_sync=full_sync,
            )

        except GarminSyncAlreadyRunning:

            self.stderr.write(
                self.style.WARNING(
                    "Другая синхронизация уже выполняется."
                )
            )

            return False

        except GarminNotConnectedError:

            self.stderr.write(
                self.style.WARNING(
                    "Garmin не подключён."
                )
            )

            return False

        except GarminKeyExpiredError:

            self.stderr.write(
                self.style.WARNING(
                    "Срок действия Garmin API Key истёк."
                )
            )

            return False

        except GarminSyncDisabledError:

            self.stderr.write(
                self.style.WARNING(
                    "Автоматическая синхронизация отключена."
                )
            )

            return False

        except GarminAuthorizationError:

            self.stderr.write(
                self.style.ERROR(
                    "Ошибка авторизации Garmin."
                )
            )

            return False

        except GarminSyncError:

            self.stderr.write(
                self.style.ERROR(
                    "Ошибка синхронизации Garmin."
                )
            )

            return False

        elapsed = perf_counter() - started_at

        # Тип и период синхронизации.

        if result.full_sync:

            self.stdout.write(
                "Тип синхронизации: полная"
            )

            self.stdout.write(
                "Период: вся история"
            )

        else:

            self.stdout.write(
                "Тип синхронизации: инкрементальная"
            )

            self.stdout.write(
                f"Период: с {result.start_date:%d.%m.%Y}"
            )

        # Результаты обработки тренировок.

        self.stdout.write(
            f"Проверено тренировок: {result.activities_checked}"
        )

        self.stdout.write(
            f"Обработано: {result.activities_processed}"
        )

        self.stdout.write(
            f"Пропущено: {result.activities_skipped}"
        )

        # Результаты обновления рекордов.

        self.stdout.write(
            f"Новых рекордов: {result.records_created}"
        )

        self.stdout.write(
            f"Улучшено рекордов: {result.records_improved}"
        )

        self.stdout.write(
            f"Обновлено рекордов: {result.records_updated}"
        )

        self.stdout.write(
            f"Ошибок: {result.errors_count}"
        )

        self.stdout.write(
            f"Время выполнения: {elapsed:.2f} сек."
        )

        if result.completed and result.errors_count == 0:

            self.stdout.write(
                self.style.SUCCESS(
                    "Синхронизация успешно завершена."
                )
            )

            return True

        self.stderr.write(
            self.style.ERROR(
                "Синхронизация завершена с ошибками."
            )
        )

        return False
