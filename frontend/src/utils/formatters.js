
const EMPTY_VALUE = '—';

function normalizeNumber(value) {
    if (
        value == null ||
        value === '' ||
        typeof value === 'boolean'
    ) {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) && number >= 0
        ? number
        : null;
}

function pad(value) {
    return String(value).padStart(2, '0');
}

export function formatDistance(value, locale = 'ru-RU') {
    const distance = normalizeNumber(value);

    if (distance === null) {
        return EMPTY_VALUE;
    }

    return new Intl.NumberFormat(locale, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 3,
    }).format(distance);
}

export function formatDuration(value) {
    const seconds = normalizeNumber(value);

    if (seconds === null) {
        return EMPTY_VALUE;
    }

    const total = Math.round(seconds);

    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;

    if (hours > 0) {
        return `${hours}:${pad(minutes)}:${pad(remainingSeconds)}`;
    }

    return `${minutes}:${pad(remainingSeconds)}`;
}

export function formatPace(value) {
    const seconds = normalizeNumber(value);

    if (seconds === null) {
        return EMPTY_VALUE;
    }

    const total = Math.round(seconds);

    const minutes = Math.floor(total / 60);
    const remainingSeconds = total % 60;

    return `${minutes}:${pad(remainingSeconds)}`;
}

export function formatDate(
    value,
    locale = 'ru-RU',
    options = {},
) {
    if (!value) {
        return EMPTY_VALUE;
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return EMPTY_VALUE;
    }

    return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
        ...options,
    }).format(date);
}

export function formatAthleteName(athlete) {
    if (!athlete) {
        return EMPTY_VALUE;
    }

    const fullName = [
        athlete.first_name,
        athlete.last_name,
    ]
        .filter(Boolean)
        .join(' ')
        .trim();

    return fullName || athlete.username || EMPTY_VALUE;
}
