
from datetime import timedelta
from unittest.mock import patch

from cryptography.fernet import Fernet

from django.contrib.auth import get_user_model
from django.test import TestCase, override_settings
from django.utils import timezone

from records.models import (
    GarminCredential,
    GarminSyncState,
)

from records.services.garmin_credentials import (
    save_api_key,
    delete_api_key,
)

from records.services.garmin_sync import (
    sync_garmin_records,
    GarminNotConnectedError,
    GarminKeyExpiredError,
    GarminSyncDisabledError,
    GarminAuthorizationError,
    GarminSyncAlreadyRunning,
)


SERVICE = "records.services.garmin_sync"

TEST_ENCRYPTION_KEY = Fernet.generate_key().decode("ascii")

TEST_API_KEY = "atlas-stored-sync-test-key"


@override_settings(
    GARMIN_ENCRYPTION_KEY=TEST_ENCRYPTION_KEY,
)
class GarminStoredSyncTests(TestCase):

    def setUp(self):

        self.athlete = get_user_model().objects.create_user(
            username="atlas_stored_sync_test",
        )

        self.state = GarminSyncState.objects.create(
            athlete=self.athlete,
            is_connected=True,
            sync_enabled=True,
            key_expires_at=(
                timezone.now() + timedelta(days=90)
            ),
        )

        save_api_key(
            athlete=self.athlete,
            api_key=TEST_API_KEY,
        )

        self.lock_patcher = patch(
            f"{SERVICE}.garmin_sync_lock"
        )

        self.mock_lock = self.lock_patcher.start()

        self.addCleanup(self.lock_patcher.stop)

        self.client_patcher = patch(
            f"{SERVICE}.authorized_garmin_client"
        )

        self.mock_client = self.client_patcher.start()

        self.addCleanup(self.client_patcher.stop)

        self.client = (
            self.mock_client.return_value
            .__enter__.return_value
        )

        self.client.search_activities.return_value = []

    def update_state(self, **kwargs):

        for field, value in kwargs.items():
            setattr(self.state, field, value)

        self.state.save()

    def sync(self, mode=GarminSyncState.SyncMode.MANUAL):

        return sync_garmin_records(
            athlete=self.athlete,
            mode=mode,
        )

    # ========================================================
    # SYNC MODES
    # ========================================================

    def test_manual_sync_with_stored_key(self):

        result = self.sync()

        self.assertTrue(result.completed)
        self.assertEqual(result.errors_count, 0)

        self.mock_client.assert_called_once_with(
            TEST_API_KEY,
        )

        self.state.refresh_from_db()

        self.assertEqual(
            self.state.status,
            GarminSyncState.Status.SUCCESS,
        )

    def test_initial_sync_with_stored_key(self):

        result = self.sync(
            GarminSyncState.SyncMode.INITIAL,
        )

        self.assertTrue(result.completed)

        self.state.refresh_from_db()

        self.assertTrue(
            self.state.initial_sync_completed,
        )

    def test_automatic_sync_with_stored_key(self):

        result = self.sync(
            GarminSyncState.SyncMode.AUTOMATIC,
        )

        self.assertTrue(result.completed)

        self.mock_client.assert_called_once_with(
            TEST_API_KEY,
        )

        self.state.refresh_from_db()

        self.assertEqual(
            self.state.last_sync_mode,
            GarminSyncState.SyncMode.AUTOMATIC,
        )

    # ========================================================
    # CONNECTION VALIDATION
    # ========================================================

    def test_disconnected_account_rejected(self):

        self.update_state(
            is_connected=False,
        )

        with self.assertRaises(GarminNotConnectedError):
            self.sync()

        self.mock_client.assert_not_called()

    def test_missing_connection_rejected(self):

        self.state.delete()

        with self.assertRaises(GarminNotConnectedError):
            self.sync()

        self.mock_client.assert_not_called()

    def test_missing_stored_key_rejected(self):

        delete_api_key(
            athlete=self.athlete,
        )

        with self.assertRaises(GarminAuthorizationError):
            self.sync()

        self.mock_client.assert_not_called()

    def test_corrupted_stored_key_rejected(self):

        GarminCredential.objects.filter(
            athlete=self.athlete,
        ).update(
            encrypted_api_key="invalid-encrypted-token",
        )

        with self.assertRaises(GarminAuthorizationError):
            self.sync()

        self.mock_client.assert_not_called()

    @override_settings(GARMIN_ENCRYPTION_KEY="")
    def test_missing_encryption_key_rejected(self):

        with self.assertRaises(GarminAuthorizationError):
            self.sync()

        self.mock_client.assert_not_called()

    # ========================================================
    # KEY EXPIRATION
    # ========================================================

    def test_expired_key_rejected(self):

        self.update_state(
            key_expires_at=(
                timezone.now() - timedelta(days=1)
            ),
        )

        for mode in GarminSyncState.SyncMode.values:

            with self.subTest(mode=mode):

                with self.assertRaises(GarminKeyExpiredError):
                    self.sync(mode)

        self.mock_client.assert_not_called()

    def test_unknown_expiration_allowed(self):

        self.update_state(
            key_expires_at=None,
        )

        result = self.sync()

        self.assertTrue(result.completed)

    # ========================================================
    # AUTOMATIC SYNC SETTINGS
    # ========================================================

    def test_automatic_sync_disabled(self):

        self.update_state(
            sync_enabled=False,
        )

        with self.assertRaises(GarminSyncDisabledError):

            self.sync(
                GarminSyncState.SyncMode.AUTOMATIC,
            )

        self.mock_client.assert_not_called()

    def test_manual_sync_allowed_when_automatic_disabled(self):

        self.update_state(
            sync_enabled=False,
        )

        result = self.sync(
            GarminSyncState.SyncMode.MANUAL,
        )

        self.assertTrue(result.completed)

        self.state.refresh_from_db()

        self.assertFalse(
            self.state.sync_enabled,
        )

    def test_initial_sync_allowed_when_automatic_disabled(self):

        self.update_state(
            sync_enabled=False,
        )

        result = self.sync(
            GarminSyncState.SyncMode.INITIAL,
        )

        self.assertTrue(result.completed)

        self.state.refresh_from_db()

        self.assertTrue(
            self.state.initial_sync_completed,
        )

        self.assertFalse(
            self.state.sync_enabled,
        )

    # ========================================================
    # LOCK AND SECURITY
    # ========================================================

    @patch(f"{SERVICE}.get_api_key")
    def test_key_not_read_when_sync_locked(self, mock_get_key):

        self.mock_lock.side_effect = GarminSyncAlreadyRunning(
            "Sync running"
        )

        with self.assertRaises(GarminSyncAlreadyRunning):
            self.sync()

        mock_get_key.assert_not_called()

        self.mock_client.assert_not_called()

    @patch(f"{SERVICE}.get_api_key")
    def test_key_read_inside_lock(self, mock_get_key):

        lock_context = self.mock_lock.return_value

        def read_key(**kwargs):

            lock_context.__enter__.assert_called_once()

            lock_context.__exit__.assert_not_called()

            self.assertEqual(
                kwargs["athlete"],
                self.athlete,
            )

            return TEST_API_KEY

        mock_get_key.side_effect = read_key

        result = self.sync()

        self.assertTrue(result.completed)

        lock_context.__exit__.assert_called_once()

    def test_updated_key_used(self):

        new_key = "atlas-replaced-garmin-key"

        save_api_key(
            athlete=self.athlete,
            api_key=new_key,
        )

        result = self.sync()

        self.assertTrue(result.completed)

        self.mock_client.assert_called_once_with(
            new_key,
        )

    def test_other_athlete_key_not_used(self):

        other_athlete = get_user_model().objects.create_user(
            username="atlas_other_sync_test",
        )

        save_api_key(
            athlete=other_athlete,
            api_key="other-athlete-secret-key",
        )

        result = self.sync()

        self.assertTrue(result.completed)

        self.mock_client.assert_called_once_with(
            TEST_API_KEY,
        )

    def test_validation_failure_preserves_sync_history(self):

        last_sync = timezone.now() - timedelta(days=1)

        self.update_state(
            is_connected=False,
            status=GarminSyncState.Status.SUCCESS,
            last_successful_sync_at=last_sync,
            activities_processed=392,
            records_updated=72,
        )

        with self.assertRaises(GarminNotConnectedError):
            self.sync()

        self.state.refresh_from_db()

        self.assertEqual(
            self.state.status,
            GarminSyncState.Status.SUCCESS,
        )

        self.assertEqual(
            self.state.last_successful_sync_at,
            last_sync,
        )

        self.assertEqual(
            self.state.activities_processed,
            392,
        )

        self.assertEqual(
            self.state.records_updated,
            72,
        )
