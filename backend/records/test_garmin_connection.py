from datetime import timedelta
from unittest.mock import patch

from cryptography.fernet import Fernet

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from records.models import (
    GarminCredential,
    GarminSyncState,
    PersonalRecord,
    ProcessedActivity,
)

from records.services.garmin_connection import (
    GarminConnectionError,
    GarminInvalidKeyError,
    GarminUnavailableError,
    GarminAccountMismatchError,
    GarminAccountUnverifiedError,
    validate_athlete,
    validate_key_expiration,
    validate_garmin_api_key,
    connect_garmin,
    disconnect_garmin,
    set_garmin_sync_enabled,
)

from records.services.garmin_credentials import (
    GarminCredentialError,
    get_api_key,
    has_api_key,
    save_api_key,
    delete_api_key,
)

from records.services.garmin_identity import (
    GarminIdentityUnavailableError,
)

from records.services.garmin_sync import (
    GarminSyncAlreadyRunning,
)


SERVICE = "records.services.garmin_connection"

TEST_ENCRYPTION_KEY = Fernet.generate_key().decode("ascii")

TEST_API_KEY = "atlas-test-garmin-key-001"
NEW_API_KEY = "atlas-test-garmin-key-002"

TEST_OWNER_ID = 123456789
OTHER_OWNER_ID = 987654321


# ============================================================
# BASE TEST CASE
# ============================================================

