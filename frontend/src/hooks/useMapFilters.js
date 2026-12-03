
import { useCallback, useEffect, useMemo, useState } from 'react';

import { racesApi } from '@/api/races';

import { DEFAULT_RACE_FILTERS } from '@/config/raceFilters';

import {
    buildRaceFilterParams,
    countActiveRaceFilters,
} from '@/utils/raceFilters';

export function useMapFilters() {
    const [filters, setFilters] = useState(DEFAULT_RACE_FILTERS);

    const [availableFilters, setAvailableFilters] = useState({
        athletes: [],
        years: [],
    });

    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let cancelled = false;

        async function loadFilters() {
            setIsLoading(true);
            setError(null);

            try {
                const data = await racesApi.getMapFilters();

                if (!cancelled) {
                    setAvailableFilters(data);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(err);
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        }

        loadFilters();

        return () => {
            cancelled = true;
        };
    }, []);

    const setAthletes = useCallback((athletes) => {
        setFilters((previous) => ({
            ...previous,
            athletes,
        }));
    }, []);

    const setYear = useCallback((year) => {
        setFilters((previous) => ({
            ...previous,
            year: year ?? null,
        }));
    }, []);

    const toggleStatus = useCallback((status) => {
        setFilters((previous) => ({
            ...previous,
            statuses: previous.statuses.includes(status)
                ? previous.statuses.filter(
                    (value) => value !== status
                )
                : [...previous.statuses, status],
        }));
    }, []);

    const resetFilters = useCallback(() => {
        setFilters(DEFAULT_RACE_FILTERS);
    }, []);

    const params = useMemo(
        () => buildRaceFilterParams(filters),
        [filters],
    );

    const activeCount = useMemo(
        () => countActiveRaceFilters(filters),
        [filters],
    );

    return {
        filters,
        availableFilters,

        isLoading,
        error,

        params,
        activeCount,
        hasActiveFilters: activeCount > 0,

        setAthletes,
        setYear,
        toggleStatus,
        resetFilters,
    };
}
