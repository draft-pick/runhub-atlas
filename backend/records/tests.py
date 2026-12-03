
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase
from django.utils import timezone

from rest_framework.test import APITestCase

from .models import (
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)


User = get_user_model()


# ============================================================
# TEST HELPERS
# ============================================================

class RecordTestMixin:

    @classmethod
    def setUpTestData(cls):
        cls.athlete = User.objects.create_user(
            username="athlete",
            password="AtlasTestPassword123!",
        )

        cls.another_athlete = User.objects.create_user(
            username="another_athlete",
            password="AtlasTestPassword123!",
        )

    def create_record(self, **kwargs):
        data = {
            "athlete": self.athlete,
            "distance_type": PersonalRecord.Distance.KM5,
            "distance_meters": Decimal("5000"),
            "elapsed_time_ms": 1200000,
            "achieved_at": timezone.now(),
            "source_activity_id": "123456789",
        }

        data.update(kwargs)

        return PersonalRecord.objects.create(**data)

    def set_privacy(self, **kwargs):
        profile = self.athlete.athlete_profile

        for field, value in kwargs.items():
            setattr(profile, field, value)

        profile.save()


# ============================================================
# PERSONAL RECORD MODEL
# ============================================================

class PersonalRecordModelTests(RecordTestMixin, TestCase):

    def test_create_record(self):
        record = self.create_record()

        record.full_clean()

        self.assertEqual(
            record.distance_type,
            PersonalRecord.Distance.KM5,
        )

    def test_distance_km(self):
        record = self.create_record()

        self.assertEqual(
            record.distance_km,
            Decimal("5"),
        )

    def test_elapsed_time_seconds(self):
        record = self.create_record(
            elapsed_time_ms=1200500,
        )

        self.assertEqual(
            record.elapsed_time_seconds,
            Decimal("1200.5"),
        )

    def test_average_pace(self):
        record = self.create_record()

        self.assertEqual(
            record.average_pace_seconds,
            240,
        )

    def test_average_pace_rounding(self):
        record = self.create_record(
            elapsed_time_ms=1204000,
        )

        self.assertEqual(
            record.average_pace_seconds,
            241,
        )

    def test_all_supported_distances(self):
        self.assertEqual(
            len(PersonalRecord.Distance.choices),
            10,
        )

    def test_all_fixed_distances_valid(self):
        for distance_type, distance in (
            PersonalRecord.DISTANCE_METERS.items()
        ):
            with self.subTest(distance_type=distance_type):
                record = self.create_record(
                    distance_type=distance_type,
                    distance_meters=distance,
                )

                record.full_clean()

    def test_exact_mile_distance(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.MILE,
            distance_meters=Decimal("1609.344"),
        )

        record.full_clean()

        self.assertEqual(
            record.distance_meters,
            Decimal("1609.344"),
        )

    def test_exact_half_marathon_distance(self):
        record = self.create_record(
            distance_type=(
                PersonalRecord.Distance.HALF_MARATHON
            ),
            distance_meters=Decimal("21097.5"),
        )

        record.full_clean()

    def test_invalid_fixed_distance(self):
        record = self.create_record()

        record.distance_meters = Decimal("4999")

        with self.assertRaises(ValidationError) as context:
            record.full_clean()

        self.assertIn(
            "distance_meters",
            context.exception.message_dict,
        )

    def test_negative_distance_rejected(self):
        record = self.create_record()

        record.distance_meters = Decimal("-5000")

        with self.assertRaises(ValidationError):
            record.full_clean()

    def test_zero_distance_rejected(self):
        record = self.create_record()

        record.distance_meters = Decimal("0")

        with self.assertRaises(ValidationError):
            record.full_clean()

    def test_zero_elapsed_time_rejected(self):
        record = self.create_record()

        record.elapsed_time_ms = 0

        with self.assertRaises(ValidationError):
            record.full_clean()

    def test_negative_elapsed_time_rejected(self):
        record = self.create_record()

        record.elapsed_time_ms = -100

        with self.assertRaises(ValidationError):
            record.full_clean()

    def test_invalid_distance_type_rejected(self):
        record = self.create_record()

        record.distance_type = "unknown"

        with self.assertRaises(ValidationError):
            record.full_clean()

    def test_duplicate_record_rejected(self):
        self.create_record()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.create_record()

    def test_same_distance_for_different_athletes(self):
        self.create_record()

        record = self.create_record(
            athlete=self.another_athlete,
        )

        record.full_clean()

        self.assertEqual(
            PersonalRecord.objects.count(),
            2,
        )

    def test_longest_accepts_arbitrary_distance(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=Decimal("42755.123"),
            elapsed_time_ms=14400000,
        )

        record.full_clean()

    def test_longest_sorted_last(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=Decimal("50000"),
        )

        self.assertEqual(record.sort_order, 9)

    def test_record_deleted_with_athlete(self):
        record = self.create_record()

        record_id = record.pk

        self.athlete.delete()

        self.assertFalse(
            PersonalRecord.objects.filter(
                pk=record_id,
            ).exists()
        )


