import { useState, useEffect } from 'react';

import { athletesApi } from '@/api/athletes';


export default function useAthlete(username) {
    const [athlete, setAthlete] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        let active = true;

        setAthlete(null);
        setError(null);
        setLoading(true);

        async function loadAthlete() {
            try {
                const data = await athletesApi.getAthlete(username);

                if (active) {
                    setAthlete(data);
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

        if (username) {
            loadAthlete();
        } else {
            setLoading(false);
        }

        return () => {
            active = false;
        };
    }, [username]);

    return {
        athlete,
        loading,
        error,
        notFound: error?.response?.status === 404,
    };
}