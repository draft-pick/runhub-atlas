from datetime import datetime, timedelta, timezone
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import MagicMock, Mock, patch
from zipfile import ZipFile

import fitdecode
from django.contrib.auth import get_user_model
from django.test import SimpleTestCase
from rest_framework.test import APITestCase

from records.models import GarminSyncState, ProcessedActivity
from records.services.activity_tracks import parse_garmin_track
from records.services.fit_parser import FitParserError
from records.services.garmin_sync import GarminSyncResult, process_verified_activities


START = datetime(2026, 12, 28, 12, tzinfo=timezone.utc)
TRACK = {"type": "MultiLineString", "coordinates": [[[37.6, 55.7], [37.61, 55.71]]]}


def archive():
    output = BytesIO()
    with ZipFile(output, "w") as zipped:
        zipped.writestr("activity.fit", b"test FIT")
    return output.getvalue()


def record(seconds, latitude=55.7, longitude=37.6, distance=0):
    message = Mock(spec=fitdecode.FitDataMessage)
    message.name = "record"
    values = {
        "timestamp": START + timedelta(seconds=seconds),
        "distance": distance,
        "position_lat": round(latitude * (2 ** 31) / 180) if latitude is not None else None,
        "position_long": round(longitude * (2 ** 31) / 180) if longitude is not None else None,
    }
    message.fields = [SimpleNamespace(name=name, value=value) for name, value in values.items()]
    return message


class TrackParserTests(SimpleTestCase):
    def parse(self, frames):
        reader = MagicMock()
        reader.__enter__.return_value = iter(frames)
        with patch("records.services.activity_tracks.fitdecode.FitReader", return_value=reader):
            return parse_garmin_track(archive())

    def test_semicircles_converted_to_geojson_longitude_latitude(self):
        track = self.parse([record(0), record(1, 55.71, 37.61)])
        self.assertEqual(track, TRACK)

    def test_distance_resets_do_not_discard_route(self):
        self.assertEqual(self.parse([record(0, distance=100), record(1, 55.71, 37.61, distance=0)]), TRACK)

    def test_gps_gaps_and_time_gaps_split_route(self):
        frames = [record(0), record(1), record(2, latitude=None), record(3), record(4), record(400), record(401)]
        track = self.parse(frames)
        self.assertEqual([len(segment) for segment in track["coordinates"]], [2, 2, 2])

    def test_invalid_coordinate_not_connected_to_other_points(self):
        self.assertIsNone(self.parse([record(0), record(1, latitude=100), record(2)]))

    def test_no_gps_or_single_point_has_no_track(self):
        self.assertIsNone(self.parse([record(0, latitude=None), record(1, longitude=None)]))
        self.assertIsNone(self.parse([record(0)]))

    def test_invalid_zip_is_retryable_parse_error(self):
        with self.assertRaises(FitParserError):
            parse_garmin_track(b"not a zip")


class TrackSyncTests(APITestCase):
    def setUp(self):
        self.athlete = get_user_model().objects.create_user(username="track-sync")
        self.state = GarminSyncState.objects.create(athlete=self.athlete)

    def sync(self, client):
        process_verified_activities(
            client=client, athlete=self.athlete, state=self.state,
            result=GarminSyncResult(), activity_ids=["1001"],
        )

    def test_route_survives_record_parser_error(self):
        with patch("records.services.garmin_sync.parse_garmin_track", return_value=TRACK), patch(
            "records.services.garmin_sync.parse_garmin_zip", side_effect=FitParserError("Distance reset"),
        ):
            self.sync(Mock())
        stored = ProcessedActivity.objects.get(athlete=self.athlete, activity_id="1001")
        self.assertEqual(stored.track, TRACK)
        self.assertEqual(stored.track_point_count, 2)
        self.assertIsNotNone(stored.track_checked_at)
        self.assertFalse(stored.records_processed)

    def test_old_activity_downloaded_once_without_recalculating_records(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete, activity_id="1001", started_at=START, distance_meters=5000,
        )
        client = Mock()
        with patch("records.services.garmin_sync.parse_garmin_track", return_value=TRACK), patch(
            "records.services.garmin_sync.parse_garmin_zip",
        ) as record_parser:
            self.sync(client)
            self.sync(client)
        client.download_activity.assert_called_once_with("1001")
        record_parser.assert_not_called()
        self.assertEqual(ProcessedActivity.objects.count(), 1)

    def test_indoor_activity_checked_once_even_without_track(self):
        ProcessedActivity.objects.create(
            athlete=self.athlete, activity_id="1001", started_at=START, distance_meters=5000,
        )
        client = Mock()
        with patch("records.services.garmin_sync.parse_garmin_track", return_value=None):
            self.sync(client)
            self.sync(client)
        client.download_activity.assert_called_once_with("1001")
        stored = ProcessedActivity.objects.get(activity_id="1001")
        self.assertIsNone(stored.track)
        self.assertIsNotNone(stored.track_checked_at)


class TrackAPITests(APITestCase):
    def setUp(self):
        self.owner = get_user_model().objects.create_user(username="track-owner")
        self.other = get_user_model().objects.create_user(username="track-other")
        self.activity = ProcessedActivity.objects.create(
            athlete=self.owner, activity_id="1001", started_at=START,
            track=TRACK, track_point_count=2, track_checked_at=START,
        )
        self.url = "/api/records/activities/1001/track/"

    def test_owner_can_read_own_geojson(self):
        self.client.force_authenticate(self.owner)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["track"], TRACK)
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_another_athlete_cannot_read_route(self):
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_guest_cannot_read_route_or_activity_list(self):
        self.assertIn(self.client.get(self.url).status_code, [401, 403])
        self.assertIn(self.client.get("/api/records/activities/").status_code, [401, 403])

    def test_list_only_includes_own_metadata_without_route_payload(self):
        self.client.force_authenticate(self.owner)
        ProcessedActivity.objects.create(athlete=self.other, activity_id="1002")
        response = self.client.get("/api/records/activities/?limit=1")
        self.assertEqual(response.data["count"], 1)
        activity = response.data["results"][0]
        self.assertTrue(activity["has_track"])
        self.assertEqual(activity["activity_id"], "1001")
        self.assertNotIn("track", activity)

    def test_missing_track_is_distinct_from_missing_activity(self):
        self.client.force_authenticate(self.owner)
        ProcessedActivity.objects.create(athlete=self.owner, activity_id="1002", track_checked_at=START)
        response = self.client.get("/api/records/activities/1002/track/")
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["track"])
        self.assertIsNotNone(response.data["track_checked_at"])
        self.assertEqual(self.client.get("/api/records/activities/unknown/track/").status_code, 404)
