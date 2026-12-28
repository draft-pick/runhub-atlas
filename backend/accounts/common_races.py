from collections import defaultdict

from django.db.models import Exists, OuterRef

from races.models import RaceParticipation
from races.views import public_visibility_filter


def common_races_by_athlete(user, athlete_ids):
    result = defaultdict(list)
    if not user or not user.is_authenticated:
        return result

    own_races = RaceParticipation.objects.filter(
        athlete=user,
        race_id=OuterRef("race_id"),
        date=OuterRef("date"),
        distance_meters=OuterRef("distance_meters"),
    )
    matches = (
        RaceParticipation.objects.filter(
            athlete_id__in=athlete_ids,
            date__isnull=False,
            distance_meters__isnull=False,
        )
        .exclude(athlete=user)
        .filter(public_visibility_filter())
        .filter(Exists(own_races))
        .order_by("date", "race__name")
        .values("athlete_id", "race_id", "race__name", "date", "distance_meters")
        .distinct()
    )
    for match in matches:
        result[match["athlete_id"]].append({
            "race_id": match["race_id"],
            "name": match["race__name"],
            "date": match["date"].isoformat(),
            "distance_meters": str(match["distance_meters"]),
        })
    return result