@override_settings(
    GARMIN_ENCRYPTION_KEY=TEST_ENCRYPTION_KEY,
)
class GarminConnectionBaseTestCase(TestCase):

    def setUp(self):
        self.User = get_user_model()

        self.athlete = self.User.objects.create_user(
            username="atlas_test_athlete",
        )

        self.other_athlete = self.User.objects.create_user(
            username="atlas_other_athlete",
        )

        self.expires_at = (
            timezone.now() + timedelta(days=90)
        )

        self.lock_patcher = patch(
            f"{SERVICE}.garmin_sync_lock"
        )

        self.mock_lock = self.lock_patcher.start()

        self.addCleanup(
            self.lock_patcher.stop
        )

    def create_connection(self, **kwargs):

        defaults = {
            "is_connected": True,
            "sync_enabled": True,
            "initial_sync_completed": True,
            "status": GarminSyncState.Status.SUCCESS,
            "key_expires_at": self.expires_at,
            "garmin_owner_id": TEST_OWNER_ID,
        }

        defaults.update(kwargs)

        save_api_key(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        return GarminSyncState.objects.create(
            athlete=self.athlete,
            **defaults,
        )

    def create_record(self):

        return PersonalRecord.objects.create(
            athlete=self.athlete,
            distance_type=PersonalRecord.Distance.KM5,
            distance_meters=5000,
            elapsed_time_ms=1500000,
            achieved_at=timezone.now(),
            source_activity_id="123456789",
        )

    def create_processed_activity(self):

        return ProcessedActivity.objects.create(
            athlete=self.athlete,
            activity_id="123456789",
        )


# ============================================================
# ATHLETE VALIDATION
# ============================================================

class AthleteValidationTests(
    GarminConnectionBaseTestCase
):

    def test_valid_athlete(self):
        validate_athlete(self.athlete)

    def test_missing_athlete(self):

        with self.assertRaises(GarminConnectionError):
            validate_athlete(None)

    def test_unsaved_athlete(self):

        athlete = self.User(
            username="unsaved_athlete",
        )

        with self.assertRaises(GarminConnectionError):
            validate_athlete(athlete)

    def test_inactive_athlete(self):

        self.athlete.is_active = False

        with self.assertRaises(GarminConnectionError):
            validate_athlete(self.athlete)

    def test_inactive_athlete_allowed(self):

        self.athlete.is_active = False

        validate_athlete(
            self.athlete,
            require_active=False,
        )


# ============================================================
# EXPIRATION VALIDATION
# ============================================================

class KeyExpirationTests(
    GarminConnectionBaseTestCase
):

    def test_missing_expiration_allowed(self):
        validate_key_expiration(None)

    def test_future_expiration_allowed(self):
        validate_key_expiration(self.expires_at)

    def test_expired_key_rejected(self):

        expired = (
            timezone.now() - timedelta(days=1)
        )

        with self.assertRaises(GarminConnectionError):
            validate_key_expiration(expired)

    def test_naive_datetime_rejected(self):

        naive = self.expires_at.replace(
            tzinfo=None,
        )

        with self.assertRaises(GarminConnectionError):
            validate_key_expiration(naive)

    def test_invalid_type_rejected(self):

        with self.assertRaises(GarminConnectionError):
            validate_key_expiration("2027-01-01")


# ============================================================
# GARMIN API VALIDATION
# ============================================================

class GarminAPIValidationTests(
    GarminConnectionBaseTestCase
):

    @patch(f"{SERVICE}.garmin_client")
    def test_valid_api_key(self, mock_client):

        client = (
            mock_client.return_value
            .__enter__.return_value
        )

        client.search_activities.return_value = [
            {
                "activityId": 123456789,
                "ownerId": TEST_OWNER_ID,
            },
        ]

        self.assertTrue(
            validate_garmin_api_key(TEST_API_KEY)
        )

        mock_client.assert_called_once_with(
            TEST_API_KEY,
        )

        client.search_activities.assert_called()

    @patch(f"{SERVICE}.garmin_client")
    def test_empty_activities_allowed(self, mock_client):

        client = (
            mock_client.return_value
            .__enter__.return_value
        )

        client.search_activities.return_value = []

        self.assertTrue(
            validate_garmin_api_key(TEST_API_KEY)
        )

    @patch(f"{SERVICE}.garmin_client")
    def test_invalid_response(self, mock_client):

        client = (
            mock_client.return_value
            .__enter__.return_value
        )

        client.search_activities.return_value = {}

        with self.assertRaises(GarminConnectionError):
            validate_garmin_api_key(TEST_API_KEY)

    @patch(f"{SERVICE}.garmin_client")
    def test_empty_api_key(self, mock_client):

        with self.assertRaises(GarminCredentialError):
            validate_garmin_api_key("")

        mock_client.assert_not_called()

    @patch(f"{SERVICE}.garmin_client")
    def test_api_key_with_whitespace(self, mock_client):

        with self.assertRaises(GarminCredentialError):
            validate_garmin_api_key("invalid key")

        mock_client.assert_not_called()

    @patch(f"{SERVICE}.garmin_client")
    def test_network_error(self, mock_client):

        from requests.exceptions import ConnectionError

        mock_client.side_effect = ConnectionError(
            "Network unavailable"
        )

        with self.assertRaises(GarminUnavailableError):
            validate_garmin_api_key(TEST_API_KEY)

    @patch(f"{SERVICE}.garmin_client")
    def test_timeout(self, mock_client):

        from requests.exceptions import Timeout

        mock_client.side_effect = Timeout(
            "Request timeout"
        )

        with self.assertRaises(GarminUnavailableError):
            validate_garmin_api_key(TEST_API_KEY)

    def assert_http_error(self, status_code, expected_error):

        class FakeHttpError(Exception):

            def __init__(self):
                self.status_code = status_code

        with patch(
            f"{SERVICE}.HttpError",
            FakeHttpError,
        ):
            with patch(
                f"{SERVICE}.garmin_client",
                side_effect=FakeHttpError(),
            ):
                with self.assertRaises(expected_error):
                    validate_garmin_api_key(TEST_API_KEY)

    def test_http_401(self):

        self.assert_http_error(
            401,
            GarminInvalidKeyError,
        )

    def test_http_403(self):

        self.assert_http_error(
            403,
            GarminInvalidKeyError,
        )

    def test_http_429(self):

        self.assert_http_error(
            429,
            GarminUnavailableError,
        )

    def test_http_500(self):

        self.assert_http_error(
            500,
            GarminUnavailableError,
        )

    @patch(f"{SERVICE}.garmin_client")
    @patch(f"{SERVICE}.get_garmin_owner_id")
    def test_owner_identification_unavailable(
        self,
        mock_owner,
        mock_client,
    ):

        mock_owner.side_effect = (
            GarminIdentityUnavailableError(
                "Owner unavailable"
            )
        )

        with self.assertRaises(
            GarminAccountUnverifiedError
        ):
            validate_garmin_api_key(TEST_API_KEY)


# ============================================================
# CONNECT GARMIN
# ============================================================

class ConnectGarminTests(
    GarminConnectionBaseTestCase
):

    def setUp(self):

        super().setUp()

        self.identity_patcher = patch(
            f"{SERVICE}.identify_garmin_account",
            return_value=TEST_OWNER_ID,
        )

        self.mock_identity = (
            self.identity_patcher.start()
        )

        self.addCleanup(
            self.identity_patcher.stop
        )

    def test_successful_connection(self):

        state = connect_garmin(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
            key_expires_at=self.expires_at,
        )

        self.assertTrue(state.is_connected)
        self.assertTrue(state.sync_enabled)

        self.assertEqual(
            state.status,
            GarminSyncState.Status.IDLE,
        )

        self.assertEqual(
            state.key_expires_at,
            self.expires_at,
        )

        self.assertEqual(
            state.garmin_owner_id,
            TEST_OWNER_ID,
        )

        self.assertEqual(
            state.key_status,
            GarminSyncState.KeyStatus.VALID,
        )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            TEST_API_KEY,
        )

        self.mock_identity.assert_called_once_with(
            TEST_API_KEY,
        )

        self.mock_lock.assert_called_once()

    def test_encrypted_storage(self):

        connect_garmin(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        credential = GarminCredential.objects.get(
            athlete=self.athlete,
        )

        self.assertNotEqual(
            credential.encrypted_api_key,
            TEST_API_KEY,
        )

    def test_connection_without_expiration(self):

        state = connect_garmin(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        self.assertIsNone(
            state.key_expires_at,
        )

    def test_key_replacement(self):

        self.create_connection()

        original = GarminCredential.objects.get(
            athlete=self.athlete,
        )

        state = connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        updated = GarminCredential.objects.get(
            athlete=self.athlete,
        )

        self.assertEqual(
            original.pk,
            updated.pk,
        )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            NEW_API_KEY,
        )

        self.assertEqual(
            state.garmin_owner_id,
            TEST_OWNER_ID,
        )

    def test_records_preserved(self):

        self.create_connection()

        record = self.create_record()

        connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        self.assertTrue(
            PersonalRecord.objects.filter(
                pk=record.pk,
            ).exists()
        )

    def test_processed_activities_preserved(self):

        self.create_connection()

        activity = self.create_processed_activity()

        connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        self.assertTrue(
            ProcessedActivity.objects.filter(
                pk=activity.pk,
            ).exists()
        )

    def test_initial_sync_state_preserved(self):

        self.create_connection()

        state = connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        self.assertTrue(
            state.initial_sync_completed,
        )

    def test_invalid_key_not_saved(self):

        self.mock_identity.side_effect = (
            GarminInvalidKeyError("Invalid key")
        )

        with self.assertRaises(GarminInvalidKeyError):

            connect_garmin(
                athlete=self.athlete,
                api_key=TEST_API_KEY,
            )

        self.assertFalse(
            has_api_key(athlete=self.athlete)
        )

        self.assertFalse(
            GarminSyncState.objects.filter(
                athlete=self.athlete,
            ).exists()
        )

    def test_failed_replacement_preserves_old_key(self):

        self.create_connection()

        self.mock_identity.side_effect = (
            GarminInvalidKeyError("Invalid key")
        )

        with self.assertRaises(GarminInvalidKeyError):

            connect_garmin(
                athlete=self.athlete,
                api_key=NEW_API_KEY,
            )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            TEST_API_KEY,
        )

    def test_expired_key_rejected(self):

        expired = (
            timezone.now() - timedelta(days=1)
        )

        with self.assertRaises(GarminConnectionError):

            connect_garmin(
                athlete=self.athlete,
                api_key=TEST_API_KEY,
                key_expires_at=expired,
            )

        self.mock_identity.assert_not_called()

    def test_inactive_athlete_rejected(self):

        self.athlete.is_active = False

        with self.assertRaises(GarminConnectionError):

            connect_garmin(
                athlete=self.athlete,
                api_key=TEST_API_KEY,
            )

        self.mock_identity.assert_not_called()

    def test_connection_blocked_during_sync(self):

        self.mock_lock.side_effect = (
            GarminSyncAlreadyRunning("Sync running")
        )

        with self.assertRaises(GarminSyncAlreadyRunning):

            connect_garmin(
                athlete=self.athlete,
                api_key=TEST_API_KEY,
            )

        self.mock_identity.assert_not_called()

        self.assertFalse(
            has_api_key(athlete=self.athlete)
        )

    def test_connection_transaction_rollback(self):

        with patch(
            f"{SERVICE}.GarminSyncState.objects.get_or_create",
            side_effect=RuntimeError("Database failure"),
        ):
            with self.assertRaises(RuntimeError):

                connect_garmin(
                    athlete=self.athlete,
                    api_key=TEST_API_KEY,
                )

        self.assertFalse(
            has_api_key(athlete=self.athlete)
        )

    def test_other_athlete_credential_unchanged(self):

        save_api_key(
            athlete=self.other_athlete,
            api_key="other-athlete-key",
        )

        connect_garmin(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        self.assertEqual(
            get_api_key(
                athlete=self.other_athlete,
            ),
            "other-athlete-key",
        )

    def test_different_owner_rejected(self):

        original = self.create_connection()

        self.mock_identity.return_value = OTHER_OWNER_ID

        with self.assertRaises(
            GarminAccountMismatchError
        ):

            connect_garmin(
                athlete=self.athlete,
                api_key=NEW_API_KEY,
            )

        original.refresh_from_db()

        self.assertEqual(
            original.garmin_owner_id,
            TEST_OWNER_ID,
        )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            TEST_API_KEY,
        )

    def test_existing_data_without_owner_rejected(self):

        self.create_connection(
            garmin_owner_id=None,
        )

        self.create_record()

        with self.assertRaises(
            GarminAccountUnverifiedError
        ):

            connect_garmin(
                athlete=self.athlete,
                api_key=NEW_API_KEY,
            )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            TEST_API_KEY,
        )

    def test_first_connection_without_activities(self):

        self.mock_identity.return_value = None

        state = connect_garmin(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        self.assertTrue(state.is_connected)

        self.assertIsNone(
            state.garmin_owner_id,
        )

    def test_existing_owner_requires_verification(self):

        self.create_connection()

        self.mock_identity.return_value = None

        with self.assertRaises(
            GarminAccountUnverifiedError
        ):

            connect_garmin(
                athlete=self.athlete,
                api_key=NEW_API_KEY,
            )

        self.assertEqual(
            get_api_key(athlete=self.athlete),
            TEST_API_KEY,
        )

    def test_sync_history_preserved_on_replacement(self):

        sync_time = timezone.now()

        self.create_connection(
            last_successful_sync_at=sync_time,
            activities_processed=392,
            records_updated=72,
        )

        state = connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        self.assertEqual(
            state.last_successful_sync_at,
            sync_time,
        )

        self.assertEqual(
            state.activities_processed,
            392,
        )

        self.assertEqual(
            state.records_updated,
            72,
        )

    def test_pending_request_cleared_on_replacement(self):

        self.create_connection(
            manual_sync_requested_at=timezone.now(),
        )

        state = connect_garmin(
            athlete=self.athlete,
            api_key=NEW_API_KEY,
        )

        state.refresh_from_db()

        self.assertIsNone(
            state.manual_sync_requested_at,
        )


# ============================================================
# DISCONNECT GARMIN
# ============================================================

class DisconnectGarminTests(
    GarminConnectionBaseTestCase
):

    def test_successful_disconnect(self):

        self.create_connection()

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertFalse(state.is_connected)
        self.assertFalse(state.sync_enabled)

        self.assertIsNone(
            state.key_expires_at,
        )

        self.assertEqual(
            state.status,
            GarminSyncState.Status.IDLE,
        )

        self.assertFalse(
            has_api_key(athlete=self.athlete)
        )

    def test_records_preserved(self):

        self.create_connection()

        record = self.create_record()

        disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertTrue(
            PersonalRecord.objects.filter(
                pk=record.pk,
            ).exists()
        )

    def test_processed_activities_preserved(self):

        self.create_connection()

        activity = self.create_processed_activity()

        disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertTrue(
            ProcessedActivity.objects.filter(
                pk=activity.pk,
            ).exists()
        )

    def test_initial_sync_state_preserved(self):

        self.create_connection()

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertTrue(
            state.initial_sync_completed,
        )

    def test_sync_history_preserved(self):

        sync_time = timezone.now()

        self.create_connection(
            last_successful_sync_at=sync_time,
            activities_processed=392,
            records_updated=72,
        )

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertEqual(
            state.last_successful_sync_at,
            sync_time,
        )

        self.assertEqual(
            state.activities_processed,
            392,
        )

        self.assertEqual(
            state.records_updated,
            72,
        )

    def test_repeated_disconnect(self):

        self.create_connection()

        first = disconnect_garmin(
            athlete=self.athlete,
        )

        second = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertEqual(
            first.pk,
            second.pk,
        )

        self.assertFalse(second.is_connected)

    def test_disconnect_without_connection(self):

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertFalse(state.is_connected)
        self.assertFalse(state.sync_enabled)

    def test_inactive_athlete_can_disconnect(self):

        self.create_connection()

        self.athlete.is_active = False
        self.athlete.save(update_fields=["is_active"])

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertFalse(state.is_connected)

    def test_disconnect_blocked_during_sync(self):

        self.create_connection()

        self.mock_lock.side_effect = (
            GarminSyncAlreadyRunning("Sync running")
        )

        with self.assertRaises(GarminSyncAlreadyRunning):

            disconnect_garmin(
                athlete=self.athlete,
            )

        self.assertTrue(
            has_api_key(athlete=self.athlete)
        )

    def test_disconnect_transaction_rollback(self):

        self.create_connection()

        with patch(
            f"{SERVICE}.GarminSyncState.objects.get_or_create",
            side_effect=RuntimeError("Database failure"),
        ):
            with self.assertRaises(RuntimeError):

                disconnect_garmin(
                    athlete=self.athlete,
                )

        self.assertTrue(
            has_api_key(athlete=self.athlete)
        )

    def test_other_athlete_credential_preserved(self):

        self.create_connection()

        save_api_key(
            athlete=self.other_athlete,
            api_key="other-athlete-key",
        )

        disconnect_garmin(
            athlete=self.athlete,
        )

        self.assertEqual(
            get_api_key(
                athlete=self.other_athlete,
            ),
            "other-athlete-key",
        )

    def test_owner_id_preserved(self):

        self.create_connection()

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        state.refresh_from_db()

        self.assertEqual(
            state.garmin_owner_id,
            TEST_OWNER_ID,
        )

    def test_pending_request_cleared(self):

        self.create_connection(
            manual_sync_requested_at=timezone.now(),
        )

        state = disconnect_garmin(
            athlete=self.athlete,
        )

        state.refresh_from_db()

        self.assertIsNone(
            state.manual_sync_requested_at,
        )


# ============================================================
# AUTOMATIC SYNC SETTINGS
# ============================================================

class GarminSyncSettingsTests(
    GarminConnectionBaseTestCase
):

    def test_disable_automatic_sync(self):

        self.create_connection()

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=False,
        )

        self.assertFalse(state.sync_enabled)
        self.assertTrue(state.is_connected)

        self.assertTrue(
            has_api_key(athlete=self.athlete)
        )

    def test_enable_automatic_sync(self):

        self.create_connection(
            sync_enabled=False,
        )

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=True,
        )

        self.assertTrue(state.sync_enabled)

    def test_enable_without_expiration(self):

        self.create_connection(
            sync_enabled=False,
            key_expires_at=None,
        )

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=True,
        )

        self.assertTrue(state.sync_enabled)

    def test_enable_with_expired_key(self):

        self.create_connection(
            sync_enabled=False,
            key_expires_at=(
                timezone.now() - timedelta(days=1)
            ),
        )

        with self.assertRaises(GarminConnectionError):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=True,
            )

    def test_disable_with_expired_key(self):

        self.create_connection(
            key_expires_at=(
                timezone.now() - timedelta(days=1)
            ),
        )

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=False,
        )

        self.assertFalse(state.sync_enabled)

    def test_enable_without_saved_key(self):

        self.create_connection(
            sync_enabled=False,
        )

        delete_api_key(
            athlete=self.athlete,
        )

        with self.assertRaises(GarminConnectionError):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=True,
            )

    def test_enable_without_connection(self):

        with self.assertRaises(GarminConnectionError):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=True,
            )

    def test_enable_disconnected_account(self):

        self.create_connection(
            is_connected=False,
            sync_enabled=False,
        )

        with self.assertRaises(GarminConnectionError):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=True,
            )

    def test_invalid_enabled_type(self):

        self.create_connection()

        for value in ("true", "false", 1, 0, None):

            with self.subTest(value=value):

                with self.assertRaises(GarminConnectionError):

                    set_garmin_sync_enabled(
                        athlete=self.athlete,
                        enabled=value,
                    )

    def test_inactive_athlete_rejected(self):

        self.create_connection()

        self.athlete.is_active = False

        with self.assertRaises(GarminConnectionError):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=False,
            )

    def test_repeated_setting_is_idempotent(self):

        original = self.create_connection()

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=True,
        )

        self.assertEqual(
            original.updated_at,
            state.updated_at,
        )

    def test_sync_status_preserved(self):

        self.create_connection(
            status=GarminSyncState.Status.SUCCESS,
            activities_processed=392,
            records_updated=72,
        )

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=False,
        )

        self.assertEqual(
            state.status,
            GarminSyncState.Status.SUCCESS,
        )

        self.assertEqual(
            state.activities_processed,
            392,
        )

        self.assertEqual(
            state.records_updated,
            72,
        )

    def test_records_preserved(self):

        self.create_connection()

        record = self.create_record()

        set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=False,
        )

        self.assertTrue(
            PersonalRecord.objects.filter(
                pk=record.pk,
            ).exists()
        )

    def test_setting_blocked_during_sync(self):

        self.create_connection()

        self.mock_lock.side_effect = (
            GarminSyncAlreadyRunning("Sync running")
        )

        with self.assertRaises(GarminSyncAlreadyRunning):

            set_garmin_sync_enabled(
                athlete=self.athlete,
                enabled=False,
            )

        state = GarminSyncState.objects.get(
            athlete=self.athlete,
        )

        self.assertTrue(state.sync_enabled)

    def test_manual_request_preserved_when_auto_disabled(self):

        requested_at = timezone.now()

        self.create_connection(
            manual_sync_requested_at=requested_at,
        )

        state = set_garmin_sync_enabled(
            athlete=self.athlete,
            enabled=False,
        )

        state.refresh_from_db()

        self.assertFalse(
            state.sync_enabled,
        )

        self.assertEqual(
            state.manual_sync_requested_at,
            requested_at,
        )
