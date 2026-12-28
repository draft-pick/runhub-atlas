from datetime import timezone as datetime_timezone
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from django.utils.dateparse import parse_datetime


def activity_summary(activity):
    """Use Garmin's activity total even when its FIT cannot produce records."""
    distance = activity.get("distance")
    started_at = activity.get("startTimeGMT")
    if isinstance(distance, bool) or not isinstance(started_at, str):
        return None
    try:
        distance = Decimal(str(distance))
        started_at = parse_datetime(started_at)
        if not distance.is_finite() or distance < 0 or distance >= Decimal("1000000000"):
            return None
        if started_at is None:
            return None
        if timezone.is_naive(started_at):
            started_at = timezone.make_aware(started_at, datetime_timezone.utc)
        return {
            "distance_meters": distance.quantize(Decimal("0.001")),
            "started_at": started_at,
            "summary_synced_at": timezone.now(),
        }
    except (InvalidOperation, ValueError, TypeError, OverflowError):
        return None
