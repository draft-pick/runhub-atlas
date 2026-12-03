
from contextlib import contextmanager
from datetime import datetime, timezone
from decimal import Decimal
from tempfile import TemporaryDirectory
from unittest.mock import Mock, patch

from django.contrib.auth import get_user_model
from django.test import TestCase, SimpleTestCase, override_settings

from requests.exceptions import ConnectionError, Timeout

from garmin_personal_api import HttpError

from records.models import (
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)

from records.services.fit_parser import FitParserError
from records.services.record_calculator import RecordCandidate

from records.services.garmin_sync import (
    GarminSyncError,
    GarminSyncAlreadyRunning,
    GarminAuthorizationError,
    execute_with_retry,
    garmin_sync_lock,
    get_activity_id,
    get_safe_error_message,
    iterate_running_activities,
    sync_garmin_records,
)


User = get_user_model()

MODULE = "records.services.garmin_sync"

API_KEY = "test-secret-api-key"

ACHIEVED_AT = datetime(
    2026, 11, 30, 12, 0, 0,
    tzinfo=timezone.utc,
)


def make_http_error(status_code):
    error = HttpError.__new__(HttpError)

    Exception.__init__(
        error,
        "Sensitive Garmin response",
    )

    error.status_code = status_code

    return error


def make_candidate(
    elapsed_time_ms=1200000,
):
    return RecordCandidate(
        distance_type=PersonalRecord.Distance.KM5,
        distance_meters=Decimal("5000"),
        elapsed_time_ms=elapsed_time_ms,
        achieved_at=ACHIEVED_AT,
    )


# ============================================================
# RETRY TESTS
# ============================================================

class GarminRetryTests(SimpleTestCase):

    def setUp(self):
        patcher = patch(f"{MODULE}.time.sleep")
        self.sleep = patcher.start()
        self.addCleanup(patcher.stop)

    def test_successful_request(self):
        operation = Mock(return_value="OK")

        result = execute_with_retry(operation)

        self.assertEqual(result, "OK")
        operation.assert_called_once()
        self.sleep.assert_not_called()

    def test_connection_error_retry(self):
        operation = Mock(
            side_effect=[
                ConnectionError(),
                "OK",
            ]
        )

        self.assertEqual(
            execute_with_retry(operation),
            "OK",
        )

        self.assertEqual(operation.call_count, 2)
        self.sleep.assert_called_once_with(3)

    def test_timeout_retry(self):
        operation = Mock(
            side_effect=[
                Timeout(),
                Timeout(),
                "OK",
            ]
        )

        self.assertEqual(
            execute_with_retry(operation),
            "OK",
        )

        self.assertEqual(operation.call_count, 3)

        self.assertEqual(
            [call.args[0] for call in self.sleep.call_args_list],
            [3, 6],
        )

    def test_maximum_attempts(self):
        operation = Mock(
            side_effect=ConnectionError()
        )

        with self.assertRaises(ConnectionError):
            execute_with_retry(operation)

        self.assertEqual(operation.call_count, 3)
        self.assertEqual(self.sleep.call_count, 2)

    def test_retryable_http_errors(self):
        for status_code in (
            408, 429, 500, 502, 503, 504,
        ):
            with self.subTest(status_code=status_code):

                operation = Mock(
                    side_effect=[
                        make_http_error(status_code),
                        "OK",
                    ]
                )

                self.assertEqual(
                    execute_with_retry(operation),
                    "OK",
                )

                self.assertEqual(
                    operation.call_count,
                    2,
                )

    def test_unauthorized_request(self):
        operation = Mock(
            side_effect=make_http_error(401)
        )

        with self.assertRaises(
            GarminAuthorizationError
        ):
            execute_with_retry(operation)

        operation.assert_called_once()
        self.sleep.assert_not_called()

    def test_forbidden_request(self):
        operation = Mock(
            side_effect=make_http_error(403)
        )

        with self.assertRaises(
            GarminAuthorizationError
        ):
            execute_with_retry(operation)

        operation.assert_called_once()

    def test_non_retryable_http_error(self):
        operation = Mock(
            side_effect=make_http_error(404)
        )

        with self.assertRaises(HttpError):
            execute_with_retry(operation)

        operation.assert_called_once()
        self.sleep.assert_not_called()

    def test_unexpected_error_is_not_retried(self):
        operation = Mock(
            side_effect=RuntimeError()
        )

        with self.assertRaises(RuntimeError):
            execute_with_retry(operation)

        operation.assert_called_once()


