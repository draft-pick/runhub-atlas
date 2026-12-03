
from dataclasses import dataclass
from datetime import datetime
from io import BytesIO
from math import isfinite
from zipfile import BadZipFile, ZipFile

import fitdecode


MAX_ZIP_SIZE = 25 * 1024 * 1024
MAX_FIT_SIZE = 50 * 1024 * 1024


class FitParserError(Exception):
    """Ошибка обработки FIT-файла."""


@dataclass(frozen=True, slots=True)
class FitPoint:
    timestamp: datetime
    distance: float


@dataclass(frozen=True, slots=True)
class FitActivity:
    start_time: datetime
    sport: str
    sub_sport: str
    total_distance: float
    total_elapsed_time: float
    total_timer_time: float
    points: tuple[FitPoint, ...]


# ============================================================
# ZIP EXTRACTION
# ============================================================

def extract_fit_from_zip(content: bytes) -> bytes:
    """Извлекает оригинальный FIT из архива Garmin."""

    if not content:
        raise FitParserError("Получен пустой ZIP-архив.")

    if len(content) > MAX_ZIP_SIZE:
        raise FitParserError("Превышен допустимый размер ZIP.")

    try:
        with ZipFile(BytesIO(content)) as archive:

            fit_files = [
                item
                for item in archive.infolist()
                if not item.is_dir()
                and item.filename.lower().endswith(".fit")
            ]

            if not fit_files:
                raise FitParserError(
                    "FIT-файл отсутствует в архиве."
                )

            activity_files = [
                item
                for item in fit_files
                if item.filename.lower().endswith(
                    "_activity.fit"
                )
            ]

            candidates = activity_files or fit_files

            if len(candidates) != 1:
                raise FitParserError(
                    "Не удалось однозначно определить FIT-файл."
                )

            fit_file = candidates[0]

            if fit_file.file_size > MAX_FIT_SIZE:
                raise FitParserError(
                    "Превышен допустимый размер FIT."
                )

            with archive.open(fit_file) as source:
                fit_content = source.read(MAX_FIT_SIZE + 1)

            if len(fit_content) > MAX_FIT_SIZE:
                raise FitParserError(
                    "Превышен допустимый размер FIT."
                )

            if not fit_content:
                raise FitParserError("FIT-файл пуст.")

            return fit_content

    except FitParserError:
        raise

    except (BadZipFile, RuntimeError, OSError) as exc:
        raise FitParserError(
            "Не удалось прочитать ZIP-архив."
        ) from exc


# ============================================================
# FIELD VALIDATION
# ============================================================

def valid_number(value) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and isfinite(value)
        and value >= 0
    )


def valid_timestamp(value) -> bool:
    return (
        isinstance(value, datetime)
        and value.utcoffset() is not None
    )


# ============================================================
# FIT PARSER
# ============================================================

def parse_fit(content: bytes) -> FitActivity:
    """Извлекает временные метки и дистанции тренировки."""

    if not content:
        raise FitParserError("FIT-файл пуст.")

    if len(content) > MAX_FIT_SIZE:
        raise FitParserError(
            "Превышен допустимый размер FIT."
        )

    points: list[FitPoint] = []
    sessions: list[dict] = []

    try:
        with fitdecode.FitReader(BytesIO(content)) as reader:

            for frame in reader:

                if not isinstance(
                    frame,
                    fitdecode.FitDataMessage,
                ):
                    continue

                if frame.name == "record":

                    fields = {
                        field.name: field.value
                        for field in frame.fields
                        if field.name in (
                            "timestamp",
                            "distance",
                        )
                    }

                    timestamp = fields.get("timestamp")
                    distance = fields.get("distance")

                    if not valid_timestamp(timestamp):
                        continue

                    if not valid_number(distance):
                        continue

                    points.append(
                        FitPoint(
                            timestamp=timestamp,
                            distance=float(distance),
                        )
                    )

                elif frame.name == "session":

                    sessions.append({
                        field.name: field.value
                        for field in frame.fields
                        if field.name in (
                            "start_time",
                            "sport",
                            "sub_sport",
                            "total_distance",
                            "total_elapsed_time",
                            "total_timer_time",
                        )
                    })

    except Exception as exc:
        raise FitParserError(
            "Не удалось прочитать FIT-файл."
        ) from exc

    if not sessions:
        raise FitParserError(
            "В FIT отсутствует информация о сессии."
        )

    if len(sessions) != 1:
        raise FitParserError(
            "FIT содержит несколько спортивных сессий."
        )

    session = sessions[0]

    sport = session.get("sport")
    sub_sport = session.get("sub_sport") or "generic"

    if sport != "running":
        raise FitParserError(
            "Тренировка не относится к бегу."
        )

    start_time = session.get("start_time")
    total_distance = session.get("total_distance")
    total_elapsed_time = session.get("total_elapsed_time")
    total_timer_time = session.get("total_timer_time")

    if not valid_timestamp(start_time):
        raise FitParserError(
            "Некорректное время начала тренировки."
        )

    if not valid_number(total_distance) or total_distance <= 0:
        raise FitParserError(
            "Некорректная дистанция тренировки."
        )

    if (
        not valid_number(total_elapsed_time)
        or total_elapsed_time <= 0
    ):
        raise FitParserError(
            "Некорректное полное время тренировки."
        )

    if not valid_number(total_timer_time):
        raise FitParserError(
            "Некорректное активное время тренировки."
        )

    if total_timer_time > total_elapsed_time + 0.001:
        raise FitParserError(
            "Активное время превышает полное время."
        )

    if len(points) < 2:
        raise FitParserError(
            "Недостаточно точек для расчёта рекордов."
        )

    # Проверяем исходный порядок точек.
    # Не сортируем и не исправляем повреждённые данные.

    for previous, current in zip(points, points[1:]):

        if current.timestamp < previous.timestamp:
            raise FitParserError(
                "Нарушена последовательность временных меток."
            )

        if current.distance < previous.distance:
            raise FitParserError(
                "Накопленная дистанция уменьшается."
            )

        if (
            current.timestamp == previous.timestamp
            and current.distance != previous.distance
        ):
            raise FitParserError(
                "Дистанция изменилась без изменения времени."
            )

    if points[0].timestamp < start_time:
        raise FitParserError(
            "Первая точка предшествует началу тренировки."
        )

    if points[-1].distance <= points[0].distance:
        raise FitParserError(
            "Отсутствует прирост дистанции."
        )

    return FitActivity(
        start_time=start_time,
        sport=sport,
        sub_sport=sub_sport,
        total_distance=float(total_distance),
        total_elapsed_time=float(total_elapsed_time),
        total_timer_time=float(total_timer_time),
        points=tuple(points),
    )


# ============================================================
# GARMIN ZIP PARSER
# ============================================================

def parse_garmin_zip(content: bytes) -> FitActivity:
    """Полный цикл обработки оригинального архива Garmin."""

    fit_content = extract_fit_from_zip(content)

    return parse_fit(fit_content)
