from datetime import datetime, timedelta, timezone
from decimal import Decimal

from django.test import SimpleTestCase

from records.models import PersonalRecord

from records.services.fit_parser import (
    FitActivity,
    FitPoint,
)

from records.services.record_calculator import (
    DistancePoint,
    calculate_records,
    find_fastest_segment,
    interpolate_time,
    normalize_distance,
    normalize_points,
    seconds_to_ms,
    split_valid_segments,
)

START_TIME = datetime(
    2026, 1, 1, 10, 0, 0,
    tzinfo=timezone.utc,
)


def make_activity(
    samples,
    *,
    total_distance=None,
    total_elapsed_time=None,
    total_timer_time=None,
    sub_sport="generic",
):
    """
    samples: последовательность пар
    (время в секундах, дистанция в метрах).
    """

    points = tuple(
        FitPoint(
            timestamp=START_TIME + timedelta(seconds=seconds),
            distance=float(distance),
        )
        for seconds, distance in samples
    )

    if total_distance is None:
        total_distance = samples[-1][1]

    if total_elapsed_time is None:
        total_elapsed_time = samples[-1][0]

    if total_timer_time is None:
        total_timer_time = total_elapsed_time

    return FitActivity(
        start_time=START_TIME,
        sport="running",
        sub_sport=sub_sport,
        total_distance=float(total_distance),
        total_elapsed_time=float(total_elapsed_time),
        total_timer_time=float(total_timer_time),
        points=points,
    )


# ============================================================
# NORMALIZATION TESTS
# ============================================================

class NormalizePointsTests(SimpleTestCase):

    def test_regular_points(self):
        activity = make_activity([
            (0, 0),
            (10, 50),
            (20, 100),
        ])

        points = normalize_points(activity)

        self.assertEqual(len(points), 3)
        self.assertEqual(points[1].distance, 50)
        self.assertEqual(points[1].first_time, 10)
        self.assertEqual(points[1].last_time, 10)

    def test_stationary_points_are_combined(self):
        activity = make_activity([
            (0, 0),
            (10, 50),
            (20, 50),
            (30, 50),
            (40, 100),
        ])

        points = normalize_points(activity)

        self.assertEqual(len(points), 3)
        self.assertEqual(points[1].distance, 50)
        self.assertEqual(points[1].first_time, 10)
        self.assertEqual(points[1].last_time, 30)

    def test_duplicate_points(self):
        activity = make_activity([
            (0, 0),
            (10, 50),
            (10, 50),
            (20, 100),
        ])

        self.assertEqual(
            len(normalize_points(activity)),
            3,
        )

    def test_decreasing_distance_rejected(self):
        activity = make_activity([
            (0, 0),
            (10, 100),
            (20, 90),
        ])

        with self.assertRaises(ValueError):
            normalize_points(activity)

    def test_decreasing_timestamp_rejected(self):
        activity = make_activity([
            (0, 0),
            (20, 100),
            (10, 150),
        ])

        with self.assertRaises(ValueError):
            normalize_points(activity)

    def test_negative_distance_rejected(self):
        activity = make_activity([
            (0, -10),
            (20, 100),
        ])

        with self.assertRaises(ValueError):
            normalize_points(activity)

    def test_nonzero_initial_distance(self):
        activity = make_activity([
            (0, 0.67),
            (10, 50),
            (20, 100),
        ])

        points = normalize_points(activity)

        self.assertAlmostEqual(
            points[0].distance,
            0.67,
        )


# ============================================================
# INTERPOLATION TESTS
# ============================================================

class InterpolationTests(SimpleTestCase):

    def test_middle_of_interval(self):
        left = DistancePoint(0, 0, 0)
        right = DistancePoint(100, 20, 20)

        self.assertAlmostEqual(
            interpolate_time(left, right, 50),
            10,
        )

    def test_interpolation_after_pause(self):
        left = DistancePoint(100, 20, 40)
        right = DistancePoint(200, 60, 60)

        self.assertAlmostEqual(
            interpolate_time(left, right, 150),
            50,
        )

    def test_left_boundary(self):
        left = DistancePoint(100, 20, 40)
        right = DistancePoint(200, 60, 60)

        self.assertEqual(
            interpolate_time(left, right, 100),
            40,
        )

    def test_right_boundary(self):
        left = DistancePoint(100, 20, 20)
        right = DistancePoint(200, 40, 60)

        self.assertEqual(
            interpolate_time(left, right, 200),
            40,
        )

    def test_invalid_interval(self):
        left = DistancePoint(100, 0, 0)
        right = DistancePoint(100, 20, 20)

        with self.assertRaises(ValueError):
            interpolate_time(left, right, 100)