# ============================================================
# ACTIVITY ID TESTS
# ============================================================

class GarminActivityIdTests(SimpleTestCase):

    def test_integer_activity_id(self):
        self.assertEqual(
            get_activity_id({"activityId": 1001}),
            "1001",
        )

    def test_string_activity_id(self):
        self.assertEqual(
            get_activity_id({"activityId": "1001"}),
            "1001",
        )

    def test_activity_id_whitespace(self):
        self.assertEqual(
            get_activity_id({"activityId": " 1001 "}),
            "1001",
        )

    def test_invalid_activity_ids(self):
        invalid_values = [
            "",
            None,
            0,
            -1,
            "abc",
            "123abc",
            "12.5",
            "１２３",
            "1" * 101,
        ]

        for value in invalid_values:
            with self.subTest(value=value):
                with self.assertRaises(GarminSyncError):
                    get_activity_id({
                        "activityId": value,
                    })

    def test_missing_activity_id(self):
        with self.assertRaises(GarminSyncError):
            get_activity_id({})

    def test_invalid_activity_format(self):
        for activity in (None, [], "invalid", 1001):
            with self.subTest(activity=activity):
                with self.assertRaises(GarminSyncError):
                    get_activity_id(activity)


# ============================================================
# PAGINATION TESTS
# ============================================================

class GarminPaginationTests(SimpleTestCase):

    def setUp(self):
        patcher = patch(f"{MODULE}.time.sleep")
        patcher.start()
        self.addCleanup(patcher.stop)

        self.client = Mock()

    def test_empty_activity_list(self):
        self.client.search_activities.return_value = []

        pages = list(
            iterate_running_activities(self.client)
        )

        self.assertEqual(pages, [])

        self.client.search_activities.assert_called_once_with(
            start=0,
            limit=20,
            activity_type="running",
        )

    def test_single_page(self):
        self.client.search_activities.side_effect = [
            [{"activityId": 1001}],
            [],
        ]

        pages = list(
            iterate_running_activities(self.client)
        )

        self.assertEqual(len(pages), 1)
        self.assertEqual(len(pages[0]), 1)

    def test_multiple_pages(self):
        first_page = [
            {"activityId": index}
            for index in range(1, 21)
        ]

        second_page = [
            {"activityId": index}
            for index in range(21, 26)
        ]

        self.client.search_activities.side_effect = [
            first_page,
            second_page,
            [],
        ]

        pages = list(
            iterate_running_activities(self.client)
        )

        self.assertEqual(len(pages), 2)

        offsets = [
            call.kwargs["start"]
            for call
            in self.client.search_activities.call_args_list
        ]

        self.assertEqual(offsets, [0, 20, 25])

    def test_repeated_page_rejected(self):
        page = [{"activityId": 1001}]

        self.client.search_activities.side_effect = [
            page,
            page,
        ]

        with self.assertRaises(GarminSyncError):
            list(
                iterate_running_activities(self.client)
            )

    def test_invalid_response_format(self):
        self.client.search_activities.return_value = {
            "activities": [],
        }

        with self.assertRaises(GarminSyncError):
            list(
                iterate_running_activities(self.client)
            )


# ============================================================
# LOCK TESTS
# ============================================================

