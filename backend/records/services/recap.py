from datetime import datetime
from math import ceil, cos, radians

from django.utils import timezone

from records.models import ProcessedActivity


MAX_ROUTE_POINTS = 192


def simplify(points, tolerance):
    """Iterative Douglas–Peucker; no recursion for long FIT recordings."""
    if len(points) <= 2:
        return points
    keep = {0, len(points) - 1}
    pending = [(0, len(points) - 1)]
    while pending:
        first, last = pending.pop()
        ax, ay = points[first]
        bx, by = points[last]
        dx, dy = bx - ax, by - ay
        length = dx * dx + dy * dy
        farthest, index = tolerance * tolerance, None
        for i in range(first + 1, last):
            px, py = points[i]
            t = max(0, min(1, ((px - ax) * dx + (py - ay) * dy) / length)) if length else 0
            distance = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2
            if distance > farthest:
                farthest, index = distance, i
        if index is not None:
            keep.add(index)
            pending.extend([(first, index), (index, last)])
    return [points[i] for i in sorted(keep)]


def prepare_route(track):
    if not track or track.get("type") != "MultiLineString":
        return None
    segments = [segment for segment in track.get("coordinates", []) if len(segment) >= 2]
    if not segments:
        return None
    # Keep major segments if a recording has excessive GPS interruptions.
    if len(segments) > MAX_ROUTE_POINTS // 2:
        selected = sorted(range(len(segments)), key=lambda i: len(segments[i]), reverse=True)[:MAX_ROUTE_POINTS // 2]
        segments = [segments[i] for i in sorted(selected)]
    reference = segments[0][0][0]
    latitude = sum(point[1] for segment in segments for point in segment) / sum(map(len, segments))
    longitude_scale = max(0.01, cos(radians(latitude)))
    projected = [[[(reference + ((p[0] - reference + 180) % 360 - 180)) * longitude_scale, -p[1]] for p in segment] for segment in segments]
    xs = [p[0] for segment in projected for p in segment]
    ys = [p[1] for segment in projected for p in segment]
    scale = max(max(xs) - min(xs), max(ys) - min(ys))
    if scale <= 0:
        return None
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    normalized = [[[(p[0] - cx) / scale, (p[1] - cy) / scale] for p in segment] for segment in projected]
    # Bound simplification work even for very dense recordings. Preserve segment
    # endpoints and the bounds calculated from the original recording.
    stride = max(1, ceil(sum(map(len, normalized)) / (MAX_ROUTE_POINTS * 8)))
    if stride > 1:
        sampled = []
        for segment in normalized:
            points = segment[::stride]
            if points[-1] != segment[-1]:
                points.append(segment[-1])
            sampled.append(points)
        normalized = sampled
    tolerance = 0.001
    result = normalized
    while sum(map(len, result)) > MAX_ROUTE_POINTS:
        result = [simplify(segment, tolerance) for segment in normalized]
        tolerance *= 1.6
    return [[[round(x, 5), round(y, 5)] for x, y in segment] for segment in result]


def build_recap(*, athlete, period, year, month=None):
    now = timezone.now()
    start = timezone.make_aware(datetime(year, month if period == "month" else 1, 1))
    if period == "year":
        end = timezone.make_aware(datetime(year + 1, 1, 1))
    elif month == 12:
        end = timezone.make_aware(datetime(year + 1, 1, 1))
    else:
        end = timezone.make_aware(datetime(year, month + 1, 1))
    activities = ProcessedActivity.objects.filter(
        athlete=athlete, started_at__gte=start, started_at__lt=end,
        started_at__lte=now, distance_meters__isnull=False,
    ).order_by("started_at", "pk")
    items, total, pending, with_routes = [], 0, 0, 0
    for activity in activities.iterator(chunk_size=10):
        route = prepare_route(activity.track)
        items.append({
            "id": activity.activity_id,
            "date": activity.started_at.isoformat(),
            "distance_meters": str(activity.distance_meters),
            "route": route,
        })
        total += activity.distance_meters
        pending += activity.track_checked_at is None
        with_routes += route is not None
    years = ProcessedActivity.objects.filter(
        athlete=athlete, started_at__lte=now,
    ).dates("started_at", "year", order="DESC")
    return {
        "period": period, "year": year, "month": month if period == "month" else None,
        "timezone": timezone.get_current_timezone_name(),
        "total_distance_meters": str(total), "activity_count": len(items),
        "route_count": with_routes, "pending_tracks": pending,
        "available_years": [value.year for value in years],
        "activities": items,
    }