# ============================================================
# FASTEST SEGMENT TESTS
# ============================================================

class FastestSegmentTests(SimpleTestCase):

    def get_segment(self, samples, distance):
        activity = make_activity(samples)
        points = normalize_points(activity)

        return find_fastest_segment(
            points,
            distance,
        )

    def assert_duration(
        self,
        segment,
        expected,
        places=6,
    ):
        self.assertIsNotNone(segment)

        start, end = segment

        self.assertAlmostEqual(
            end - start,
            expected,
            places=places,
        )

    def test_constant_pace(self):
        segment = self.get_segment([
            (0, 0),
            (60, 200),
            (120, 400),
            (180, 600),
            (240, 800),
            (300, 1000),
        ], 1000)

        self.assert_duration(segment, 300)

    def test_fastest_middle_segment(self):
        segment = self.get_segment([
            (0, 0),
            (100, 200),
            (150, 400),
            (200, 600),
            (300, 800),
        ], 400)

        self.assert_duration(segment, 100)

        self.assertEqual(segment, (100, 200))

    def test_interpolated_finish(self):
        segment = self.get_segment([
            (0, 0),
            (100, 500),
            (300, 1000),
        ], 400)

        self.assert_duration(segment, 80)

    def test_interpolated_start(self):
        segment = self.get_segment([
            (0, 0),
            (200, 500),
            (250, 800),
            (260, 1000),
        ], 400)

        self.assert_duration(segment, 43.333333)

        self.assertAlmostEqual(
            segment[0],
            216.6666667,
            places=6,
        )

        self.assertAlmostEqual(segment[1], 260)

    def test_pause_inside_segment_is_included(self):
        segment = self.get_segment([
            (0, 0),
            (100, 400),
            (160, 400),
            (310, 1000),
        ], 1000)

        self.assert_duration(segment, 310)

    def test_pause_before_segment_is_excluded(self):
        segment = self.get_segment([
            (0, 0),
            (100, 400),
            (160, 400),
            (260, 800),
        ], 400)

        self.assert_duration(segment, 100)

    def test_pause_after_segment_is_excluded(self):
        segment = self.get_segment([
            (0, 0),
            (100, 400),
            (160, 400),
        ], 400)

        self.assertEqual(segment, (0, 100))

    def test_multiple_pauses(self):
        segment = self.get_segment([
            (0, 0),
            (50, 200),
            (80, 200),
            (130, 400),
            (160, 400),
            (210, 600),
        ], 600)

        self.assert_duration(segment, 210)

    def test_initial_pause_is_excluded(self):
        segment = self.get_segment([
            (0, 0),
            (30, 0),
            (130, 400),
        ], 400)

        self.assertEqual(segment, (30, 130))

    def test_insufficient_distance(self):
        segment = self.get_segment([
            (0, 0),
            (100, 399),
        ], 400)

        self.assertIsNone(segment)

    def test_exact_target_distance(self):
        segment = self.get_segment([
            (0, 0),
            (100, 400),
        ], 400)

        self.assertEqual(segment, (0, 100))

    def test_fractional_target_distance(self):
        segment = self.get_segment([
            (0, 0),
            (1000, 2000),
        ], 1609.344)

        self.assert_duration(
            segment,
            804.672,
        )

    def test_equal_results_choose_earliest(self):
        segment = self.get_segment([
            (0, 0),
            (100, 400),
            (200, 800),
            (300, 1200),
        ], 400)

        self.assertEqual(segment, (0, 100))

    def test_nonzero_initial_distance(self):
        segment = self.get_segment([
            (0, 0.67),
            (100, 400),
        ], 400)

        self.assertIsNone(segment)

    def test_empty_points(self):
        self.assertIsNone(
            find_fastest_segment([], 400)
        )

    def test_single_point(self):
        points = [
            DistancePoint(0, 0, 0),
        ]

        self.assertIsNone(
            find_fastest_segment(points, 400)
        )

    def test_zero_target_distance(self):
        points = [
            DistancePoint(0, 0, 0),
            DistancePoint(100, 20, 20),
        ]

        with self.assertRaises(ValueError):
            find_fastest_segment(points, 0)

    def test_negative_target_distance(self):
        points = [
            DistancePoint(0, 0, 0),
            DistancePoint(100, 20, 20),
        ]

        with self.assertRaises(ValueError):
            find_fastest_segment(points, -100)


