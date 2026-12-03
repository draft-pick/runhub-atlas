
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.utils import timezone

from rest_framework import status
from rest_framework.test import APITestCase

from .models import Race, RaceEdition, RaceParticipation


User = get_user_model()


# ============================================================
# BASE API TEST CASE
# ============================================================

class RaceAPIBaseTestCase(APITestCase):

    @classmethod
    def setUpTestData(cls):
        cls.today = timezone.localdate()

        cls.athlete = User.objects.create_user(
            username="athlete",
            password="AtlasTestPassword123!",
        )

        cls.another_athlete = User.objects.create_user(
            username="another_athlete",
            password="AtlasTestPassword123!",
        )

        cls.admin = User.objects.create_superuser(
            username="admin",
            password="AtlasTestPassword123!",
        )

        cls.race = Race.objects.create(
            name="Московский марафон",
            country="Россия",
            city="Москва",
            latitude=Decimal("55.755826"),
            longitude=Decimal("37.617300"),
        )

        cls.edition = RaceEdition.objects.create(
            race=cls.race,
            year=cls.today.year,
        )

        cls.participation = RaceParticipation.objects.create(
            athlete=cls.athlete,
            race=cls.race,
            status="finished",
            date=cls.today - timedelta(days=30),
            distance_meters=Decimal("42195"),
            target_time_seconds=13200,
            finish_time_seconds=13000,
        )

        cls.planned = RaceParticipation.objects.create(
            athlete=cls.athlete,
            race=cls.race,
            status="planned",
            date=cls.today + timedelta(days=30),
            distance_meters=Decimal("10000"),
        )

    def setUp(self):
        self.client.force_authenticate(user=self.athlete)

    def set_privacy(self, **kwargs):
        profile = self.athlete.athlete_profile

        for field, value in kwargs.items():
            setattr(profile, field, value)

        profile.save()


# ============================================================
# AUTHENTICATION
# ============================================================

class RaceAuthenticationTests(RaceAPIBaseTestCase):

    def test_guest_cannot_access_private_endpoints(self):
        self.client.force_authenticate(user=None)

        endpoints = [
            "/api/races/",
            "/api/races/editions/",
            "/api/races/participations/",
            "/api/races/map/",
            "/api/races/upcoming/",
            "/api/races/statistics/",
            "/api/races/statuses/",
        ]

        for url in endpoints:
            with self.subTest(url=url):
                response = self.client.get(url)

                self.assertEqual(
                    response.status_code,
                    status.HTTP_403_FORBIDDEN,
                )


# ============================================================
# CATALOG API
# ============================================================