class GarminSyncLockTests(SimpleTestCase):

    def test_lock_acquired(self):
        with TemporaryDirectory() as directory:
            with override_settings(BASE_DIR=directory):
                with garmin_sync_lock():
                    pass

    def test_second_lock_rejected(self):
        with TemporaryDirectory() as directory:
            with override_settings(BASE_DIR=directory):
                with garmin_sync_lock():
                    with self.assertRaises(
                        GarminSyncAlreadyRunning
                    ):
                        with garmin_sync_lock():
                            pass

    def test_lock_released_after_completion(self):
        with TemporaryDirectory() as directory:
            with override_settings(BASE_DIR=directory):

                with garmin_sync_lock():
                    pass

                with garmin_sync_lock():
                    pass

    def test_lock_released_after_exception(self):
        with TemporaryDirectory() as directory:
            with override_settings(BASE_DIR=directory):

                with self.assertRaises(RuntimeError):
                    with garmin_sync_lock():
                        raise RuntimeError()

                with garmin_sync_lock():
                    pass


# ============================================================
# SAFE ERROR MESSAGES
# ============================================================

class GarminSafeErrorTests(SimpleTestCase):

    def test_http_response_is_not_exposed(self):
        error = make_http_error(500)

        message = get_safe_error_message(error)

        self.assertIn("500", message)

        self.assertNotIn(
            "Sensitive Garmin response",
            message,
        )

    def test_network_error_is_not_exposed(self):
        error = ConnectionError(API_KEY)

        self.assertNotIn(
            API_KEY,
            get_safe_error_message(error),
        )

    def test_unexpected_error_is_not_exposed(self):
        error = RuntimeError(API_KEY)

        message = get_safe_error_message(error)

        self.assertNotIn(API_KEY, message)
        self.assertIn("RuntimeError", message)

    def test_fit_error_is_not_exposed(self):
        error = FitParserError(API_KEY)

        self.assertNotIn(
            API_KEY,
            get_safe_error_message(error),
        )

    def test_authorization_error_is_not_exposed(self):
        error = GarminAuthorizationError(API_KEY)

        self.assertNotIn(
            API_KEY,
            get_safe_error_message(error),
        )


# ============================================================
# GARMIN SYNC INTEGRATION TESTS
# ============================================================

