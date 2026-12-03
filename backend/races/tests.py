
from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase

from .models import Race, RaceEdition, RaceParticipation


User = get_user_model()


# ============================================================
# BASE TEST CASE
# ============================================================

class RaceBaseTestCase(TestCase):

    @classmethod
    def setUpTestData(cls):
        cls.athlete = User.objects.create_user(
            username="test_athlete",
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
            year=2026,
            date=date(2026, 9, 27),
        )

    def create_participation(self, **kwargs):
        data = {
            "athlete": self.athlete,
            "race": self.race,
            "edition": self.edition,
            "status": RaceParticipation.Status.FINISHED,
            "date": date(2026, 9, 27),
            "distance_meters": Decimal("42195"),
            "target_time_seconds": 13200,
            "finish_time_seconds": 13000,
        }

        data.update(kwargs)

        return RaceParticipation.objects.create(**data)


# ============================================================
# RACE MODEL
# ============================================================

class RaceModelTests(RaceBaseTestCase):

    def test_race_creation(self):
        self.race.full_clean()

        self.assertEqual(
            str(self.race),
            "Московский марафон",
        )

    def test_coordinates_must_be_paired(self):
        self.race.longitude = None

        with self.assertRaises(ValidationError):
            self.race.full_clean()

    def test_invalid_latitude(self):
        self.race.latitude = Decimal("91")

        with self.assertRaises(ValidationError):
            self.race.full_clean()

    def test_invalid_longitude(self):
        self.race.longitude = Decimal("181")

        with self.assertRaises(ValidationError):
            self.race.full_clean()

    def test_race_without_coordinates(self):
        self.race.latitude = None
        self.race.longitude = None

        self.race.full_clean()

    def test_duplicate_race(self):
        duplicate = Race(
            name=self.race.name,
            country=self.race.country,
            city=self.race.city,
        )

        with self.assertRaises(ValidationError):
            duplicate.full_clean()


# ============================================================
# RACE EDITION MODEL
# ============================================================

class RaceEditionModelTests(RaceBaseTestCase):

    def test_edition_creation(self):
        self.edition.full_clean()

        self.assertEqual(self.edition.year, 2026)

    def test_date_must_match_year(self):
        self.edition.date = date(2027, 9, 27)

        with self.assertRaises(ValidationError):
            self.edition.full_clean()

    def test_inherited_coordinates(self):
        self.assertEqual(
            self.edition.effective_latitude,
            self.race.latitude,
        )

        self.assertEqual(
            self.edition.effective_longitude,
            self.race.longitude,
        )

    def test_custom_coordinates(self):
        self.edition.latitude = Decimal("55.700000")
        self.edition.longitude = Decimal("37.500000")

        self.edition.full_clean()

        self.assertEqual(
            self.edition.effective_latitude,
            Decimal("55.700000"),
        )

        self.assertEqual(
            self.edition.effective_longitude,
            Decimal("37.500000"),
        )

    def test_duplicate_edition(self):
        duplicate = RaceEdition(
            race=self.race,
            year=2026,
        )

        with self.assertRaises(ValidationError):
            duplicate.full_clean()

    def test_year_change_without_participations(self):
        self.edition.year = 2027
        self.edition.date = date(2027, 9, 27)

        self.edition.full_clean()

    def test_year_change_with_participations(self):
        self.create_participation()

        self.edition.year = 2027
        self.edition.date = date(2027, 9, 27)

        with self.assertRaises(ValidationError) as context:
            self.edition.full_clean()

        self.assertIn(
            "year",
            context.exception.message_dict,
        )

    def test_race_change_with_participations(self):
        self.create_participation()

        another_race = Race.objects.create(
            name="Казанский марафон",
            country="Россия",
            city="Казань",
        )

        self.edition.race = another_race

        with self.assertRaises(ValidationError) as context:
            self.edition.full_clean()

        self.assertIn(
            "race",
            context.exception.message_dict,
        )

    def test_date_change_with_participations(self):
        self.create_participation()

        self.edition.date = date(2026, 10, 4)

        self.edition.full_clean()


# ============================================================
# RACE PARTICIPATION MODEL
# ============================================================

