from io import BytesIO
from math import isfinite

import fitdecode
from django.utils import timezone

from records.models import ProcessedActivity

from .fit_parser import (
    FitParserError, extract_fit_from_zip, valid_timestamp,
)


SEMICIRCLES_TO_DEGREES = 180 / (2 ** 31)
MAX_GAP_SECONDS = 300


def coordinate(value, limit):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    degrees = value * SEMICIRCLES_TO_DEGREES
    if not isfinite(degrees) or abs(degrees) > limit:
        return None
    return round(degrees, 6)


def parse_garmin_track(content):
    """Extract GPS independently of distance corrections and record calculation."""
    fit_content = extract_fit_from_zip(content)
    segments = []
    segment = []
    previous_time = None

    def finish_segment():
        nonlocal segment
        if len(segment) >= 2:
            segments.append(segment)
        segment = []

    try:
        with fitdecode.FitReader(BytesIO(fit_content)) as reader:
            for frame in reader:
                if not isinstance(frame, fitdecode.FitDataMessage) or frame.name != "record":
                    continue
                fields = {field.name: field.value for field in frame.fields}
                timestamp = fields.get("timestamp")
                latitude = coordinate(fields.get("position_lat"), 90)
                longitude = coordinate(fields.get("position_long"), 180)
                if latitude is None or longitude is None or not valid_timestamp(timestamp):
                    finish_segment()
                    previous_time = None
                    continue
                if previous_time is not None:
                    gap = (timestamp - previous_time).total_seconds()
                    if gap < 0 or gap > MAX_GAP_SECONDS:
                        finish_segment()
                segment.append([longitude, latitude])
                previous_time = timestamp
    except Exception as exc:
        raise FitParserError("Не удалось прочитать GPS-трек FIT-файла.") from exc
    finish_segment()
    if not segments:
        return None
    return {"type": "MultiLineString", "coordinates": segments}


def save_activity_track(*, athlete, activity_id, track):
    point_count = sum(len(segment) for segment in track["coordinates"]) if track else 0
    activity, _ = ProcessedActivity.objects.get_or_create(
        athlete=athlete, activity_id=activity_id,
        defaults={"records_processed": False},
    )
    activity.track = track
    activity.track_point_count = point_count
    activity.track_checked_at = timezone.now()
    activity.save(update_fields=["track", "track_point_count", "track_checked_at"])
    return activity
