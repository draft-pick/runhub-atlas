import logging
import signal
from threading import Event

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import close_old_connections


logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = "Постоянная обработка очереди синхронизации Garmin."

    def add_arguments(self, parser):
        parser.add_argument("--interval", type=int, default=5)

    def handle(self, *args, **options):
        interval = options["interval"]
        if interval < 1:
            raise CommandError("Интервал должен быть не меньше одной секунды.")

        stopping = Event()
        previous_handlers = {}
        for sig in (signal.SIGINT, signal.SIGTERM):
            previous_handlers[sig] = signal.signal(sig, lambda *_: stopping.set())

        self.stdout.write("Обработчик очереди Garmin запущен.")
        try:
            while not stopping.is_set():
                close_old_connections()
                try:
                    call_command("sync_garmin", pending=True, stdout=self.stdout, stderr=self.stderr)
                except Exception:
                    logger.exception("Ошибка обработки очереди Garmin; запрос будет проверен повторно.")
                finally:
                    close_old_connections()
                stopping.wait(interval)
        finally:
            for sig, previous in previous_handlers.items():
                signal.signal(sig, previous)
