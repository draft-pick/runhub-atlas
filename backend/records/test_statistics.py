from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from records.models import ProcessedActivity


class RunningStatisticsTests(APITestCase):
    def setUp(self):
        self.athlete = get_user_model().objects.create_user(username="statistics")
        self.client.force_authenticate(self.athlete)
        self.url = "/api/records/statistics/"
        self.sequence = 0

    def add_run(self, started_at, distance="1000", athlete=None):
        self.sequence += 1
        return ProcessedActivity.objects.create(
            athlete=athlete or self.athlete,
            activity_id=str(self.sequence),
            started_at=datetime.fromisoformat(started_at) if started_at else None,
            distance_meters=Decimal(distance) if distance else None,
        )

    @patch("records.views.timezone.now", return_value=datetime(2026, 12, 28, 12, tzinfo=timezone.utc))
    def test_calendar_periods_and_athlete_isolation(self, mocked_now):
        self.add_run("2025-12-31T20:59:59+00:00")  # Last year in Moscow.
        self.add_run("2025-12-31T21:00:00+00:00")  # This year in Moscow.
        self.add_run("2026-11-30T21:00:00+00:00")  # December in Moscow.
        self.add_run("2026-12-27T20:59:59+00:00")  # Previous week.
        self.add_run("2026-12-27T21:00:00+00:00", "5250.125")  # Monday.
        self.add_run("2026-12-29T12:00:00+00:00")  # Future activity excluded.
        other = get_user_model().objects.create_user(username="other-statistics")
        self.add_run("2026-12-28T10:00:00+00:00", athlete=other)
        self.add_run(None, None)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        distances = response.data["distance_meters"]
        self.assertEqual(Decimal(distances["total"]), Decimal("9250.125"))
        self.assertEqual(Decimal(distances["year"]), Decimal("8250.125"))
        self.assertEqual(Decimal(distances["month"]), Decimal("7250.125"))
        self.assertEqual(Decimal(distances["week"]), Decimal("5250.125"))
        self.assertEqual(response.data["pending_activities"], 1)

    def test_empty_statistics(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(all(Decimal(value) == 0 for value in response.data["distance_meters"].values()))

    def test_authentication_required(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, [401, 403])


class StatisticsSyncTests(APITestCase):
    def setUp(self):
        self.athlete = get_user_model().objects.create_user(username="sync-statistics")

    def test_fit_distance_stored_and_repeat_sync_skips_download(self):
        from types import SimpleNamespace
        from unittest.mock import Mock
        from records.models import GarminSyncState, PersonalRecord
        from records.services.garmin_sync import (
            GarminSyncResult, process_verified_activities,
        )
        from records.services.record_calculator import RecordCandidate

        started_at = datetime(2026, 12, 28, 8, tzinfo=timezone.utc)
        state = GarminSyncState.objects.create(athlete=self.athlete)
        client = Mock()
        activity = SimpleNamespace(start_time=started_at, total_distance=5432.125)
        candidate = RecordCandidate(
            distance_type=PersonalRecord.Distance.KM5,
            distance_meters=Decimal("5000"),
            elapsed_time_ms=1500000,
            achieved_at=started_at,
        )
        # An old activity needs its distance backfilled once.
        ProcessedActivity.objects.create(athlete=self.athlete, activity_id="1001")
        with patch("records.services.garmin_sync.parse_garmin_track", return_value=None), patch("records.services.garmin_sync.parse_garmin_zip", return_value=activity), patch(
            "records.services.garmin_sync.calculate_records", return_value=[candidate],
        ):
            for _ in range(2):
                process_verified_activities(
                    client=client, athlete=self.athlete, state=state,
                    result=GarminSyncResult(), activity_ids=["1001"],
                )
        client.download_activity.assert_called_once_with("1001")
        stored = ProcessedActivity.objects.get(athlete=self.athlete, activity_id="1001")
        self.assertEqual(stored.distance_meters, Decimal("5432.125"))
        self.assertEqual(stored.started_at, started_at)

    def test_missing_distance_requests_full_history(self):
        from records.models import GarminSyncState
        from records.services.garmin_sync import resolve_sync_start_date

        state = GarminSyncState.objects.create(
            athlete=self.athlete, initial_sync_completed=True,
            last_successful_sync_at=datetime(2026, 12, 28, tzinfo=timezone.utc),
        )
        ProcessedActivity.objects.create(athlete=self.athlete, activity_id="1001")
        self.assertIsNone(resolve_sync_start_date(state=state, mode=GarminSyncState.SyncMode.MANUAL))

    def test_summary_survives_fit_error_and_is_not_counted_as_processed_record(self):
        from unittest.mock import Mock
        from records.models import GarminSyncState
        from records.serializers import GarminSyncStateSerializer
        from records.services.fit_parser import FitParserError
        from records.services.garmin_sync import (
            GarminSyncResult, collect_verified_activity_ids, process_verified_activities,
        )

        state = GarminSyncState.objects.create(athlete=self.athlete)
        result = GarminSyncResult()
        metadata = {"activityId": 1001, "ownerId": 123,
                    "startTimeGMT": "2026-12-28 08:00:00", "distance": 16530.25}
        with patch("records.services.garmin_sync.iterate_running_activities", return_value=[[metadata]]):
            ids = collect_verified_activity_ids(
                client=Mock(), state=state, result=result, owner_id=123,
            )
        with patch("records.services.garmin_sync.parse_garmin_track", return_value=None), patch("records.services.garmin_sync.parse_garmin_zip", side_effect=FitParserError("No points")):
            process_verified_activities(
                client=Mock(), athlete=self.athlete, state=state,
                result=result, activity_ids=ids,
            )
        stored = ProcessedActivity.objects.get(athlete=self.athlete, activity_id="1001")
        self.assertEqual(stored.distance_meters, Decimal("16530.250"))
        self.assertFalse(stored.records_processed)
        self.assertEqual(result.errors_count, 1)
        self.assertEqual(GarminSyncStateSerializer(state).data["processed_activities_count"], 0)
        self.client.force_authenticate(self.athlete)
        with patch("records.views.timezone.now", return_value=datetime(2026, 12, 28, 12, tzinfo=timezone.utc)):
            response = self.client.get("/api/records/statistics/")
        self.assertEqual(Decimal(response.data["distance_meters"]["year"]), Decimal("16530.250"))

    def test_no_summaries_saved_if_later_owner_mismatch(self):
        from unittest.mock import Mock
        from records.models import GarminSyncState
        from records.services.garmin_sync import (
            GarminSyncResult, GarminSyncOwnerMismatchError, collect_verified_activity_ids,
        )
        state = GarminSyncState.objects.create(athlete=self.athlete)
        page = [
            {"activityId": 1001, "ownerId": 123, "startTimeGMT": "2026-12-28 08:00:00", "distance": 1000},
            {"activityId": 1002, "ownerId": 456, "startTimeGMT": "2026-12-28 08:00:00", "distance": 1000},
        ]
        with patch("records.services.garmin_sync.iterate_running_activities", return_value=[page]):
            with self.assertRaises(GarminSyncOwnerMismatchError):
                collect_verified_activity_ids(client=Mock(), state=state, result=GarminSyncResult(), owner_id=123)
        self.assertFalse(ProcessedActivity.objects.exists())

    def test_repeated_summary_refresh_preserves_processed_records_and_updates_distance(self):
        from unittest.mock import Mock
        from records.models import GarminSyncState
        from records.services.garmin_sync import GarminSyncResult, collect_verified_activity_ids

        state = GarminSyncState.objects.create(athlete=self.athlete)
        ProcessedActivity.objects.create(athlete=self.athlete, activity_id="1001", distance_meters=1000)
        metadata = {"activityId": 1001, "ownerId": 123,
                    "startTimeGMT": "2026-12-28 08:00:00", "distance": 1234.5}
        for _ in range(2):
            with patch("records.services.garmin_sync.iterate_running_activities", return_value=[[metadata]]):
                collect_verified_activity_ids(client=Mock(), state=state, result=GarminSyncResult(), owner_id=123)
        self.assertEqual(ProcessedActivity.objects.count(), 1)
        stored = ProcessedActivity.objects.get(activity_id="1001")
        self.assertTrue(stored.records_processed)
        self.assertEqual(stored.distance_meters, Decimal("1234.500"))


class ActivitySummaryParsingTests(APITestCase):
    def test_garmin_gmt_timestamp_is_utc(self):
        from records.services.activity_summary import activity_summary

        summary = activity_summary({"startTimeGMT": "2026-12-28 08:00:00", "distance": 1234.5678})
        self.assertEqual(summary["started_at"], datetime(2026, 12, 28, 8, tzinfo=timezone.utc))
        self.assertEqual(summary["distance_meters"], Decimal("1234.568"))

    def test_invalid_summary_does_not_create_zero_mileage(self):
        from records.services.activity_summary import activity_summary

        for distance in [None, True, "NaN", "Infinity", -1, 1000000000]:
            with self.subTest(distance=distance):
                self.assertIsNone(activity_summary({"startTimeGMT": "2026-12-28 08:00:00", "distance": distance}))
        self.assertIsNone(activity_summary({"startTimeGMT": "invalid", "distance": 1000}))
