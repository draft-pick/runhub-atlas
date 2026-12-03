
import {
    useCallback,
    useEffect,
    useMemo,
    useState,
} from 'react';

import recordsApi from '@/api/records';


function normalizeList(data) {
    if (Array.isArray(data)) {
        return data;
    }

    return data?.results ?? [];
}


export function useRecords() {
    const [records, setRecords] = useState([]);
    const [distances, setDistances] = useState([]);

    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const [requestVersion, setRequestVersion] = useState(0);


    const reload = useCallback(() => {
        setRequestVersion((version) => version + 1);
    }, []);


    useEffect(() => {
        let cancelled = false;

        async function loadRecords() {
            setIsLoading(true);
            setError(null);

            try {
                const [recordsData, distancesData] =
                    await Promise.all([
                        recordsApi.getRecords(),
                        recordsApi.getDistances(),
                    ]);

                if (cancelled) {
                    return;
                }

                setRecords(normalizeList(recordsData));
                setDistances(normalizeList(distancesData));
            } catch (error) {
                if (!cancelled) {
                    setError(error);
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        }

        loadRecords();

        return () => {
            cancelled = true;
        };
    }, [requestVersion]);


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


    return {
        records,
        distances,

        items,
        achievedRecords,

        totalCount: items.length,
        achievedCount: achievedRecords.length,

        isLoading,
        isEmpty: !isLoading && !error && achievedRecords.length === 0,
        error,

        reload,
    };
}
