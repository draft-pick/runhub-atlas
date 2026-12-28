
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import TestCase

from rest_framework.test import APITestCase, APIClient

from .models import AthleteProfile


User = get_user_model()

PASSWORD = "AtlasTestPassword123!"
NEW_PASSWORD = "AtlasNewPassword456!"


# ============================================================
# USER AND PROFILE MODELS
# ============================================================

class AccountModelTests(TestCase):

    def test_profile_created_automatically(self):
        user = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
        )

        self.assertTrue(
            AthleteProfile.objects.filter(user=user).exists()
        )

    def test_profile_created_for_superuser(self):
        user = User.objects.create_superuser(
            username="admin",
            password=PASSWORD,
        )

        self.assertTrue(
            AthleteProfile.objects.filter(user=user).exists()
        )

    def test_profile_private_by_default(self):
        user = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
        )

        profile = user.athlete_profile

        fields = [
            "is_public",
            "show_past_races",
            "show_future_races",
            "show_records",
            "show_statistics",
        ]

        for field in fields:
            with self.subTest(field=field):
                self.assertFalse(getattr(profile, field))

    def test_user_update_does_not_duplicate_profile(self):
        user = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
        )

        user.first_name = "Андрей"
        user.save()

        self.assertEqual(
            AthleteProfile.objects.filter(user=user).count(),
            1,
        )

    def test_profile_deleted_with_user(self):
        user = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
        )

        profile_id = user.athlete_profile.pk

        user.delete()

        self.assertFalse(
            AthleteProfile.objects.filter(pk=profile_id).exists()
        )

    def test_password_is_hashed(self):
        user = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
        )

        self.assertNotEqual(user.password, PASSWORD)
        self.assertTrue(user.check_password(PASSWORD))


# ============================================================
# BASE API TEST CASE
# ============================================================

class AccountAPIBaseTestCase(APITestCase):

    @classmethod
    def setUpTestData(cls):
        cls.athlete = User.objects.create_user(
            username="athlete",
            password=PASSWORD,
            first_name="Андрей",
            last_name="Тестовый",
            email="athlete@example.com",
        )

        cls.another_athlete = User.objects.create_user(
            username="another_athlete",
            password=PASSWORD,
        )

    def setUp(self):
        self.client = APIClient(enforce_csrf_checks=True)

    def get_csrf_token(self):
        response = self.client.get("/api/accounts/csrf/")

        self.assertEqual(response.status_code, 200)

        return response.data["csrfToken"]

    def login_athlete(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": self.athlete.username,
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)

        return response.data["csrfToken"]

    def change_password(self, token, **kwargs):
        data = {
            "current_password": PASSWORD,
            "new_password": NEW_PASSWORD,
            "confirm_password": NEW_PASSWORD,
        }

        data.update(kwargs)

        return self.client.post(
            "/api/accounts/password/change/",
            data,
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

    def set_privacy(self, **kwargs):
        profile = self.athlete.athlete_profile

        for field, value in kwargs.items():
            setattr(profile, field, value)

        profile.save()


# ============================================================
# CSRF
# ============================================================

class CSRFAPITests(AccountAPIBaseTestCase):

    def test_guest_can_get_csrf_token(self):
        response = self.client.get("/api/accounts/csrf/")

        self.assertEqual(response.status_code, 200)
        self.assertIn("csrfToken", response.data)
        self.assertTrue(response.data["csrfToken"])

    def test_csrf_cookie_created(self):
        self.client.get("/api/accounts/csrf/")

        self.assertIn(
            settings.CSRF_COOKIE_NAME,
            self.client.cookies,
        )

    def test_login_without_csrf_rejected(self):
        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": PASSWORD,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_login_with_invalid_csrf_rejected(self):
        self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN="invalid-token",
        )

        self.assertEqual(response.status_code, 403)

    def test_csrf_secret_rotated_after_login(self):
        self.get_csrf_token()

        old_secret = self.client.cookies[
            settings.CSRF_COOKIE_NAME
        ].value

        self.login_athlete()

        new_secret = self.client.cookies[
            settings.CSRF_COOKIE_NAME
        ].value

        self.assertNotEqual(old_secret, new_secret)