class RaceParticipationModelTests(RaceBaseTestCase):

    def test_finished_participation(self):
        participation = self.create_participation()

        participation.full_clean()

        self.assertTrue(participation.is_finished)

    def test_wishlist_without_date_and_distance(self):
        participation = RaceParticipation(
            athlete=self.athlete,
            race=self.race,
            status=RaceParticipation.Status.WISHLIST,
        )

        participation.full_clean()

    def test_planned_requires_date(self):
        participation = RaceParticipation(
            athlete=self.athlete,
            race=self.race,
            status=RaceParticipation.Status.PLANNED,
            distance_meters=Decimal("10000"),
        )

        with self.assertRaises(ValidationError) as context:
            participation.full_clean()

        self.assertIn(
            "date",
            context.exception.message_dict,
        )

    def test_planned_requires_distance(self):
        participation = RaceParticipation(
            athlete=self.athlete,
            race=self.race,
            status=RaceParticipation.Status.PLANNED,
            date=date(2026, 9, 27),
        )

        with self.assertRaises(ValidationError) as context:
            participation.full_clean()

        self.assertIn(
            "distance_meters",
            context.exception.message_dict,
        )

    def test_negative_distance(self):
        participation = self.create_participation()

        participation.distance_meters = Decimal("-100")

        with self.assertRaises(ValidationError):
            participation.full_clean()

    def test_finish_time_only_for_finished(self):
        participation = self.create_participation()

        participation.status = RaceParticipation.Status.PLANNED

        with self.assertRaises(ValidationError) as context:
            participation.full_clean()

        self.assertIn(
            "finish_time_seconds",
            context.exception.message_dict,
        )

    def test_edition_must_match_race(self):
        participation = self.create_participation()

        another_race = Race.objects.create(
            name="Казанский марафон",
            country="Россия",
            city="Казань",
        )

        participation.race = another_race

        with self.assertRaises(ValidationError) as context:
            participation.full_clean()

        self.assertIn(
            "edition",
            context.exception.message_dict,
        )

    def test_participation_date_must_match_edition(self):
        participation = self.create_participation()

        participation.date = date(2027, 9, 27)

        with self.assertRaises(ValidationError) as context:
            participation.full_clean()

        self.assertIn(
            "date",
            context.exception.message_dict,
        )

    def test_distance_km(self):
        participation = self.create_participation()

        self.assertEqual(
            participation.distance_km,
            Decimal("42.195"),
        )

    def test_average_pace(self):
        participation = self.create_participation()

        self.assertEqual(
            participation.average_pace_seconds,
            308,
        )

    def test_target_pace(self):
        participation = self.create_participation()

        self.assertEqual(
            participation.target_pace_seconds,
            313,
        )

    def test_time_difference(self):
        participation = self.create_participation()

        self.assertEqual(
            participation.time_difference_seconds,
            -200,
        )

    def test_target_achieved(self):
        participation = self.create_participation()

        self.assertTrue(participation.target_achieved)

    def test_target_not_achieved(self):
        participation = self.create_participation(
            finish_time_seconds=14000,
        )

        self.assertFalse(participation.target_achieved)

    def test_target_achieved_exactly(self):
        participation = self.create_participation(
            finish_time_seconds=13200,
        )

        self.assertTrue(participation.target_achieved)

    def test_target_without_finish_time(self):
        participation = self.create_participation(
            finish_time_seconds=None,
        )

        self.assertIsNone(participation.target_achieved)

    def test_inherited_coordinates(self):
        participation = self.create_participation()

        self.assertEqual(
            participation.latitude,
            self.race.latitude,
        )

        self.assertEqual(
            participation.longitude,
            self.race.longitude,
        )

    def test_status_colors(self):
        expected_colors = {
            "wishlist": "#F59E0B",
            "planned": "#3B82F6",
            "finished": "#22C55E",
            "dns": "#94A3B8",
            "dnf": "#EF4444",
        }

        participation = self.create_participation()

        for status, color in expected_colors.items():
            with self.subTest(status=status):
                participation.status = status

                self.assertEqual(
                    participation.status_color,
                    color,
                )