# ============================================================
# CONVERSION TESTS
# ============================================================

class ConversionTests(SimpleTestCase):

    def test_seconds_to_milliseconds(self):
        self.assertEqual(
            seconds_to_ms(123.456),
            123456,
        )

    def test_milliseconds_round_half_up(self):
        self.assertEqual(
            seconds_to_ms(1.2345),
            1235,
        )

    def test_distance_precision(self):
        self.assertEqual(
            normalize_distance(10151.62),
            Decimal("10151.620"),
        )

    def test_distance_round_half_up(self):
        self.assertEqual(
            normalize_distance(1000.1235),
            Decimal("1000.124"),
        )


# ============================================================
# RECORD CALCULATOR TESTS
# ============================================================

class RecordCalculatorTests(SimpleTestCase):

    def make_constant_pace_activity(
        self,
        distance,
        pace=300,
        sub_sport="generic",
    ):
        return make_activity([
            (0, 0),
            (distance / 1000 * pace, distance),
        ], sub_sport=sub_sport)

    def get_records(self, activity):
        return {
            record.distance_type: record
            for record in calculate_records(activity)
        }

    def test_400_meter_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(400)
        )

        self.assertEqual(len(records), 2)

        self.assertIn(
            PersonalRecord.Distance.M400,
            records,
        )

        self.assertIn(
            PersonalRecord.Distance.LONGEST,
            records,
        )

    def test_5km_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(5000)
        )

        self.assertEqual(len(records), 7)

        record = records[
            PersonalRecord.Distance.KM5
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            1500000,
        )

        self.assertEqual(
            record.average_pace_seconds,
            300,
        )

    def test_10km_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(10000)
        )

        self.assertEqual(len(records), 8)

        self.assertEqual(
            records[
                PersonalRecord.Distance.KM10
            ].elapsed_time_ms,
            3000000,
        )

    def test_half_marathon(self):
        records = self.get_records(
            self.make_constant_pace_activity(21097.5)
        )

        self.assertEqual(len(records), 9)

        record = records[
            PersonalRecord.Distance.HALF_MARATHON
        ]

        self.assertEqual(
            record.distance_meters,
            Decimal("21097.5"),
        )

        self.assertEqual(
            record.elapsed_time_ms,
            6329250,
        )

    def test_marathon(self):
        records = self.get_records(
            self.make_constant_pace_activity(42195)
        )

        self.assertEqual(len(records), 10)

        record = records[
            PersonalRecord.Distance.MARATHON
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            12658500,
        )

    def test_exact_mile_distance(self):
        records = self.get_records(
            self.make_constant_pace_activity(5000)
        )

        record = records[
            PersonalRecord.Distance.MILE
        ]

        self.assertEqual(
            record.distance_meters,
            Decimal("1609.344"),
        )

        self.assertEqual(
            record.elapsed_time_ms,
            482803,
        )

    def test_ultramarathon_longest_record(self):
        records = self.get_records(
            self.make_constant_pace_activity(
                100000,
                pace=420,
            )
        )

        self.assertEqual(len(records), 10)

        record = records[
            PersonalRecord.Distance.LONGEST
        ]

        self.assertEqual(
            record.distance_meters,
            Decimal("100000.000"),
        )

        self.assertEqual(
            record.elapsed_time_ms,
            42000000,
        )

    def test_short_activity_only_longest(self):
        records = self.get_records(
            self.make_constant_pace_activity(200)
        )

        self.assertEqual(len(records), 1)

        self.assertIn(
            PersonalRecord.Distance.LONGEST,
            records,
        )

    def test_longest_uses_session_distance(self):
        activity = make_activity([
            (0, 0.67),
            (300, 999.5),
        ], total_distance=1000)

        records = self.get_records(activity)

        record = records[
            PersonalRecord.Distance.LONGEST
        ]

        self.assertEqual(
            record.distance_meters,
            Decimal("1000.000"),
        )

    def test_longest_uses_elapsed_time(self):
        activity = make_activity([
            (0, 0),
            (300, 1000),
        ],
            total_elapsed_time=360,
            total_timer_time=300,
        )

        records = self.get_records(activity)

        self.assertEqual(
            records[
                PersonalRecord.Distance.LONGEST
            ].elapsed_time_ms,
            360000,
        )

    def test_achieved_at(self):
        records = self.get_records(
            self.make_constant_pace_activity(1000)
        )

        record = records[
            PersonalRecord.Distance.KM1
        ]

        self.assertEqual(
            record.achieved_at,
            START_TIME + timedelta(seconds=300),
        )

    def test_treadmill_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(
                5000,
                sub_sport="treadmill",
            )
        )

        self.assertIn(
            PersonalRecord.Distance.KM5,
            records,
        )

    def test_trail_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(
                10000,
                sub_sport="trail",
            )
        )

        self.assertIn(
            PersonalRecord.Distance.KM10,
            records,
        )

    def test_indoor_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(
                5000,
                sub_sport="indoor_running",
            )
        )

        self.assertIn(
            PersonalRecord.Distance.KM5,
            records,
        )

    def test_virtual_running_activity(self):
        records = self.get_records(
            self.make_constant_pace_activity(
                5000,
                sub_sport="virtual_activity",
            )
        )

        self.assertIn(
            PersonalRecord.Distance.KM5,
            records,
        )

    def test_record_order(self):
        records = calculate_records(
            self.make_constant_pace_activity(42195)
        )

        self.assertEqual(
            [record.distance_type for record in records],
            list(PersonalRecord.Distance.values),
        )

    def test_no_duplicate_distance_types(self):
        records = calculate_records(
            self.make_constant_pace_activity(42195)
        )

        distance_types = [
            record.distance_type
            for record in records
        ]

        self.assertEqual(
            len(distance_types),
            len(set(distance_types)),
        )

    def test_elapsed_time_includes_internal_pause(self):
        activity = make_activity([
            (0, 0),
            (150, 500),
            (210, 500),
            (360, 1000),
        ], total_timer_time=300)

        records = self.get_records(activity)

        self.assertEqual(
            records[
                PersonalRecord.Distance.KM1
            ].elapsed_time_ms,
            360000,
        )