# ============================================================
# AUTHENTICATION
# ============================================================

class AuthenticationAPITests(AccountAPIBaseTestCase):

    def test_guest_cannot_access_private_endpoints(self):
        endpoints = [
            ("get", "/api/accounts/me/"),
            ("patch", "/api/accounts/me/"),
            ("get", "/api/accounts/profile/"),
            ("patch", "/api/accounts/profile/"),
            ("post", "/api/accounts/logout/"),
            ("post", "/api/accounts/password/change/"),
        ]

        for method, url in endpoints:
            with self.subTest(method=method, url=url):
                response = getattr(self.client, method)(url)

                self.assertEqual(response.status_code, 403)

    def test_successful_login(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["user"]["username"],
            "athlete",
        )
        self.assertIn("csrfToken", response.data)

    def test_invalid_password(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": "incorrect",
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 401)

    def test_unknown_username(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "unknown",
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 401)

    def test_missing_credentials(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 400)

    def test_invalid_credentials_type(self):
        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": 123,
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 400)

    def test_inactive_user_cannot_login(self):
        self.athlete.is_active = False
        self.athlete.save(update_fields=["is_active"])

        token = self.get_csrf_token()

        response = self.client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 401)

    def test_session_cookie_created(self):
        self.login_athlete()

        self.assertIn(
            settings.SESSION_COOKIE_NAME,
            self.client.cookies,
        )

    def test_session_authentication(self):
        self.login_athlete()

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["username"],
            "athlete",
        )

    def test_logout(self):
        token = self.login_athlete()

        response = self.client.post(
            "/api/accounts/logout/",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 204)

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 403)

    def test_logout_without_csrf_rejected(self):
        self.login_athlete()

        response = self.client.post(
            "/api/accounts/logout/",
        )

        self.assertEqual(response.status_code, 403)

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)


# ============================================================
# CURRENT USER API
# ============================================================

