
import { useState, useEffect } from 'react';

import racesApi from '@/api/races';

export function useMapMarkers(filters = {}) {
    const [markers, setMarkers] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);

    const filtersKey = JSON.stringify(filters);

    useEffect(() => {
        let cancelled = false;

        async function loadMarkers() {
            setIsLoading(true);
            setError(null);

            try {
                const data = await racesApi.getMapMarkers(
                    JSON.parse(filtersKey)
                );

                if (!cancelled) {
                    setMarkers(data);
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

        loadMarkers();

        return () => {
            cancelled = true;
        };
    }, [filtersKey]);

    return {
        markers,
        isLoading,
        error,
    };
}
