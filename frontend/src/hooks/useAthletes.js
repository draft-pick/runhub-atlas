import { useState, useEffect, useCallback } from 'react';

import { athletesApi } from '@/api/athletes';

export default function useAthletes() {
    const [athletes, setAthletes] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [revision, setRevision] = useState(0);

    const refresh = useCallback(() => {
        setRevision((previous) => previous + 1);
    }, []);

    useEffect(() => {
        let active = true;

        async function loadAthletes() {
            setLoading(true);
            setError(null);

            try {
                const data = await athletesApi.getAthletes();

                if (active) {
                    setAthletes(data);
                }
            } catch (err) {
                if (active) {
                    setError(err);
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadAthletes();

        return () => {
            active = false;
        };
    }, [revision]);

    return {
        athletes,
        loading,
        error,
        refresh,
    };
}