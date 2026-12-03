
export function buildRaceFilterParams(filters) {
    const params = {};

    if (filters.athletes?.length) {
        params.athlete = filters.athletes.join(',');
    }

    if (filters.year) {
        params.year = filters.year;
    }

    if (filters.statuses?.length) {
        params.status = filters.statuses.join(',');
    }

    return params;
}

export function countActiveRaceFilters(filters) {
    return (
        Number(Boolean(filters.athletes?.length)) +
        Number(Boolean(filters.year)) +
        Number(Boolean(filters.statuses?.length))
    );
}
