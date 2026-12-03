
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
from math import isfinite

from records.models import PersonalRecord

from .fit_parser import FitActivity


DISTANCE_EPSILON = 0.000001

MAX_RUNNING_SPEED_KMH = 50.0


@dataclass(frozen=True, slots=True)
class RecordCandidate:
    distance_type: str
    distance_meters: Decimal
    elapsed_time_ms: int
    achieved_at: datetime

    @property
    def elapsed_time_seconds(self) -> float:
        return self.elapsed_time_ms / 1000

    @property
    def average_pace_seconds(self) -> int:
        return round(
            Decimal(self.elapsed_time_ms)
            / self.distance_meters
        )


@dataclass(frozen=True, slots=True)
class DistancePoint:
    distance: float
    first_time: float
    last_time: float


# ============================================================
# NORMALIZATION
# ============================================================

def split_valid_segments(
    activity: FitActivity,
) -> list[tuple]:
    """
    Разделяет тренировку на непрерывные участки,
    исключая аномальные скачки дистанции.
    """

    if not activity.points:
        return []

    segments = []
    current_segment = [activity.points[0]]

    for previous, current in zip(
        activity.points,
        activity.points[1:],
    ):
        elapsed = (
            current.timestamp - previous.timestamp
        ).total_seconds()

        distance = (
            current.distance - previous.distance
        )

        is_anomaly = (
            elapsed < 0
            or distance < 0
            or (elapsed == 0 and distance > 0)
            or (
                elapsed > 0
                and distance / elapsed * 3.6
                > MAX_RUNNING_SPEED_KMH
            )
        )

        if is_anomaly:

            if len(current_segment) >= 2:
                segments.append(tuple(current_segment))

            current_segment = [current]

        else:

            current_segment.append(current)

    if len(current_segment) >= 2:
        segments.append(tuple(current_segment))

    return segments


def normalize_points(
    activity: FitActivity,
) -> list[DistancePoint]:
    """
    Преобразует временные метки в секунды
    относительно начала тренировки.

    Для одинаковой дистанции сохраняет первое
    и последнее время достижения этой дистанции.
    """

    points: list[DistancePoint] = []

    for point in activity.points:

        elapsed = (
            point.timestamp - activity.start_time
        ).total_seconds()

        distance = point.distance

        if (
            not isfinite(elapsed)
            or not isfinite(distance)
            or elapsed < 0
            or distance < 0
        ):
            raise ValueError(
                "Некорректная точка тренировки."
            )

        if points:

            previous = points[-1]

            if (
                distance < previous.distance
                or elapsed < previous.last_time
            ):
                raise ValueError(
                    "Нарушена последовательность точек."
                )

            if distance == previous.distance:

                points[-1] = DistancePoint(
                    distance=distance,
                    first_time=previous.first_time,
                    last_time=elapsed,
                )

                continue

        points.append(
            DistancePoint(
                distance=distance,
                first_time=elapsed,
                last_time=elapsed,
            )
        )

    return points


# ============================================================
# INTERPOLATION
# ============================================================

def interpolate_time(
    left: DistancePoint,
    right: DistancePoint,
    distance: float,
) -> float:
    """
    Интерполирует время достижения дистанции
    между двумя соседними точками.
    """

    if right.distance <= left.distance:
        raise ValueError(
            "Некорректный интервал дистанции."
        )

    ratio = (
        (distance - left.distance)
        / (right.distance - left.distance)
    )

    ratio = max(0.0, min(1.0, ratio))

    return left.last_time + ratio * (
        right.first_time - left.last_time
    )


# ============================================================
# FASTEST CONTINUOUS SEGMENT
# ============================================================

