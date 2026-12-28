import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import recordsApi from '@/api/records';

import { useGarminSync } from '@/contexts/GarminSyncContext';


function normalizeList(data) {
    if (Array.isArray(data)) {
        return data;
    }

    return data?.results ?? [];
}


export function useRecords() {
    const [records, setRecords] = useState([]);
    const [distances, setDistances] = useState([]);
    const [statistics, setStatistics] = useState(null);

    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [error, setError] = useState(null);

    const [requestVersion, setRequestVersion] = useState(0);

    const {
        status,
        isSyncing,
        recordsUpdated,
    } = useGarminSync();

    const previousSyncRef = useRef(null);

    const requestIdRef = useRef(0);

    const syncStartedAt =
        status?.last_sync_started_at ?? null;

    const syncFinishedAt =
        status?.last_sync_finished_at ?? null;


    // ========================================================
    // MANUAL RELOAD
    // ========================================================

    const reload = useCallback(() => {
        setRequestVersion((version) => version + 1);
    }, []);


    // ========================================================
    // INITIAL LOAD
    // ========================================================

    useEffect(() => {
        let cancelled = false;

        const requestId = ++requestIdRef.current;

        async function loadRecords() {
            setIsLoading(true);
            setIsRefreshing(false);
            setError(null);

            try {
                const [recordsData, distancesData, statisticsData] =
                    await Promise.all([
                        recordsApi.getRecords(),
                        recordsApi.getDistances(),
                        recordsApi.getStatistics(),
                    ]);

                if (
                    cancelled ||
                    requestId !== requestIdRef.current
                ) {
                    return;
                }

                setRecords(normalizeList(recordsData));
                setDistances(normalizeList(distancesData));
                setStatistics(statisticsData);
            } catch (error) {
                if (
                    !cancelled &&
                    requestId === requestIdRef.current
                ) {
                    setError(error);
                }
            } finally {
                if (
                    !cancelled &&
                    requestId === requestIdRef.current
                ) {
                    setIsLoading(false);
                }
            }
        }

        loadRecords();

        return () => {
            cancelled = true;
        };
    }, [requestVersion]);


    // ========================================================
    // BACKGROUND RECORDS REFRESH
    // ========================================================

    useEffect(() => {
        if (isLoading || error || !syncStartedAt) {
            return;
        }

        const currentSync = {
            startedAt: syncStartedAt,
            finishedAt: syncFinishedAt,
            recordsUpdated,
            isSyncing,
        };

        const previousSync = previousSyncRef.current;

        const shouldRefresh =
            previousSync === null ||
            previousSync.startedAt !== currentSync.startedAt ||
            previousSync.recordsUpdated !== currentSync.recordsUpdated ||
            previousSync.finishedAt !== currentSync.finishedAt ||
            (previousSync.isSyncing && !currentSync.isSyncing);

        if (!shouldRefresh) {
            return;
        }

        let cancelled = false;

        const requestId = ++requestIdRef.current;

        async function refreshRecords() {
            setIsRefreshing(true);

            try {
                const [recordsData, statisticsData] = await Promise.all([
                    recordsApi.getRecords(),
                    recordsApi.getStatistics(),
                ]);

                if (
                    cancelled ||
                    requestId !== requestIdRef.current
                ) {
                    return;
                }

                setRecords(normalizeList(recordsData));

                setStatistics(statisticsData);
                previousSyncRef.current = currentSync;
            } catch {
                // Сохраняем текущие рекорды при временной
                // ошибке фонового обновления.
            } finally {
                if (
                    !cancelled &&
                    requestId === requestIdRef.current
                ) {
                    setIsRefreshing(false);
                }
            }
        }

        refreshRecords();

        return () => {
            cancelled = true;
        };
    }, [
        isLoading,
        error,
        isSyncing,
        recordsUpdated,
        syncStartedAt,
        syncFinishedAt,
    ]);


    // ========================================================
    // RECORDS BY DISTANCE
    // ========================================================

    const items = useMemo(() => {
        const recordsByDistance = new Map(
            records.map((record) => [
                record.distance_type,
                record,
            ]),
        );

        return [...distances]
            .sort(
                (a, b) => a.sort_order - b.sort_order,
            )
            .map((distance) => {
                const record =
                    recordsByDistance.get(distance.value) ?? null;

                return {
                    id: distance.value,
                    label: distance.label,
                    distanceMeters: distance.distance_meters,
                    sortOrder: distance.sort_order,
                    hasRecord: record !== null,
                    record,
                };
            });
    }, [records, distances]);


    const achievedRecords = useMemo(
        () => items.filter((item) => item.hasRecord),
        [items],
    );


    // ========================================================
    // RESULT
    // ========================================================

    return {
        records,
        distances,
        statistics,

        items,
        achievedRecords,

        totalCount: items.length,
        achievedCount: achievedRecords.length,

        isLoading,
        isRefreshing,

        isEmpty:
            !isLoading &&
            !error &&
            achievedRecords.length === 0,

        error,

        reload,
    };
}