class GPSAnomalyTests(SimpleTestCase):

    START_TIME = datetime(
        2026, 3, 29, 11, 0, 0,
        tzinfo=timezone.utc,
    )

    def make_activity(self, samples):

        return FitActivity(
            start_time=self.START_TIME,
            sport="running",
            sub_sport="generic",
            total_distance=float(samples[-1][1]),
            total_elapsed_time=float(samples[-1][0]),
            total_timer_time=float(samples[-1][0]),
            points=tuple(
                FitPoint(
                    timestamp=(
                        self.START_TIME
                        + timedelta(seconds=seconds)
                    ),
                    distance=float(distance),
                )
                for seconds, distance in samples
            ),
        )

    def get_records(self, samples):

        activity = self.make_activity(samples)

        return {
            candidate.distance_type: candidate
            for candidate in calculate_records(activity)
        }

    # --------------------------------------------------------
    # SEGMENT SPLITTING
    # --------------------------------------------------------

    def test_normal_activity_not_split(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (200, 800),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 1)
        self.assertEqual(len(segments[0]), 3)

    def test_gps_jump_splits_activity(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 2)
        self.assertEqual(len(segments[0]), 2)
        self.assertEqual(len(segments[1]), 2)

    def test_multiple_gps_jumps(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
            (202, 1700),
            (302, 2100),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 3)

    def test_speed_exactly_at_limit(self):

        activity = self.make_activity([
            (0, 0),
            (36, 500),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 1)

    def test_speed_above_limit(self):

        activity = self.make_activity([
            (0, 0),
            (36, 501),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(segments, [])

    def test_speed_below_limit(self):

        activity = self.make_activity([
            (0, 0),
            (36, 499),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 1)

    def test_pause_does_not_split_activity(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (160, 400),
            (260, 800),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 1)

    def test_distance_jump_without_time_change(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (100, 850),
            (200, 1250),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 2)

    def test_decreasing_distance_splits_activity(self):

        activity = self.make_activity([
            (0, 0),
            (100, 400),
            (101, 100),
            (201, 500),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(len(segments), 2)

    def test_isolated_points_are_discarded(self):

        activity = self.make_activity([
            (0, 0),
            (1, 500),
            (2, 1000),
            (3, 1500),
        ])

        segments = split_valid_segments(activity)

        self.assertEqual(segments, [])

    # --------------------------------------------------------
    # PERSONAL RECORD CALCULATION
    # --------------------------------------------------------

    def test_gps_jump_cannot_create_400m_record(self):

        records = self.get_records([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
        ])

        record = records[
            PersonalRecord.Distance.M400
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            100000,
        )

    def test_record_cannot_cross_gps_jump(self):

        records = self.get_records([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
        ])

        self.assertNotIn(
            PersonalRecord.Distance.M800,
            records,
        )

        self.assertNotIn(
            PersonalRecord.Distance.KM1,
            records,
        )

    def test_best_valid_segment_selected(self):

        records = self.get_records([
            (0, 0),
            (120, 400),
            (121, 850),
            (211, 1250),
        ])

        record = records[
            PersonalRecord.Distance.M400
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            90000,
        )

    def test_record_before_gps_jump_preserved(self):

        records = self.get_records([
            (0, 0),
            (90, 400),
            (91, 850),
            (211, 1250),
        ])

        record = records[
            PersonalRecord.Distance.M400
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            90000,
        )

    def test_record_after_gps_jump_preserved(self):

        records = self.get_records([
            (0, 0),
            (1, 500),
            (101, 900),
        ])

        record = records[
            PersonalRecord.Distance.M400
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            100000,
        )

        self.assertEqual(
            record.achieved_at,
            self.START_TIME + timedelta(seconds=101),
        )

    def test_equal_records_choose_earliest_segment(self):

        records = self.get_records([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
        ])

        record = records[
            PersonalRecord.Distance.M400
        ]

        self.assertEqual(
            record.achieved_at,
            self.START_TIME + timedelta(seconds=100),
        )

    def test_elapsed_time_includes_pause(self):

        records = self.get_records([
            (0, 0),
            (100, 400),
            (160, 400),
            (260, 800),
        ])

        record = records[
            PersonalRecord.Distance.M800
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            260000,
        )

    def test_longest_activity_uses_session_distance(self):

        records = self.get_records([
            (0, 0),
            (100, 400),
            (101, 850),
            (201, 1250),
        ])

        record = records[
            PersonalRecord.Distance.LONGEST
        ]

        self.assertEqual(
            record.distance_meters,
            Decimal("1250.000"),
        )

        self.assertEqual(
            record.elapsed_time_ms,
            201000,
        )

    def test_all_segments_invalid(self):

        records = self.get_records([
            (0, 0),
            (1, 500),
            (2, 1000),
        ])

        self.assertEqual(
            set(records),
            {PersonalRecord.Distance.LONGEST},
        )

    def test_normal_5km_record_unchanged(self):

        records = self.get_records([
            (0, 0),
            (250, 1000),
            (500, 2000),
            (750, 3000),
            (1000, 4000),
            (1250, 5000),
        ])

        record = records[
            PersonalRecord.Distance.KM5
        ]

        self.assertEqual(
            record.elapsed_time_ms,
            1250000,
        )

        self.assertEqual(
            record.average_pace_seconds,
            250,
        )