# ============================================================
# RECORD COMPARISON
# ============================================================

class RecordComparisonTests(RecordTestMixin, TestCase):

    def test_faster_result_is_better(self):
        record = self.create_record()

        self.assertTrue(
            record.is_better_result(
                distance_meters=5000,
                elapsed_time_ms=1199000,
            )
        )

    def test_slower_result_is_not_better(self):
        record = self.create_record()

        self.assertFalse(
            record.is_better_result(
                distance_meters=5000,
                elapsed_time_ms=1300000,
            )
        )

    def test_equal_result_is_not_better(self):
        record = self.create_record()

        self.assertFalse(
            record.is_better_result(
                distance_meters=5000,
                elapsed_time_ms=1200000,
            )
        )

    def test_wrong_fixed_distance_is_not_better(self):
        record = self.create_record()

        self.assertFalse(
            record.is_better_result(
                distance_meters=4900,
                elapsed_time_ms=1100000,
            )
        )

    def test_invalid_candidate_is_not_better(self):
        record = self.create_record()

        self.assertFalse(
            record.is_better_result(
                distance_meters=5000,
                elapsed_time_ms=0,
            )
        )

    def test_longer_activity_is_better(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=Decimal("42000"),
            elapsed_time_ms=14000000,
        )

        self.assertTrue(
            record.is_better_result(
                distance_meters=43000,
                elapsed_time_ms=15000000,
            )
        )

    def test_shorter_activity_is_not_better(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=Decimal("42000"),
        )

        self.assertFalse(
            record.is_better_result(
                distance_meters=41000,
                elapsed_time_ms=1000000,
            )
        )

    def test_equal_longest_distance_faster_time(self):
        record = self.create_record(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=Decimal("42000"),
            elapsed_time_ms=14000000,
        )

        self.assertTrue(
            record.is_better_result(
                distance_meters=42000,
                elapsed_time_ms=13900000,
            )
        )


# ============================================================
# GARMIN SYNC MODELS
# ============================================================

