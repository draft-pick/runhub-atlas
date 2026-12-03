
from dataclasses import dataclass

from django.db import transaction

from records.models import (
    PersonalRecord,
    ProcessedActivity,
)

from .record_calculator import RecordCandidate


@dataclass(frozen=True, slots=True)
class RecordUpdateResult:
    activity_id: str
    already_processed: bool = False
    records_created: int = 0
    records_improved: int = 0
    records_unchanged: int = 0

    @property
    def records_updated(self) -> int:
        return (
            self.records_created
            + self.records_improved
        )


@transaction.atomic
def update_personal_records(
    *,
    athlete,
    activity_id: str,
    candidates: list[RecordCandidate],
) -> RecordUpdateResult:
    """
    Сохраняет новые личные рекорды и обновляет
    существующие только при улучшении результата.

    Все изменения выполняются в одной транзакции.
    """

    activity_id = str(activity_id).strip()

    if (
        not activity_id
        or not activity_id.isascii()
        or not activity_id.isdecimal()
        or int(activity_id) <= 0
        or len(activity_id) > 100
    ):
        raise ValueError(
            "Некорректный Garmin Activity ID."
        )

    if athlete.pk is None:
        raise ValueError(
            "Спортсмен не сохранён в базе данных."
        )

    # Проверяем, была ли тренировка обработана ранее.

    _, created = ProcessedActivity.objects.get_or_create(
        athlete=athlete,
        activity_id=activity_id,
    )

    if not created:
        return RecordUpdateResult(
            activity_id=activity_id,
            already_processed=True,
        )

    records_created = 0
    records_improved = 0
    records_unchanged = 0

    distance_types = [
        candidate.distance_type
        for candidate in candidates
    ]

    if len(distance_types) != len(set(distance_types)):
        raise ValueError(
            "Обнаружены дублирующиеся типы рекордов."
        )

    existing_records = {
        record.distance_type: record
        for record in PersonalRecord.objects.filter(
            athlete=athlete,
        )
    }

    for candidate in candidates:

        # Проверяем корректность каждого кандидата.

        candidate_record = PersonalRecord(
            athlete=athlete,
            distance_type=candidate.distance_type,
            distance_meters=candidate.distance_meters,
            elapsed_time_ms=candidate.elapsed_time_ms,
            achieved_at=candidate.achieved_at,
            source_activity_id=activity_id,
        )

        candidate_record.full_clean(
            validate_unique=False,
            validate_constraints=False,
        )

        current = existing_records.get(
            candidate.distance_type
        )

        # ----------------------------------------------------
        # NEW RECORD
        # ----------------------------------------------------

        if current is None:

            candidate_record.save(force_insert=True)

            existing_records[
                candidate.distance_type
            ] = candidate_record

            records_created += 1

            continue

        # ----------------------------------------------------
        # COMPARE RECORD
        # ----------------------------------------------------

        is_better = current.is_better_result(
            distance_meters=candidate.distance_meters,
            elapsed_time_ms=candidate.elapsed_time_ms,
        )

        if not is_better:

            records_unchanged += 1

            continue

        # ----------------------------------------------------
        # IMPROVE RECORD
        # ----------------------------------------------------

        current.distance_meters = (
            candidate.distance_meters
        )

        current.elapsed_time_ms = (
            candidate.elapsed_time_ms
        )

        current.achieved_at = (
            candidate.achieved_at
        )

        current.source_activity_id = activity_id

        current.full_clean()

        current.save(
            update_fields=[
                "distance_meters",
                "elapsed_time_ms",
                "achieved_at",
                "source_activity_id",
                "updated_at",
            ]
        )

        records_improved += 1

    return RecordUpdateResult(
        activity_id=activity_id,
        records_created=records_created,
        records_improved=records_improved,
        records_unchanged=records_unchanged,
    )
