import {
    useCallback,
    useEffect,
    useState,
} from 'react';

import { racesApi } from '@/api/races';


// ============================================================
// HOOK
// ============================================================

export function useRaceParticipations() {
    const [participations, setParticipations] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState(null);


    // ========================================================
    // LOAD PARTICIPATIONS
    // ========================================================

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


    // ========================================================
    // CREATE PARTICIPATION
    // ========================================================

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


    // ========================================================
    // UPDATE PARTICIPATION
    // ========================================================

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


    // ========================================================
    // UPDATE PARTICIPATION GALLERY
    // ========================================================

    const updateParticipationGallery = useCallback(
        (participation) => {
            if (!participation?.id) {
                return;
            }

            setParticipations((previous) =>
                previous.map((item) => {
                    if (item.id !== participation.id) {
                        return item;
                    }

                    return {
                        ...item,

                        photos:
                            participation.photos
                            ?? item.photos
                            ?? [],

                        photos_count:
                            participation.photos_count
                            ?? item.photos_count
                            ?? 0,

                        cover_photo:
                            participation.cover_photo !== undefined
                                ? participation.cover_photo
                                : item.cover_photo ?? null,

                        map_marker_type:
                            participation.map_marker_type
                            ?? item.map_marker_type
                            ?? 'marker',

                        effective_map_marker_type:
                            participation.effective_map_marker_type
                            ?? item.effective_map_marker_type
                            ?? 'marker',
                    };
                }),
            );
        },
        [],
    );


    // ========================================================
    // DELETE PARTICIPATION
    // ========================================================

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


    // ========================================================
    // PUBLIC API
    // ========================================================

    return {
        participations,
        isLoading,
        isSaving,
        error,

        loadParticipations,
        createParticipation,
        updateParticipation,
        updateParticipationGallery,
        deleteParticipation,
    };
}