class GarminSyncModelTests(RecordTestMixin, TestCase):

    def test_default_sync_state(self):
        state = GarminSyncState.objects.create(
            athlete=self.athlete,
        )

        self.assertFalse(state.is_connected)
        self.assertFalse(state.sync_enabled)
        self.assertFalse(state.initial_sync_completed)
        self.assertEqual(state.status, "idle")

    def test_single_sync_state_per_athlete(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                GarminSyncState.objects.create(
                    athlete=self.athlete,
                )

    def test_processed_activity_creation(self):
        activity = ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="123456789",
        )

        self.assertIsNotNone(activity.processed_at)

    def test_duplicate_processed_activity_rejected(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="123456789",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                ProcessedActivity.objects.create(
                    athlete=self.athlete,
                    activity_id="123456789",
                )

    def test_same_activity_id_for_different_athletes(self):
        for athlete in (
            self.athlete,
            self.another_athlete,
        ):
            ProcessedActivity.objects.create(
                athlete=athlete,
                activity_id="123456789",
            )

        self.assertEqual(
            ProcessedActivity.objects.count(),
            2,
        )

    def test_processed_activities_deleted_with_athlete(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="123456789",
        )

        self.athlete.delete()

        self.assertEqual(
            ProcessedActivity.objects.count(),
            0,
        )

    def test_sync_state_deleted_with_athlete(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
        )

        self.athlete.delete()

        self.assertEqual(
            GarminSyncState.objects.count(),
            0,
        )


# ============================================================
# BASE API TEST CASE
# ============================================================

class RecordAPIBaseTestCase(RecordTestMixin, APITestCase):

    def setUp(self):
        self.client.force_authenticate(
            user=self.athlete,
        )


# ============================================================
# PERSONAL RECORDS API
# ============================================================

class PersonalRecordAPITests(RecordAPIBaseTestCase):

    def test_guest_cannot_access_private_records(self):
        self.client.force_authenticate(user=None)

        response = self.client.get("/api/records/")

        self.assertEqual(response.status_code, 403)

    def test_empty_records(self):
        response = self.client.get("/api/records/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])

    def test_list_own_records(self):
        self.create_record()

        response = self.client.get("/api/records/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(
            response.data[0]["distance_type"],
            "5km",
        )

    def test_another_athlete_records_not_visible(self):
        self.create_record(
            athlete=self.another_athlete,
        )

        response = self.client.get("/api/records/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])

    def test_records_sorted_by_distance(self):
        self.create_record(
            distance_type="marathon",
            distance_meters=Decimal("42195"),
        )

        self.create_record(
            distance_type="400m",
            distance_meters=Decimal("400"),
        )

        self.create_record(
            distance_type="longest",
            distance_meters=Decimal("50000"),
        )

        self.create_record()

        response = self.client.get("/api/records/")

        actual = [
            record["distance_type"]
            for record in response.data
        ]

        self.assertEqual(
            actual,
            ["400m", "5km", "marathon", "longest"],
        )

    def test_calculated_fields(self):
        self.create_record()

        response = self.client.get("/api/records/")

        record = response.data[0]

        self.assertEqual(
            Decimal(record["distance_km"]),
            Decimal("5"),
        )

        self.assertEqual(
            Decimal(record["elapsed_time_seconds"]),
            Decimal("1200"),
        )

        self.assertEqual(
            record["average_pace_seconds"],
            240,
        )

    def test_source_activity_id_not_exposed(self):
        self.create_record()

        response = self.client.get("/api/records/")

        self.assertNotIn(
            "source_activity_id",
            response.data[0],
        )

    def test_records_are_read_only(self):
        for method in ("post", "put", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(
                    self.client,
                    method,
                )("/api/records/")

                self.assertEqual(
                    response.status_code,
                    405,
                )


# ============================================================
# PUBLIC RECORDS API
# ============================================================

class PublicRecordAPITests(RecordAPIBaseTestCase):

    def setUp(self):
        self.client.force_authenticate(user=None)

    def test_private_profile_returns_404(self):
        self.create_record()

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_profile_with_hidden_records(self):
        self.set_privacy(is_public=True)

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_records_flag_without_public_profile(self):
        self.set_privacy(show_records=True)

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_records_available_to_guest(self):
        self.create_record()

        self.set_privacy(
            is_public=True,
            show_records=True,
        )

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_public_records_exclude_other_athletes(self):
        self.create_record()

        self.create_record(
            athlete=self.another_athlete,
        )

        self.set_privacy(
            is_public=True,
            show_records=True,
        )

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_inactive_athlete_hidden(self):
        self.set_privacy(
            is_public=True,
            show_records=True,
        )

        self.athlete.is_active = False
        self.athlete.save(update_fields=["is_active"])

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_unknown_athlete_returns_404(self):
        response = self.client.get(
            "/api/records/public/unknown/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_records_hide_internal_fields(self):
        self.create_record()

        self.set_privacy(
            is_public=True,
            show_records=True,
        )

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)

        for field in (
            "source_activity_id",
            "athlete",
            "created_at",
            "updated_at",
        ):
            with self.subTest(field=field):
                self.assertNotIn(
                    field,
                    response.data[0],
                )

    def test_disabling_records_hides_public_api(self):
        self.set_privacy(
            is_public=True,
            show_records=True,
        )

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)

        self.set_privacy(show_records=False)

        response = self.client.get(
            "/api/records/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)


# ============================================================
# DISTANCE API
# ============================================================

class RecordDistanceAPITests(RecordAPIBaseTestCase):

    def test_all_distances(self):
        response = self.client.get(
            "/api/records/distances/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 10)

    def test_distances_sorted(self):
        response = self.client.get(
            "/api/records/distances/",
        )

        expected = [
            "400m",
            "800m",
            "1km",
            "1mile",
            "3km",
            "5km",
            "10km",
            "half_marathon",
            "marathon",
            "longest",
        ]

        actual = [
            item["value"]
            for item in response.data
        ]

        self.assertEqual(actual, expected)

    def test_longest_has_no_fixed_distance(self):
        response = self.client.get(
            "/api/records/distances/",
        )

        self.assertIsNone(
            response.data[-1]["distance_meters"],
        )

    def test_guest_cannot_access_distances(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(
            "/api/records/distances/",
        )

        self.assertEqual(response.status_code, 403)


# ============================================================
# GARMIN SYNC API
# ============================================================

class GarminSyncAPITests(RecordAPIBaseTestCase):

    def test_guest_cannot_access_sync_status(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 403)

    def test_default_sync_status(self):
        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_connected"])
        self.assertFalse(response.data["sync_enabled"])
        self.assertEqual(response.data["status"], "idle")

    def test_get_does_not_create_sync_state(self):
        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 200)

        self.assertFalse(
            GarminSyncState.objects.filter(
                athlete=self.athlete,
            ).exists()
        )

    def test_existing_sync_status(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            is_connected=True,
            sync_enabled=True,
            initial_sync_completed=True,
            status="success",
            activities_processed=30,
            records_updated=5,
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["is_connected"])
        self.assertEqual(response.data["status"], "success")
        self.assertEqual(
            response.data["activities_processed"],
            30,
        )
        self.assertEqual(
            response.data["records_updated"],
            5,
        )

    def test_another_athlete_sync_state_hidden(self):
        GarminSyncState.objects.create(
            athlete=self.another_athlete,
            is_connected=True,
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_connected"])

    def test_expired_key(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            key_expires_at=(
                timezone.now() - timedelta(days=1)
            ),
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertTrue(response.data["key_expired"])

    def test_valid_key(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            key_expires_at=(
                timezone.now() + timedelta(days=30)
            ),
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertFalse(response.data["key_expired"])

    def test_unknown_key_expiration(self):
        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertIsNone(response.data["key_expired"])

    def test_processed_activities_count(self):
        for activity_id in ("100", "200", "300"):
            ProcessedActivity.objects.create(
                athlete=self.athlete,
                activity_id=activity_id,
            )

        ProcessedActivity.objects.create(
            athlete=self.another_athlete,
            activity_id="400",
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(
            response.data["processed_activities_count"],
            3,
        )

    def test_internal_error_not_exposed(self):
        GarminSyncState.objects.create(
            athlete=self.athlete,
            status="error",
            last_error="Internal technical information",
        )

        response = self.client.get(
            "/api/records/garmin/status/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("last_error", response.data)

    def test_sync_status_is_read_only(self):
        response = self.client.patch(
            "/api/records/garmin/status/",
            {"is_connected": True},
            format="json",
        )

        self.assertEqual(response.status_code, 405)
