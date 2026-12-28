from datetime import datetime, timezone
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase

from records.models import ProcessedActivity
from records.services.recap import MAX_ROUTE_POINTS, prepare_route


class RecapTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="recap")
        self.client.force_authenticate(self.user)
        self.url = "/api/records/recap/"
        self.index = 0

    def run_activity(self, date, distance=1000, track=None, athlete=None, checked=True):
        self.index += 1
        return ProcessedActivity.objects.create(
            athlete=athlete or self.user, activity_id=str(self.index),
            started_at=datetime.fromisoformat(date), distance_meters=distance,
            track=track, track_checked_at=datetime.now(timezone.utc) if checked else None,
        )

    @patch("records.services.recap.timezone.now", return_value=datetime(2026, 12, 28, 12, tzinfo=timezone.utc))
    def test_month_boundaries_totals_order_and_privacy(self, mocked):
        track = {"type": "MultiLineString", "coordinates": [[[37.6, 55.7], [37.61, 55.72], [37.63, 55.73]]]}
        self.run_activity("2026-11-30T20:59:59+00:00", 999)
        self.run_activity("2026-12-02T10:00:00+00:00", 2000, checked=False)
        first = self.run_activity("2026-11-30T21:00:00+00:00", 1000, track)
        self.run_activity("2026-12-29T00:00:00+00:00", 999)  # Future.
        other = get_user_model().objects.create_user(username="recap-other")
        self.run_activity("2026-12-03T10:00:00+00:00", 999, athlete=other)
        response = self.client.get(self.url, {"period": "month", "year": 2026, "month": 12})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response.data["activity_count"], 2)
        self.assertEqual(Decimal(response.data["total_distance_meters"]), 3000)
        self.assertEqual(response.data["route_count"], 1)
        self.assertEqual(response.data["pending_tracks"], 1)
        self.assertEqual(response.data["activities"][0]["id"], first.activity_id)
        route = response.data["activities"][0]["route"]
        self.assertTrue(all(-0.5 <= coordinate <= 0.5 for segment in route for point in segment for coordinate in point))
        self.assertNotIn("track", response.data["activities"][0])

    def test_validation_and_empty_period(self):
        for query in [{"period": "day"}, {"period": "month"}, {"period": "month", "month": 13}, {"year": 9999}]:
            self.assertEqual(self.client.get(self.url, query).status_code, 400)
        response = self.client.get(self.url, {"period": "year", "year": 2025})
        self.assertEqual(response.data["activity_count"], 0)
        self.assertEqual(response.data["activities"], [])

    def test_requires_authentication(self):
        self.client.force_authenticate(None)
        self.assertIn(self.client.get(self.url).status_code, [401, 403])

    def test_route_complexity_is_bounded_and_original_unchanged(self):
        import math
        points = [[37 + i / 10000, 55 + math.sin(i / 10) / 100] for i in range(10000)]
        route = prepare_route({"type": "MultiLineString", "coordinates": [points]})
        self.assertLessEqual(sum(map(len, route)), MAX_ROUTE_POINTS)
        self.assertEqual(len(points), 10000)
        self.assertEqual(len(route[0][0]), 2)

    def test_zero_area_and_missing_routes(self):
        self.assertIsNone(prepare_route(None))
        self.assertIsNone(prepare_route({"type": "MultiLineString", "coordinates": [[[1, 1], [1, 1]]]}))