def find_fastest_segment(
    points: list[DistancePoint],
    target_distance: float,
) -> tuple[float, float] | None:
    """
    Возвращает начало и конец самого быстрого
    непрерывного отрезка заданной дистанции.

    Проверяет окна с фиксированной начальной
    и фиксированной конечной точкой.

    Сложность: O(n).
    """

    if len(points) < 2:
        return None

    if (
        not isfinite(target_distance)
        or target_distance <= 0
    ):
        raise ValueError(
            "Некорректная целевая дистанция."
        )

    available_distance = (
        points[-1].distance
        - points[0].distance
    )

    if available_distance + DISTANCE_EPSILON < target_distance:
        return None

    best_start = None
    best_end = None
    best_duration = float("inf")

    def consider(start: float, end: float):
        nonlocal best_start
        nonlocal best_end
        nonlocal best_duration

        duration = end - start

        if duration <= 0:
            return

        if (
            duration < best_duration
            or (
                duration == best_duration
                and (
                    best_start is None
                    or start < best_start
                )
            )
        ):
            best_start = start
            best_end = end
            best_duration = duration

    # --------------------------------------------------------
    # PASS 1
    # Начало окна совпадает с измеренной точкой.
    # Конец при необходимости интерполируется.
    # --------------------------------------------------------

    right_index = 1

    for left_index, left in enumerate(points):

        target = left.distance + target_distance

        if target > points[-1].distance + DISTANCE_EPSILON:
            break

        right_index = max(
            right_index,
            left_index + 1,
        )

        while (
            right_index < len(points)
            and points[right_index].distance
            < target - DISTANCE_EPSILON
        ):
            right_index += 1

        if right_index >= len(points):
            break

        right = points[right_index]

        if abs(right.distance - target) <= DISTANCE_EPSILON:

            end_time = right.first_time

        else:

            end_time = interpolate_time(
                points[right_index - 1],
                right,
                target,
            )

        consider(
            left.last_time,
            end_time,
        )

    # --------------------------------------------------------
    # PASS 2
    # Конец окна совпадает с измеренной точкой.
    # Начало при необходимости интерполируется.
    # --------------------------------------------------------

    left_index = 0

    for right_index, right in enumerate(points):

        target = right.distance - target_distance

        if target < points[0].distance - DISTANCE_EPSILON:
            continue

        while (
            left_index + 1 < right_index
            and points[left_index + 1].distance
            <= target + DISTANCE_EPSILON
        ):
            left_index += 1

        left = points[left_index]

        if abs(left.distance - target) <= DISTANCE_EPSILON:

            start_time = left.last_time

        else:

            if left_index + 1 >= len(points):
                continue

            start_time = interpolate_time(
                left,
                points[left_index + 1],
                target,
            )

        consider(
            start_time,
            right.first_time,
        )

    if best_start is None or best_end is None:
        return None

    return best_start, best_end


# ============================================================
# CONVERSION
# ============================================================

def seconds_to_ms(seconds: float) -> int:

    return int(
        (Decimal(str(seconds)) * Decimal("1000"))
        .quantize(
            Decimal("1"),
            rounding=ROUND_HALF_UP,
        )
    )


def normalize_distance(distance: float) -> Decimal:

    return Decimal(str(distance)).quantize(
        Decimal("0.001"),
        rounding=ROUND_HALF_UP,
    )


# ============================================================
# RECORD CALCULATOR
# ============================================================


def calculate_records(
    activity: FitActivity,
) -> list[RecordCandidate]:

    best_candidates: dict[str, RecordCandidate] = {}

    valid_segments = split_valid_segments(activity)

    for segment in valid_segments:

        segment_activity = FitActivity(
            start_time=activity.start_time,
            sport=activity.sport,
            sub_sport=activity.sub_sport,
            total_distance=activity.total_distance,
            total_elapsed_time=activity.total_elapsed_time,
            total_timer_time=activity.total_timer_time,
            points=segment,
        )

        points = normalize_points(segment_activity)

        if len(points) < 2:
            continue

        for distance_type, distance in (
            PersonalRecord.DISTANCE_METERS.items()
        ):

            fastest_segment = find_fastest_segment(
                points,
                float(distance),
            )

            if fastest_segment is None:
                continue

            start_time, end_time = fastest_segment

            elapsed_time_ms = seconds_to_ms(
                end_time - start_time
            )

            if elapsed_time_ms <= 0:
                continue

            candidate = RecordCandidate(
                distance_type=distance_type,
                distance_meters=distance,
                elapsed_time_ms=elapsed_time_ms,
                achieved_at=(
                    activity.start_time
                    + timedelta(seconds=end_time)
                ),
            )

            current_best = best_candidates.get(
                distance_type
            )

            if (
                current_best is None
                or candidate.elapsed_time_ms
                < current_best.elapsed_time_ms
                or (
                    candidate.elapsed_time_ms
                    == current_best.elapsed_time_ms
                    and candidate.achieved_at
                    < current_best.achieved_at
                )
            ):

                best_candidates[distance_type] = candidate

    # Самая длинная тренировка определяется
    # по итоговым данным сессии Garmin.

    longest_distance = normalize_distance(
        activity.total_distance
    )

    longest_time_ms = seconds_to_ms(
        activity.total_elapsed_time
    )

    if longest_distance > 0 and longest_time_ms > 0:

        best_candidates[
            PersonalRecord.Distance.LONGEST
        ] = RecordCandidate(
            distance_type=PersonalRecord.Distance.LONGEST,
            distance_meters=longest_distance,
            elapsed_time_ms=longest_time_ms,
            achieved_at=(
                activity.start_time
                + timedelta(
                    seconds=activity.total_elapsed_time
                )
            ),
        )

    return sorted(
        best_candidates.values(),
        key=lambda candidate: (
            PersonalRecord.DISTANCE_ORDER.get(
                candidate.distance_type,
                999,
            )
        ),
    )
