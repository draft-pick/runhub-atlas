
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase

from records.models import PersonalRecord, ProcessedActivity
from records.services.record_calculator import RecordCandidate
from records.services.record_updater import update_personal_records


User = get_user_model()

ACHIEVED_AT = datetime(
    2026, 11, 30, 12, 0, 0,
    tzinfo=timezone.utc,
)

Distance = PersonalRecord.Distance


class RecordUpdaterTests(TestCase):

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

    def make_candidate(
        self,
        distance_type=Distance.KM5,
        distance_meters="5000",
        elapsed_time_ms=1200000,
        achieved_at=ACHIEVED_AT,
    ):
        return RecordCandidate(
            distance_type=distance_type,
            distance_meters=Decimal(str(distance_meters)),
            elapsed_time_ms=elapsed_time_ms,
            achieved_at=achieved_at,
        )

    def update(
        self,
        activity_id="1001",
        candidates=None,
        athlete=None,
    ):
        if candidates is None:
            candidates = [self.make_candidate()]

        if athlete is None:
            athlete = self.athlete

        return update_personal_records(
            athlete=athlete,
            activity_id=activity_id,
            candidates=candidates,
        )

    def get_record(
        self,
        distance_type=Distance.KM5,
        athlete=None,
    ):
        if athlete is None:
            athlete = self.athlete

        return PersonalRecord.objects.get(
            athlete=athlete,
            distance_type=distance_type,
        )

    # ========================================================
    # CREATE RECORDS
    # ========================================================

    def test_create_first_record(self):
        result = self.update()

        self.assertFalse(result.already_processed)
        self.assertEqual(result.records_created, 1)
        self.assertEqual(result.records_improved, 0)
        self.assertEqual(result.records_unchanged, 0)
        self.assertEqual(result.records_updated, 1)

        record = self.get_record()

        self.assertEqual(record.distance_meters, Decimal("5000"))
        self.assertEqual(record.elapsed_time_ms, 1200000)
        self.assertEqual(record.source_activity_id, "1001")
        self.assertEqual(record.achieved_at, ACHIEVED_AT)

    def test_create_multiple_records(self):
        candidates = [
            self.make_candidate(
                Distance.M400, "400", 80000,
            ),
            self.make_candidate(
                Distance.KM1, "1000", 210000,
            ),
            self.make_candidate(
                Distance.KM5, "5000", 1200000,
            ),
        ]

        result = self.update(candidates=candidates)

        self.assertEqual(result.records_created, 3)
        self.assertEqual(result.records_updated, 3)
        self.assertEqual(
            PersonalRecord.objects.filter(
                athlete=self.athlete,
            ).count(),
            3,
        )

    def test_create_all_distance_types(self):
        candidates = [
            self.make_candidate(
                distance_type=distance_type,
                distance_meters=distance,
                elapsed_time_ms=int(distance * 300),
            )
            for distance_type, distance
            in PersonalRecord.DISTANCE_METERS.items()
        ]

        candidates.append(
            self.make_candidate(
                Distance.LONGEST,
                "50000",
                18000000,
            )
        )

        result = self.update(candidates=candidates)

        self.assertEqual(result.records_created, 10)
        self.assertEqual(result.records_updated, 10)

    def test_activity_marked_as_processed(self):
        self.update()

        self.assertTrue(
            ProcessedActivity.objects.filter(
                athlete=self.athlete,
                activity_id="1001",
            ).exists()
        )

    # ========================================================
    # IMPROVE RECORDS
    # ========================================================

    def test_faster_result_updates_record(self):
        self.update()

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1100000,
                )
            ],
        )

        self.assertEqual(result.records_created, 0)
        self.assertEqual(result.records_improved, 1)
        self.assertEqual(result.records_updated, 1)

        record = self.get_record()

        self.assertEqual(record.elapsed_time_ms, 1100000)
        self.assertEqual(record.source_activity_id, "1002")

    def test_improvement_updates_achieved_at(self):
        self.update()

        new_date = ACHIEVED_AT + timedelta(days=1)

        self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1100000,
                    achieved_at=new_date,
                )
            ],
        )

        self.assertEqual(
            self.get_record().achieved_at,
            new_date,
        )

    def test_improvement_preserves_record_id(self):
        self.update()

        original_id = self.get_record().pk

        self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1100000,
                )
            ],
        )

        self.assertEqual(
            self.get_record().pk,
            original_id,
        )

    def test_improvement_preserves_created_at(self):
        self.update()

        original_created_at = self.get_record().created_at

        self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1100000,
                )
            ],
        )

        self.assertEqual(
            self.get_record().created_at,
            original_created_at,
        )

    def test_slower_result_does_not_update(self):
        self.update()

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1300000,
                )
            ],
        )

        self.assertEqual(result.records_improved, 0)
        self.assertEqual(result.records_unchanged, 1)
        self.assertEqual(result.records_updated, 0)

        record = self.get_record()

        self.assertEqual(record.elapsed_time_ms, 1200000)
        self.assertEqual(record.source_activity_id, "1001")

    def test_equal_result_does_not_update(self):
        self.update()

        result = self.update(activity_id="1002")

        self.assertEqual(result.records_unchanged, 1)
        self.assertEqual(result.records_updated, 0)

        self.assertEqual(
            self.get_record().source_activity_id,
            "1001",
        )

    def test_unchanged_record_preserves_updated_at(self):
        self.update()

        original_updated_at = self.get_record().updated_at

        self.update(activity_id="1002")

        self.assertEqual(
            self.get_record().updated_at,
            original_updated_at,
        )

    def test_mixed_update_result(self):
        self.update(
            candidates=[
                self.make_candidate(
                    Distance.M400, "400", 90000,
                ),
                self.make_candidate(
                    Distance.KM1, "1000", 240000,
                ),
            ],
        )

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    Distance.M400, "400", 80000,
                ),
                self.make_candidate(
                    Distance.KM1, "1000", 250000,
                ),
                self.make_candidate(
                    Distance.KM5, "5000", 1200000,
                ),
            ],
        )

        self.assertEqual(result.records_created, 1)
        self.assertEqual(result.records_improved, 1)
        self.assertEqual(result.records_unchanged, 1)
        self.assertEqual(result.records_updated, 2)

    # ========================================================
    # LONGEST ACTIVITY
    # ========================================================

    def test_longer_activity_updates_record(self):
        self.update(
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    3000000,
                )
            ],
        )

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "15000",
                    5000000,
                )
            ],
        )

        self.assertEqual(result.records_improved, 1)

        record = self.get_record(Distance.LONGEST)

        self.assertEqual(
            record.distance_meters,
            Decimal("15000"),
        )

    def test_shorter_activity_does_not_update(self):
        self.update(
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "15000",
                    5000000,
                )
            ],
        )

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    2000000,
                )
            ],
        )

        self.assertEqual(result.records_unchanged, 1)

        self.assertEqual(
            self.get_record(Distance.LONGEST).distance_meters,
            Decimal("15000"),
        )

    def test_equal_distance_faster_time_updates(self):
        self.update(
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    3500000,
                )
            ],
        )

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    3000000,
                )
            ],
        )

        self.assertEqual(result.records_improved, 1)

        self.assertEqual(
            self.get_record(Distance.LONGEST).elapsed_time_ms,
            3000000,
        )

    def test_equal_distance_slower_time_ignored(self):
        self.update(
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    3000000,
                )
            ],
        )

        result = self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    Distance.LONGEST,
                    "10000",
                    3500000,
                )
            ],
        )

        self.assertEqual(result.records_unchanged, 1)

    # ========================================================
    # DUPLICATE ACTIVITY PROTECTION
    # ========================================================

    def test_duplicate_activity_is_skipped(self):
        self.update()

        result = self.update()

        self.assertTrue(result.already_processed)
        self.assertEqual(result.records_created, 0)
        self.assertEqual(result.records_improved, 0)
        self.assertEqual(result.records_unchanged, 0)
        self.assertEqual(result.records_updated, 0)

    def test_duplicate_activity_cannot_change_record(self):
        self.update()

        result = self.update(
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1000000,
                )
            ],
        )

        self.assertTrue(result.already_processed)

        self.assertEqual(
            self.get_record().elapsed_time_ms,
            1200000,
        )

    def test_duplicate_activity_has_single_marker(self):
        self.update()
        self.update()
        self.update()

        self.assertEqual(
            ProcessedActivity.objects.filter(
                athlete=self.athlete,
                activity_id="1001",
            ).count(),
            1,
        )

    def test_slower_activity_is_still_processed(self):
        self.update()

        self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1300000,
                )
            ],
        )

        self.assertTrue(
            ProcessedActivity.objects.filter(
                athlete=self.athlete,
                activity_id="1002",
            ).exists()
        )

    def test_integer_activity_id_is_normalized(self):
        result = self.update(activity_id=1001)

        self.assertEqual(result.activity_id, "1001")

        self.assertEqual(
            self.get_record().source_activity_id,
            "1001",
        )

    def test_activity_id_whitespace_is_removed(self):
        result = self.update(activity_id=" 1001 ")

        self.assertEqual(result.activity_id, "1001")

    # ========================================================
    # ATHLETE ISOLATION
    # ========================================================

    def test_same_activity_id_for_different_athletes(self):
        self.update()

        result = self.update(
            athlete=self.other_athlete,
        )

        self.assertFalse(result.already_processed)
        self.assertEqual(result.records_created, 1)

        self.assertEqual(
            ProcessedActivity.objects.filter(
                activity_id="1001",
            ).count(),
            2,
        )

    def test_athlete_records_are_independent(self):
        self.update()

        self.update(
            athlete=self.other_athlete,
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=900000,
                )
            ],
        )

        self.assertEqual(
            self.get_record().elapsed_time_ms,
            1200000,
        )

        self.assertEqual(
            self.get_record(
                athlete=self.other_athlete,
            ).elapsed_time_ms,
            900000,
        )

    def test_improvement_does_not_affect_other_athlete(self):
        self.update()

        self.update(
            athlete=self.other_athlete,
        )

        self.update(
            activity_id="1002",
            candidates=[
                self.make_candidate(
                    elapsed_time_ms=1000000,
                )
            ],
        )

        self.assertEqual(
            self.get_record().elapsed_time_ms,
            1000000,
        )

        self.assertEqual(
            self.get_record(
                athlete=self.other_athlete,
            ).elapsed_time_ms,
            1200000,
        )

    # ========================================================
    # VALIDATION
    # ========================================================

    def test_invalid_activity_ids(self):
        invalid_ids = [
            "",
            " ",
            "abc",
            "123abc",
            "0",
            "-100",
            "12.5",
            None,
            "１２３",
            "1" * 101,
        ]

        for activity_id in invalid_ids:
            with self.subTest(activity_id=activity_id):
                with self.assertRaises(ValueError):
                    self.update(activity_id=activity_id)

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_unsaved_athlete_rejected(self):
        athlete = User(username="unsaved")

        with self.assertRaises(ValueError):
            self.update(athlete=athlete)

    def test_invalid_distance_type(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        distance_type="invalid",
                    )
                ],
            )

    def test_incorrect_fixed_distance(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        Distance.KM5,
                        "4999",
                        1200000,
                    )
                ],
            )

    def test_zero_distance_rejected(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        Distance.LONGEST,
                        "0",
                        1200000,
                    )
                ],
            )

    def test_negative_distance_rejected(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        Distance.LONGEST,
                        "-100",
                        1200000,
                    )
                ],
            )

    def test_zero_elapsed_time_rejected(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        elapsed_time_ms=0,
                    )
                ],
            )

    def test_negative_elapsed_time_rejected(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        elapsed_time_ms=-1000,
                    )
                ],
            )

    def test_duplicate_distance_types_rejected(self):
        with self.assertRaises(ValueError):
            self.update(
                candidates=[
                    self.make_candidate(),
                    self.make_candidate(),
                ],
            )

        self.assertFalse(
            PersonalRecord.objects.exists()
        )

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_empty_candidates(self):
        result = self.update(candidates=[])

        self.assertEqual(result.records_updated, 0)

        self.assertFalse(
            PersonalRecord.objects.exists()
        )

        self.assertTrue(
            ProcessedActivity.objects.filter(
                athlete=self.athlete,
                activity_id="1001",
            ).exists()
        )

    # ========================================================
    # TRANSACTION ROLLBACK
    # ========================================================

    def test_invalid_candidate_rolls_back_created_records(self):
        candidates = [
            self.make_candidate(
                Distance.M400,
                "400",
                90000,
            ),
            self.make_candidate(
                Distance.KM5,
                "4999",
                1200000,
            ),
        ]

        with self.assertRaises(ValidationError):
            self.update(candidates=candidates)

        self.assertFalse(
            PersonalRecord.objects.exists()
        )

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_invalid_candidate_rolls_back_improvement(self):
        self.update()

        candidates = [
            self.make_candidate(
                Distance.KM5,
                "5000",
                1000000,
            ),
            self.make_candidate(
                Distance.KM10,
                "9999",
                2400000,
            ),
        ]

        with self.assertRaises(ValidationError):
            self.update(
                activity_id="1002",
                candidates=candidates,
            )

        record = self.get_record()

        self.assertEqual(record.elapsed_time_ms, 1200000)
        self.assertEqual(record.source_activity_id, "1001")

        self.assertFalse(
            ProcessedActivity.objects.filter(
                athlete=self.athlete,
                activity_id="1002",
            ).exists()
        )

    def test_save_failure_rolls_back_transaction(self):
        with patch.object(
            PersonalRecord,
            "save",
            side_effect=RuntimeError("Simulated failure"),
        ):
            with self.assertRaises(RuntimeError):
                self.update()

        self.assertFalse(
            PersonalRecord.objects.exists()
        )

        self.assertFalse(
            ProcessedActivity.objects.exists()
        )

    def test_failed_activity_can_be_retried(self):
        with self.assertRaises(ValidationError):
            self.update(
                candidates=[
                    self.make_candidate(
                        elapsed_time_ms=0,
                    )
                ],
            )

        result = self.update()

        self.assertFalse(result.already_processed)
        self.assertEqual(result.records_created, 1)

    def test_previous_records_survive_failed_activity(self):
        self.update()

        with self.assertRaises(ValidationError):
            self.update(
                activity_id="1002",
                candidates=[
                    self.make_candidate(
                        Distance.KM10,
                        "9999",
                        2400000,
                    )
                ],
            )

        self.assertEqual(
            PersonalRecord.objects.count(),
            1,
        )

        self.assertEqual(
            ProcessedActivity.objects.count(),
            1,
        )

        self.assertEqual(
            self.get_record().source_activity_id,
            "1001",
        )

    def test_existing_activity_backfills_distance_without_changing_records(self):
        from types import SimpleNamespace

        self.update()
        activity = SimpleNamespace(start_time=ACHIEVED_AT, total_distance=5432.125)
        for _ in range(2):
            result = update_personal_records(
                athlete=self.athlete,
                activity_id="1001",
                candidates=[self.make_candidate(elapsed_time_ms=1100000)],
                activity=activity,
            )
            self.assertTrue(result.already_processed)
        stored = ProcessedActivity.objects.get(athlete=self.athlete, activity_id="1001")
        self.assertEqual(stored.distance_meters, Decimal("5432.125"))
        self.assertEqual(stored.started_at, ACHIEVED_AT)
        self.assertEqual(self.get_record().elapsed_time_ms, 1200000)
        self.assertEqual(ProcessedActivity.objects.filter(athlete=self.athlete).count(), 1)

    def test_summary_only_activity_can_calculate_records_on_retry(self):
        from types import SimpleNamespace

        stored = ProcessedActivity.objects.create(
            athlete=self.athlete, activity_id="1001", records_processed=False,
            started_at=ACHIEVED_AT, distance_meters=Decimal("5100"),
        )
        result = update_personal_records(
            athlete=self.athlete, activity_id="1001",
            candidates=[self.make_candidate()],
            activity=SimpleNamespace(start_time=ACHIEVED_AT, total_distance=5000),
        )
        self.assertFalse(result.already_processed)
        self.assertEqual(result.records_created, 1)
        stored.refresh_from_db()
        self.assertTrue(stored.records_processed)
        self.assertEqual(stored.distance_meters, Decimal("5100"))