class CurrentUserAPITests(AccountAPIBaseTestCase):

    def test_get_current_user(self):
        self.login_athlete()

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], self.athlete.pk)
        self.assertEqual(response.data["username"], "athlete")
        self.assertEqual(response.data["first_name"], "Андрей")
        self.assertIn("athlete_profile", response.data)

    def test_password_not_exposed(self):
        self.login_athlete()

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("password", response.data)

    def test_update_current_user(self):
        token = self.login_athlete()

        response = self.client.patch(
            "/api/accounts/me/",
            {
                "first_name": "Александр",
                "last_name": "Спортсмен",
                "email": "updated@example.com",
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)

        self.athlete.refresh_from_db()

        self.assertEqual(self.athlete.first_name, "Александр")
        self.assertEqual(self.athlete.last_name, "Спортсмен")
        self.assertEqual(
            self.athlete.email,
            "updated@example.com",
        )

    def test_update_without_csrf_rejected(self):
        self.login_athlete()

        response = self.client.patch(
            "/api/accounts/me/",
            {"first_name": "Updated"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_username_cannot_be_changed(self):
        token = self.login_athlete()

        self.client.patch(
            "/api/accounts/me/",
            {"username": "new_username"},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.athlete.refresh_from_db()

        self.assertEqual(self.athlete.username, "athlete")

    def test_privilege_escalation_rejected(self):
        token = self.login_athlete()

        self.client.patch(
            "/api/accounts/me/",
            {
                "is_staff": True,
                "is_superuser": True,
            },
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.athlete.refresh_from_db()

        self.assertFalse(self.athlete.is_staff)
        self.assertFalse(self.athlete.is_superuser)

    def test_password_cannot_be_changed_via_me(self):
        token = self.login_athlete()

        self.client.patch(
            "/api/accounts/me/",
            {"password": NEW_PASSWORD},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.athlete.refresh_from_db()

        self.assertTrue(self.athlete.check_password(PASSWORD))


# ============================================================
# ATHLETE PROFILE API
# ============================================================

class AthleteProfileAPITests(AccountAPIBaseTestCase):

    def test_get_profile(self):
        self.login_athlete()

        response = self.client.get("/api/accounts/profile/")

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["is_public"])

    def test_update_bio(self):
        token = self.login_athlete()

        response = self.client.patch(
            "/api/accounts/profile/",
            {"bio": "RUNHUB Atlas Athlete"},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)

        profile = AthleteProfile.objects.get(
            user=self.athlete,
        )

        self.assertEqual(
            profile.bio,
            "RUNHUB Atlas Athlete",
        )

    def test_update_privacy_settings(self):
        token = self.login_athlete()

        fields = {
            "is_public": True,
            "show_past_races": True,
            "show_future_races": True,
            "show_records": True,
            "show_statistics": True,
        }

        response = self.client.patch(
            "/api/accounts/profile/",
            fields,
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)

        profile = AthleteProfile.objects.get(
            user=self.athlete,
        )

        for field, value in fields.items():
            with self.subTest(field=field):
                self.assertEqual(getattr(profile, field), value)

    def test_profile_update_without_csrf_rejected(self):
        self.login_athlete()

        response = self.client.patch(
            "/api/accounts/profile/",
            {"is_public": True},
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_cannot_change_profile_owner(self):
        token = self.login_athlete()

        self.client.patch(
            "/api/accounts/profile/",
            {"user": self.another_athlete.pk},
            format="json",
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertTrue(
            AthleteProfile.objects.filter(
                user=self.athlete,
            ).exists()
        )

        self.assertTrue(
            AthleteProfile.objects.filter(
                user=self.another_athlete,
            ).exists()
        )


# ============================================================
# PASSWORD CHANGE API
# ============================================================

class PasswordChangeAPITests(AccountAPIBaseTestCase):

    def test_successful_password_change(self):
        token = self.login_athlete()

        response = self.change_password(token)

        self.assertEqual(response.status_code, 200)

        self.athlete.refresh_from_db()

        self.assertTrue(
            self.athlete.check_password(NEW_PASSWORD)
        )

        self.assertFalse(
            self.athlete.check_password(PASSWORD)
        )

    def test_session_preserved_after_password_change(self):
        token = self.login_athlete()

        response = self.change_password(token)

        self.assertEqual(response.status_code, 200)

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)

    def test_incorrect_current_password(self):
        token = self.login_athlete()

        response = self.change_password(
            token,
            current_password="incorrect",
        )

        self.assertEqual(response.status_code, 400)

        self.athlete.refresh_from_db()

        self.assertTrue(self.athlete.check_password(PASSWORD))

    def test_password_confirmation_mismatch(self):
        token = self.login_athlete()

        response = self.change_password(
            token,
            confirm_password="DifferentPassword123!",
        )

        self.assertEqual(response.status_code, 400)

    def test_weak_password_rejected(self):
        token = self.login_athlete()

        response = self.change_password(
            token,
            new_password="123",
            confirm_password="123",
        )

        self.assertEqual(response.status_code, 400)

    def test_password_change_without_csrf_rejected(self):
        self.login_athlete()

        response = self.client.post(
            "/api/accounts/password/change/",
            {
                "current_password": PASSWORD,
                "new_password": NEW_PASSWORD,
                "confirm_password": NEW_PASSWORD,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 403)

    def test_other_sessions_invalidated(self):
        token = self.login_athlete()

        another_client = APIClient(
            enforce_csrf_checks=True,
        )

        csrf_response = another_client.get(
            "/api/accounts/csrf/",
        )

        login_response = another_client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=csrf_response.data["csrfToken"],
        )

        self.assertEqual(login_response.status_code, 200)

        response = self.change_password(token)

        self.assertEqual(response.status_code, 200)

        response = another_client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 403)

        response = self.client.get("/api/accounts/me/")

        self.assertEqual(response.status_code, 200)

    def test_login_with_new_password(self):
        token = self.login_athlete()

        response = self.change_password(token)

        self.assertEqual(response.status_code, 200)

        fresh_client = APIClient(enforce_csrf_checks=True)

        csrf_response = fresh_client.get(
            "/api/accounts/csrf/",
        )

        response = fresh_client.post(
            "/api/accounts/login/",
            {
                "username": "athlete",
                "password": NEW_PASSWORD,
            },
            format="json",
            HTTP_X_CSRFTOKEN=csrf_response.data["csrfToken"],
        )

        self.assertEqual(response.status_code, 200)


# ============================================================
# PUBLIC ATHLETE API
# ============================================================

class PublicAthleteAPITests(AccountAPIBaseTestCase):

    def test_private_profile_returns_404(self):
        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_unknown_profile_returns_404(self):
        response = self.client.get(
            "/api/accounts/public/unknown/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_profile_available_to_guest(self):
        self.set_privacy(is_public=True)

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["username"], "athlete")
        self.assertEqual(response.data["first_name"], "Андрей")

    def test_inactive_public_profile_hidden(self):
        self.set_privacy(is_public=True)

        self.athlete.is_active = False
        self.athlete.save(update_fields=["is_active"])

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)

    def test_public_profile_excludes_sensitive_fields(self):
        self.set_privacy(is_public=True)

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)

        fields = [
            "email",
            "password",
            "is_staff",
            "is_superuser",
            "last_login",
            "groups",
            "user_permissions",
        ]

        for field in fields:
            with self.subTest(field=field):
                self.assertNotIn(field, response.data)

    def test_public_profile_privacy_flags(self):
        self.set_privacy(
            is_public=True,
            show_past_races=True,
            show_future_races=False,
            show_records=True,
            show_statistics=False,
        )

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["show_past_races"])
        self.assertFalse(response.data["show_future_races"])
        self.assertTrue(response.data["show_records"])
        self.assertFalse(response.data["show_statistics"])

    def test_profile_hidden_after_disabling_public_access(self):
        self.set_privacy(is_public=True)

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 200)

        self.set_privacy(is_public=False)

        response = self.client.get(
            "/api/accounts/public/athlete/",
        )

        self.assertEqual(response.status_code, 404)


class CommonRacesAPITests(APITestCase):
    def setUp(self):
        from races.models import Race, RaceParticipation

        self.viewer = User.objects.create_user(username="viewer")
        self.other = User.objects.create_user(username="runner")
        profile = self.other.athlete_profile
        profile.is_public = True
        profile.show_future_races = True
        profile.save()
        self.race = Race.objects.create(name="Moscow Marathon", country="RU", city="Moscow")
        self.own = RaceParticipation.objects.create(
            athlete=self.viewer, race=self.race, date="2027-09-19",
            distance_meters="42195", status="planned",
        )
        self.match = RaceParticipation.objects.create(
            athlete=self.other, race=self.race, date="2027-09-19",
            distance_meters="42195", status="planned",
        )
        self.client.force_authenticate(self.viewer)
        self.url = "/api/accounts/public/runner/"

    def test_common_race_in_profile_and_list(self):
        races = self.client.get(self.url).data["common_races"]
        self.assertEqual(len(races), 1)
        self.assertEqual(races[0]["name"], self.race.name)
        self.assertEqual(races[0]["date"], "2027-09-19")
        self.assertEqual(races[0]["distance_meters"], "42195.000")
        athletes = self.client.get("/api/accounts/athletes/").data
        self.assertEqual(next(a for a in athletes if a["username"] == "runner")["common_races"], races)

    def test_date_distance_and_race_must_all_match(self):
        from races.models import Race

        different_race = Race.objects.create(name="Other", country="RU", city="Moscow")
        for field, value in [("date", "2027-09-20"), ("distance_meters", "10000"), ("race", different_race), ("date", None), ("distance_meters", None)]:
            with self.subTest(field=field, value=value):
                self.match.status = "wishlist"
                original = getattr(self.match, field)
                setattr(self.match, field, value)
                self.match.save()
                self.assertEqual(self.client.get(self.url).data["common_races"], [])
                setattr(self.match, field, original)
                self.match.save()

    def test_hidden_races_not_exposed(self):
        profile = self.other.athlete_profile
        profile.show_future_races = False
        profile.save()
        self.assertEqual(self.client.get(self.url).data["common_races"], [])

    def test_guest_and_own_profile_have_no_common_races(self):
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).data["common_races"], [])
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).data["common_races"], [])
