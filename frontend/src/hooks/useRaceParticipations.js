
import {
    useCallback,
    useEffect,
    useState,
} from 'react';

import { racesApi } from '@/api/races';

export function useRaceParticipations() {
    const [participations, setParticipations] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState(null);

    const loadParticipations = useCallback(async () => {
        setIsLoading(true);
        setError(null);

        try {
            const data = await racesApi.getParticipations();

            setParticipations(
                Array.isArray(data)
                    ? data
                    : data.results,
            );
        } catch (error) {
            setError(error);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        loadParticipations();
    }, [loadParticipations]);

    const createParticipation = useCallback(
        async (payload) => {
            setIsSaving(true);

            try {
                const participation =
                    await racesApi.createParticipation(payload);

                setParticipations((previous) => [
                    participation,
                    ...previous,
                ]);

                return participation;
            } finally {
                setIsSaving(false);
            }
        },
        [],
    );

    const updateParticipation = useCallback(
        async (id, payload) => {
            setIsSaving(true);

            try {
                const participation =
                    await racesApi.updateParticipation(
                        id,
                        payload,
                    );

                setParticipations((previous) =>
                    previous.map((item) =>
                        item.id === id
                            ? participation
                            : item,
                    ),
                );

                return participation;
            } finally {
                setIsSaving(false);
            }
        },
        [],
    );

    const deleteParticipation = useCallback(
        async (id) => {
            setIsSaving(true);

            try {
                await racesApi.deleteParticipation(id);

                setParticipations((previous) =>
                    previous.filter(
                        (item) => item.id !== id,
                    ),
                );
            } finally {
                setIsSaving(false);
            }
        },
        [],
    );

    return {
        participations,
        isLoading,
        isSaving,
        error,
        loadParticipations,
        createParticipation,
        updateParticipation,
        deleteParticipation,
    };
}