class RaceCatalogAPITests(RaceAPIBaseTestCase):

    def test_list_races(self):
        response = self.client.get("/api/races/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_search_races(self):
        response = self.client.get(
            "/api/races/",
            {"search": "Московский"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_create_race(self):
        response = self.client.post(
            "/api/races/",
            {
                "name": "Казанский марафон",
                "country": "Россия",
                "city": "Казань",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)

    def test_duplicate_race(self):
        response = self.client.post(
            "/api/races/",
            {
                "name": self.race.name,
                "country": self.race.country,
                "city": self.race.city,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_athlete_cannot_update_race(self):
        response = self.client.patch(
            f"/api/races/{self.race.pk}/",
            {"name": "Updated"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_athlete_cannot_delete_race(self):
        response = self.client.delete(
            f"/api/races/{self.race.pk}/",
        )

        self.assertEqual(response.status_code, 403)

    def test_admin_can_update_race(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            f"/api/races/{self.race.pk}/",
            {"description": "Updated description"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)

    def test_admin_cannot_delete_used_race(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.delete(
            f"/api/races/{self.race.pk}/",
        )

        self.assertEqual(response.status_code, 400)

    def test_admin_can_delete_unused_race(self):
        race = Race.objects.create(
            name="Unused race",
            country="Россия",
            city="Москва",
        )

        self.client.force_authenticate(user=self.admin)

        response = self.client.delete(
            f"/api/races/{race.pk}/",
        )

        self.assertEqual(response.status_code, 204)


# ============================================================
# RACE EDITION API
# ============================================================

class RaceEditionAPITests(RaceAPIBaseTestCase):

    def test_list_editions(self):
        response = self.client.get(
            "/api/races/editions/",
            {"race": self.race.pk},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

    def test_create_edition(self):
        response = self.client.post(
            "/api/races/editions/",
            {
                "race": self.race.pk,
                "year": self.today.year + 1,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)

    def test_duplicate_edition(self):
        response = self.client.post(
            "/api/races/editions/",
            {
                "race": self.race.pk,
                "year": self.edition.year,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_athlete_cannot_update_edition(self):
        response = self.client.patch(
            f"/api/races/editions/{self.edition.pk}/",
            {"year": self.today.year + 1},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_admin_cannot_change_used_edition_year(self):
        RaceParticipation.objects.create(
            athlete=self.athlete,
            race=self.race,
            edition=self.edition,
            status="wishlist",
        )

        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            f"/api/races/editions/{self.edition.pk}/",
            {"year": self.today.year + 1},
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("year", response.data)


# ============================================================
# PARTICIPATION API
# ============================================================

class RaceParticipationAPITests(RaceAPIBaseTestCase):

    def test_list_own_participations(self):
        response = self.client.get(
            "/api/races/participations/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)

    def test_create_wishlist(self):
        response = self.client.post(
            "/api/races/participations/",
            {
                "race": self.race.pk,
                "status": "wishlist",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.data["athlete"],
            self.athlete.pk,
        )

    def test_cannot_assign_another_athlete(self):
        response = self.client.post(
            "/api/races/participations/",
            {
                "race": self.race.pk,
                "status": "wishlist",
                "athlete": self.another_athlete.pk,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(
            response.data["athlete"],
            self.athlete.pk,
        )

    def test_update_own_participation(self):
        response = self.client.patch(
            f"/api/races/participations/{self.participation.pk}/",
            {"comment": "Updated comment"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)

        self.participation.refresh_from_db()

        self.assertEqual(
            self.participation.comment,
            "Updated comment",
        )

    def test_delete_own_participation(self):
        response = self.client.delete(
            f"/api/races/participations/{self.participation.pk}/",
        )

        self.assertEqual(response.status_code, 204)

    def test_cannot_access_another_participation(self):
        self.client.force_authenticate(
            user=self.another_athlete,
        )

        url = (
            f"/api/races/participations/"
            f"{self.participation.pk}/"
        )

        for method in ("get", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url)

                self.assertEqual(response.status_code, 404)

    def test_invalid_distance(self):
        response = self.client.patch(
            f"/api/races/participations/{self.participation.pk}/",
            {"distance_meters": "-100"},
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_planned_requires_date_and_distance(self):
        response = self.client.post(
            "/api/races/participations/",
            {
                "race": self.race.pk,
                "status": "planned",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)

    def test_filter_by_status(self):
        response = self.client.get(
            "/api/races/participations/",
            {"status": "finished"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "finished")

    def test_invalid_status_filter(self):
        response = self.client.get(
            "/api/races/participations/",
            {"status": "unknown"},
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_year_filter(self):
        response = self.client.get(
            "/api/races/participations/",
            {"year": "unknown"},
        )

        self.assertEqual(response.status_code, 400)


# ============================================================
# MAP API
# ============================================================

class RaceMapAPITests(RaceAPIBaseTestCase):

    def test_owner_sees_private_participations(self):
        response = self.client.get("/api/races/map/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)

    def test_private_athlete_hidden_from_map(self):
        self.client.force_authenticate(
            user=self.another_athlete,
        )

        response = self.client.get("/api/races/map/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 0)

    def test_public_past_races_visible_on_map(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
        )

        self.client.force_authenticate(
            user=self.another_athlete,
        )

        response = self.client.get("/api/races/map/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "finished")

    def test_race_without_coordinates_hidden_from_map(self):
        self.race.latitude = None
        self.race.longitude = None
        self.race.save()

        response = self.client.get("/api/races/map/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 0)


# ============================================================
# UPCOMING API
# ============================================================

class UpcomingRaceAPITests(RaceAPIBaseTestCase):

    def test_upcoming_contains_only_future_planned(self):
        RaceParticipation.objects.create(
            athlete=self.athlete,
            race=self.race,
            status="planned",
            date=self.today - timedelta(days=10),
            distance_meters=Decimal("10000"),
        )

        response = self.client.get("/api/races/upcoming/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.planned.pk)

    def test_private_future_races_hidden(self):
        self.client.force_authenticate(
            user=self.another_athlete,
        )

        response = self.client.get("/api/races/upcoming/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 0)

    def test_public_future_races_visible(self):
        self.set_privacy(
            is_public=True,
            show_future_races=True,
        )

        self.client.force_authenticate(
            user=self.another_athlete,
        )

        response = self.client.get("/api/races/upcoming/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)


# ============================================================
# STATISTICS API
# ============================================================

class RaceStatisticsAPITests(RaceAPIBaseTestCase):

    def test_statistics(self):
        response = self.client.get(
            "/api/races/statistics/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["finished_count"], 1)
        self.assertEqual(response.data["planned_count"], 1)
        self.assertEqual(response.data["upcoming_count"], 1)
        self.assertEqual(response.data["marathons_count"], 1)
        self.assertEqual(response.data["countries_count"], 1)
        self.assertEqual(response.data["cities_count"], 1)
        self.assertEqual(
            Decimal(response.data["total_distance_km"]),
            Decimal("42.195"),
        )

    def test_dns_and_dnf_excluded_from_distance(self):
        for race_status in ("dns", "dnf"):
            RaceParticipation.objects.create(
                athlete=self.athlete,
                race=self.race,
                status=race_status,
                date=self.today - timedelta(days=5),
                distance_meters=Decimal("10000"),
            )

        response = self.client.get(
            "/api/races/statistics/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["dns_count"], 1)
        self.assertEqual(response.data["dnf_count"], 1)
        self.assertEqual(
            Decimal(response.data["total_distance_km"]),
            Decimal("42.195"),
        )

    def test_empty_statistics(self):
        self.client.force_authenticate(
            user=self.another_athlete,
        )

        response = self.client.get(
            "/api/races/statistics/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["finished_count"], 0)
        self.assertEqual(
            Decimal(response.data["total_distance_km"]),
            Decimal("0"),
        )


# ============================================================
# PUBLIC PROFILE API
# ============================================================

class PublicRaceAPITests(RaceAPIBaseTestCase):

    def setUp(self):
        self.client.force_authenticate(user=None)

    def test_private_profile_returns_404(self):
        endpoints = [
            "/api/races/public/athlete/",
            "/api/races/public/athlete/map/",
            "/api/races/public/athlete/statistics/",
        ]

        for url in endpoints:
            with self.subTest(url=url):
                response = self.client.get(url)

                self.assertEqual(response.status_code, 404)

    def test_public_profile_with_hidden_races(self):
        self.set_privacy(is_public=True)

        response = self.client.get(
            "/api/races/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 0)

    def test_only_past_races_visible(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "finished")

    def test_only_future_races_visible(self):
        self.set_privacy(
            is_public=True,
            show_future_races=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "planned")

    def test_public_serializer_excludes_private_fields(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)

        private_fields = [
            "comment",
            "bib_number",
            "result_url",
            "target_time_seconds",
            "target_pace_seconds",
            "target_achieved",
            "time_difference_seconds",
        ]

        for field in private_fields:
            with self.subTest(field=field):
                self.assertNotIn(field, response.data[0])

    def test_public_map_respects_privacy(self):
        self.set_privacy(
            is_public=True,
            show_future_races=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/map/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["status"], "planned")

    def test_hidden_statistics_returns_404(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/statistics/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_statistics_excludes_hidden_races(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
            show_statistics=True,
        )

        response = self.client.get(
            "/api/races/public/athlete/statistics/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["finished_count"], 1)
        self.assertEqual(response.data["planned_count"], 0)


# ============================================================
# STATUS API
# ============================================================

class RaceStatusAPITests(RaceAPIBaseTestCase):

    def test_all_statuses(self):
        response = self.client.get(
            "/api/races/statuses/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 5)

        expected = {
            "wishlist": "#F59E0B",
            "planned": "#3B82F6",
            "finished": "#22C55E",
            "dns": "#94A3B8",
            "dnf": "#EF4444",
        }

        actual = {
            item["value"]: item["color"]
            for item in response.data
        }

        self.assertEqual(actual, expected)