class GarminSyncTests(TestCase):

    @classmethod
    def setUpTestData(cls):
        cls.athlete = User.objects.create_user(
            username="athlete",
            password="test-password-123",
        )

        cls.other_athlete = User.objects.create_user(
            username="other_athlete",
            password="test-password-456",
        )

    def setUp(self):

        self.directory = TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)

        settings_override = override_settings(
            BASE_DIR=self.directory.name,
        )

        settings_override.enable()

        self.addCleanup(
            settings_override.disable
        )

        self.client = Mock()

        self.client.download_activity.return_value = (
            b"fake-garmin-zip"
        )

        @contextmanager
        def fake_garmin_client(api_key):
            yield self.client

        self.start_patch(
            "garmin_client",
            side_effect=fake_garmin_client,
        )

        self.start_patch("time.sleep")

        self.parser = self.start_patch(
            "parse_garmin_zip",
            return_value=Mock(),
        )

        self.calculator = self.start_patch(
            "calculate_records",
            return_value=[make_candidate()],
        )

        self.set_activities(1001)

    def start_patch(self, name, **kwargs):
        patcher = patch(
            f"{MODULE}.{name}",
            **kwargs,
        )

        mocked = patcher.start()

        self.addCleanup(patcher.stop)

        return mocked

    def set_activities(self, *activity_ids):
        activities = [
            {"activityId": activity_id}
            for activity_id in activity_ids
        ]

        self.client.search_activities.side_effect = [
            activities,
            [],
        ]

    def sync(
        self,
        *,
        athlete=None,
        mode=GarminSyncState.SyncMode.MANUAL,
        api_key=API_KEY,
    ):
        if athlete is None:
            athlete = self.athlete

        return sync_garmin_records(
            athlete=athlete,
            api_key=api_key,
            mode=mode,
        )

    def get_state(self, athlete=None):
        if athlete is None:
            athlete = self.athlete

        return GarminSyncState.objects.get(
            athlete=athlete,
        )

    # --------------------------------------------------------
    # SUCCESSFUL SYNC
    # --------------------------------------------------------

    def test_manual_sync(self):
        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.activities_checked, 1)
        self.assertEqual(result.activities_processed, 1)
        self.assertEqual(result.records_created, 1)
        self.assertEqual(result.records_updated, 1)
        self.assertEqual(result.errors_count, 0)

        self.assertEqual(
            PersonalRecord.objects.count(),
            1,
        )

    def test_initial_sync(self):
        result = self.sync(
            mode=GarminSyncState.SyncMode.INITIAL,
        )

        self.assertTrue(result.completed)

        state = self.get_state()

        self.assertTrue(state.initial_sync_completed)

        self.assertEqual(
            state.last_sync_mode,
            GarminSyncState.SyncMode.INITIAL,
        )

    def test_full_manual_sync_completes_initial_sync(self):
        result = self.sync()

        self.assertTrue(result.completed)
        self.assertTrue(result.full_sync)
        self.assertIsNone(result.start_date)

        self.assertTrue(
            self.get_state().initial_sync_completed
        )

    def test_automatic_sync_enabled(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            sync_enabled=True,
        )

        result = self.sync(
            mode=GarminSyncState.SyncMode.AUTOMATIC,
        )

        self.assertTrue(result.completed)

    def test_automatic_sync_disabled(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            sync_enabled=False,
        )

        with self.assertRaises(GarminSyncError):
            self.sync(
                mode=GarminSyncState.SyncMode.AUTOMATIC,
            )

        self.client.search_activities.assert_not_called()

    def test_empty_history(self):
        self.set_activities()

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.activities_checked, 0)
        self.assertEqual(result.records_updated, 0)

        self.client.download_activity.assert_not_called()

    def test_multiple_activities(self):
        self.set_activities(1001, 1002, 1003)

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.activities_checked, 3)
        self.assertEqual(result.activities_processed, 3)
        self.assertEqual(result.records_created, 1)

        self.assertEqual(
            ProcessedActivity.objects.count(),
            3,
        )

    def test_record_improvement(self):
        self.set_activities(1001, 1002)

        self.calculator.side_effect = [
            [make_candidate(1200000)],
            [make_candidate(1100000)],
        ]

        result = self.sync()

        self.assertEqual(result.records_created, 1)
        self.assertEqual(result.records_improved, 1)
        self.assertEqual(result.records_updated, 2)

        record = PersonalRecord.objects.get(
            athlete=self.athlete,
        )

        self.assertEqual(record.elapsed_time_ms, 1100000)
        self.assertEqual(record.source_activity_id, "1002")

    # --------------------------------------------------------
    # PROCESSED ACTIVITIES
    # --------------------------------------------------------

    def test_processed_activity_not_downloaded(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="1001",
        )

        result = self.sync()

        self.assertEqual(result.activities_checked, 1)
        self.assertEqual(result.activities_skipped, 1)
        self.assertEqual(result.activities_processed, 0)

        self.client.download_activity.assert_not_called()

    def test_only_new_activity_downloaded(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="1001",
        )

        self.set_activities(1001, 1002)

        result = self.sync()

        self.assertEqual(result.activities_skipped, 1)
        self.assertEqual(result.activities_processed, 1)

        self.client.download_activity.assert_called_once_with(
            "1002"
        )

    def test_duplicate_activity_in_same_page(self):
        self.set_activities(1001, 1001)

        result = self.sync()

        self.assertEqual(result.activities_checked, 2)
        self.assertEqual(result.activities_processed, 1)
        self.assertEqual(result.activities_skipped, 1)

        self.client.download_activity.assert_called_once()

    def test_repeated_sync(self):
        self.sync()

        self.set_activities(1001)

        self.client.download_activity.reset_mock()

        result = self.sync()

        self.assertEqual(result.activities_skipped, 1)
        self.assertEqual(result.records_updated, 0)

        self.client.download_activity.assert_not_called()

    # --------------------------------------------------------
    # ERROR HANDLING
    # --------------------------------------------------------

    def test_invalid_fit_does_not_stop_sync(self):
        self.set_activities(1001, 1002)

        self.parser.side_effect = [
            FitParserError("Invalid FIT"),
            Mock(),
        ]

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.errors_count, 1)
        self.assertEqual(result.activities_processed, 1)

        self.assertFalse(
            ProcessedActivity.objects.filter(
                activity_id="1001",
            ).exists()
        )

        self.assertTrue(
            ProcessedActivity.objects.filter(
                activity_id="1002",
            ).exists()
        )

    def test_failed_activity_retried_next_sync(self):
        self.parser.side_effect = FitParserError()

        first_result = self.sync()

        self.assertEqual(first_result.errors_count, 1)

        self.parser.side_effect = None
        self.parser.return_value = Mock()

        self.set_activities(1001)

        second_result = self.sync()

        self.assertEqual(second_result.errors_count, 0)
        self.assertEqual(second_result.activities_processed, 1)

    def test_empty_record_candidates(self):
        self.calculator.return_value = []

        result = self.sync()

        self.assertEqual(result.errors_count, 1)

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_download_network_error(self):
        self.client.download_activity.side_effect = (
            ConnectionError()
        )

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.errors_count, 1)

        self.assertEqual(
            self.client.download_activity.call_count,
            3,
        )

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_download_recovers_after_retry(self):
        self.client.download_activity.side_effect = [
            Timeout(),
            b"fake-garmin-zip",
        ]

        result = self.sync()

        self.assertEqual(result.errors_count, 0)
        self.assertEqual(result.activities_processed, 1)

        self.assertEqual(
            self.client.download_activity.call_count,
            2,
        )

    def test_authorization_error_stops_sync(self):
        self.set_activities(1001, 1002)

        self.client.download_activity.side_effect = (
            make_http_error(401)
        )

        result = self.sync()

        self.assertFalse(result.completed)
        self.assertEqual(result.errors_count, 1)

        self.client.download_activity.assert_called_once()

        self.assertEqual(
            self.get_state().status,
            GarminSyncState.Status.ERROR,
        )

    def test_search_error_stops_sync(self):
        self.client.search_activities.side_effect = (
            ConnectionError()
        )

        result = self.sync()

        self.assertFalse(result.completed)
        self.assertEqual(result.errors_count, 1)

        self.assertEqual(
            self.client.search_activities.call_count,
            3,
        )

    def test_invalid_activity_does_not_stop_sync(self):
        self.client.search_activities.side_effect = [
            [
                {"activityId": None},
                {"activityId": 1002},
            ],
            [],
        ]

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.activities_checked, 2)
        self.assertEqual(result.activities_processed, 1)
        self.assertEqual(result.errors_count, 1)

    def test_saved_records_survive_later_error(self):
        self.set_activities(1001, 1002)

        self.client.download_activity.side_effect = [
            b"fake-garmin-zip",
            make_http_error(401),
        ]

        result = self.sync()

        self.assertFalse(result.completed)
        self.assertEqual(result.activities_processed, 1)

        self.assertEqual(
            PersonalRecord.objects.count(),
            1,
        )

        self.assertEqual(
            ProcessedActivity.objects.count(),
            1,
        )

    # --------------------------------------------------------
    # SYNC STATE
    # --------------------------------------------------------

    def test_success_state(self):
        self.sync()

        state = self.get_state()

        self.assertEqual(
            state.status,
            GarminSyncState.Status.SUCCESS,
        )

        self.assertIsNotNone(state.last_sync_started_at)
        self.assertIsNotNone(state.last_sync_finished_at)
        self.assertIsNotNone(state.last_successful_sync_at)

        self.assertEqual(state.activities_checked, 1)
        self.assertEqual(state.activities_processed, 1)
        self.assertEqual(state.records_updated, 1)
        self.assertEqual(state.errors_count, 0)
        self.assertEqual(state.last_error, "")

    def test_partial_sync_has_error_status(self):
        self.set_activities(1001, 1002)

        self.parser.side_effect = [
            FitParserError(),
            Mock(),
        ]

        self.sync()

        state = self.get_state()

        self.assertEqual(
            state.status,
            GarminSyncState.Status.ERROR,
        )

        self.assertEqual(state.activities_processed, 1)
        self.assertEqual(state.errors_count, 1)
        self.assertTrue(state.last_error)

    def test_failed_initial_sync_not_completed(self):
        self.parser.side_effect = FitParserError()

        self.sync(
            mode=GarminSyncState.SyncMode.INITIAL,
        )

        self.assertFalse(
            self.get_state().initial_sync_completed
        )

    def test_previous_success_timestamp_preserved(self):
        self.sync()

        previous_success = (
            self.get_state().last_successful_sync_at
        )

        self.set_activities(1002)

        self.parser.side_effect = FitParserError()

        self.sync()

        self.assertEqual(
            self.get_state().last_successful_sync_at,
            previous_success,
        )

    def test_progress_visible_during_sync(self):

        def inspect_state(content):
            state = self.get_state()

            self.assertEqual(
                state.status,
                GarminSyncState.Status.SYNCING,
            )

            return Mock()

        self.parser.side_effect = inspect_state

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.errors_count, 0)

    def test_secret_not_saved_in_error(self):
        self.client.search_activities.side_effect = (
            RuntimeError(API_KEY)
        )

        with self.assertLogs(MODULE, level="ERROR") as logs:
            result = self.sync()

        self.assertFalse(result.completed)

        self.assertNotIn(
            API_KEY,
            self.get_state().last_error,
        )

        self.assertNotIn(
            API_KEY,
            "\n".join(logs.output),
        )

    # --------------------------------------------------------
    # ATHLETE ISOLATION
    # --------------------------------------------------------

    def test_same_activity_for_different_athletes(self):
        self.sync()

        self.set_activities(1001)

        result = self.sync(
            athlete=self.other_athlete,
        )

        self.assertEqual(result.activities_processed, 1)

        self.assertEqual(
            PersonalRecord.objects.count(),
            2,
        )

        self.assertEqual(
            ProcessedActivity.objects.count(),
            2,
        )

    def test_sync_states_are_independent(self):
        self.sync()

        self.set_activities(1001, 1002)

        self.sync(
            athlete=self.other_athlete,
        )

        self.assertEqual(
            self.get_state().activities_processed,
            1,
        )

        self.assertEqual(
            self.get_state(
                self.other_athlete
            ).activities_processed,
            2,
        )

    # --------------------------------------------------------
    # VALIDATION AND LOCK
    # --------------------------------------------------------

    def test_invalid_api_key(self):
        for api_key in ("", " "):
            with self.subTest(api_key=api_key):
                with self.assertRaises(ValueError):
                    self.sync(api_key=api_key)

    def test_invalid_sync_mode(self):
        with self.assertRaises(ValueError):
            self.sync(mode="invalid")

    def test_inactive_athlete(self):
        self.athlete.is_active = False

        with self.assertRaises(GarminSyncError):
            self.sync()

    def test_unsaved_athlete(self):
        athlete = User(username="unsaved")

        with self.assertRaises(ValueError):
            self.sync(athlete=athlete)

    def test_parallel_sync_rejected(self):
        with garmin_sync_lock():
            with self.assertRaises(
                GarminSyncAlreadyRunning
            ):
                self.sync()

        self.client.search_activities.assert_not_called()
