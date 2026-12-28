from unittest.mock import patch

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase


MODULE = "records.management.commands.run_garmin_worker"


class GarminWorkerTests(SimpleTestCase):
    @patch(f"{MODULE}.signal.signal")
    @patch(f"{MODULE}.close_old_connections")
    @patch(f"{MODULE}.call_command")
    @patch(f"{MODULE}.Event")
    def test_polls_queue_and_closes_database_connections(self, event, command, close, signal):
        event.return_value.is_set.side_effect = [False, False, True]
        call_command("run_garmin_worker", interval=3)
        self.assertEqual(command.call_count, 2)
        self.assertEqual(command.call_args.args, ("sync_garmin",))
        self.assertTrue(command.call_args.kwargs["pending"])
        event.return_value.wait.assert_called_with(3)
        self.assertEqual(close.call_count, 4)
        self.assertEqual(signal.call_count, 4)

    @patch(f"{MODULE}.signal.signal")
    @patch(f"{MODULE}.close_old_connections")
    @patch(f"{MODULE}.logger")
    @patch(f"{MODULE}.call_command", side_effect=[CommandError("sync failed"), None])
    @patch(f"{MODULE}.Event")
    def test_continues_after_failed_sync(self, event, command, logger, close, signal):
        event.return_value.is_set.side_effect = [False, False, True]
        call_command("run_garmin_worker")
        self.assertEqual(command.call_count, 2)
        logger.exception.assert_called_once()

    def test_rejects_invalid_interval(self):
        with self.assertRaises(CommandError):
            call_command("run_garmin_worker", interval=0)
