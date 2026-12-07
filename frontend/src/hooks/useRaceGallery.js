import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import racesApi from '@/api/races';

import {
    PHOTO_CONFIG,
    processPhoto,
    PhotoProcessingError,
} from '@/utils/photoProcessor';


// ============================================================
// INITIAL STATE
// ============================================================

const createEmptyGallery = () => ({
    photos: [],
    photos_count: 0,
    cover_photo: null,
    map_marker_type: 'marker',
    effective_map_marker_type: 'marker',
});

const createEmptyProgress = () => ({
    stage: 'idle',
    current: 0,
    total: 0,
    percent: 0,
    fileName: null,
});


// ============================================================
// HELPERS
// ============================================================

function normalizeGallery(participation) {
    if (!participation) {
        return createEmptyGallery();
    }

    const photos = Array.isArray(participation.photos)
        ? participation.photos
        : [];

    return {
        photos,

        photos_count:
            participation.photos_count ?? photos.length,

        cover_photo:
            participation.cover_photo ?? null,

        map_marker_type:
            participation.map_marker_type ?? 'marker',

        effective_map_marker_type:
            participation.effective_map_marker_type
            ?? 'marker',
    };
}


function normalizeError(error) {
    if (error instanceof PhotoProcessingError) {
        return {
            code: error.code,
            message: error.message,
        };
    }

    const response = error?.response;
    const data = response?.data;

    return {
        code:
            data?.code
            ?? error?.code
            ?? 'gallery_error',

        message:
            typeof data?.detail === 'string'
                ? data.detail
                : error?.message ?? 'Gallery operation failed.',

        status: response?.status ?? null,

        details: data ?? null,
    };
}


function isCanceled(error) {
    return (
        error?.code === 'ERR_CANCELED'
        || error?.name === 'AbortError'
        || error?.name === 'CanceledError'
    );
}


// ============================================================
// HOOK
// ============================================================

export function useRaceGallery({
    participation = null,
    onChange,
} = {}) {
    const participationId = participation?.id ?? null;

    const [gallery, setGallery] = useState(
        () => normalizeGallery(participation),
    );

    const [operation, setOperation] = useState(null);

    const [progress, setProgress] = useState(
        createEmptyProgress,
    );

    const [error, setError] = useState(null);

    const [uploadErrors, setUploadErrors] = useState([]);

    const mountedRef = useRef(false);

    const galleryRef = useRef(gallery);

    const operationRef = useRef(null);

    const abortControllerRef = useRef(null);

    const generationRef = useRef(0);

    const onChangeRef = useRef(onChange);


    // ========================================================
    // LIFECYCLE
    // ========================================================

    useEffect(() => {
        mountedRef.current = true;

        return () => {
            mountedRef.current = false;

            generationRef.current += 1;

            abortControllerRef.current?.abort();

            abortControllerRef.current = null;

            operationRef.current = null;
        };
    }, []);


    useEffect(() => {
        onChangeRef.current = onChange;
    }, [onChange]);


    useEffect(() => {
        generationRef.current += 1;

        abortControllerRef.current?.abort();

        abortControllerRef.current = null;

        operationRef.current = null;

        setOperation(null);
        setError(null);
        setUploadErrors([]);
        setProgress(createEmptyProgress());

        // Reset only when another participation is selected.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [participationId]);


    useEffect(() => {
        if (operationRef.current) {
            return;
        }

        const nextGallery = normalizeGallery(participation);

        galleryRef.current = nextGallery;

        setGallery(nextGallery);
    }, [participation]);


    // ========================================================
    // OPERATION MANAGEMENT
    // ========================================================

    const isCurrent = useCallback((generation) => {
        return (
            mountedRef.current
            && generationRef.current === generation
        );
    }, []);


    const beginOperation = useCallback((type) => {
        if (!participationId || operationRef.current) {
            return null;
        }

        const generation = generationRef.current;

        operationRef.current = type;

        setOperation(type);
        setError(null);

        return generation;
    }, [participationId]);


    const finishOperation = useCallback((generation) => {
        if (!isCurrent(generation)) {
            return;
        }

        operationRef.current = null;

        setOperation(null);
    }, [isCurrent]);


    const applyGallery = useCallback((
        payload,
        generation,
    ) => {
        if (!isCurrent(generation)) {
            return null;
        }

        const nextGallery = normalizeGallery(payload);

        galleryRef.current = nextGallery;

        setGallery(nextGallery);

        onChangeRef.current?.(
            nextGallery,
            participationId,
        );

        return nextGallery;
    }, [
        isCurrent,
        participationId,
    ]);


    const clearError = useCallback(() => {
        setError(null);
        setUploadErrors([]);
    }, []);


    // ========================================================
    // REFRESH
    // ========================================================

    const refresh = useCallback(async () => {
        const generation = beginOperation('refresh');

        if (generation === null) {
            return null;
        }

        try {
            const data = await racesApi.getParticipation(
                participationId,
            );

            return applyGallery(data, generation);
        } catch (requestError) {
            if (isCurrent(generation)) {
                setError(normalizeError(requestError));
            }

            return null;
        } finally {
            finishOperation(generation);
        }
    }, [
        participationId,
        beginOperation,
        finishOperation,
        applyGallery,
        isCurrent,
    ]);


    // ========================================================
    // UPLOAD PHOTOS
    // ========================================================

    const uploadPhotos = useCallback(async (files) => {
        const generation = beginOperation('upload');

        if (generation === null) {
            return null;
        }

        const controller = new AbortController();

        abortControllerRef.current = controller;

        setUploadErrors([]);

        const errors = [];

        let uploaded = 0;
        let skipped = 0;
        let canceled = false;

        try {
            const selectedFiles = Array.from(files ?? []);

            const availableSlots = Math.max(
                0,
                PHOTO_CONFIG.maxPhotos
                - galleryRef.current.photos_count,
            );

            if (!availableSlots) {
                setError({
                    code: 'photo_limit_reached',
                    message: 'Photo limit reached.',
                });

                return {
                    uploaded: 0,
                    failed: 0,
                    skipped: selectedFiles.length,
                    canceled: false,
                };
            }

            const queue = selectedFiles.slice(
                0,
                availableSlots,
            );

            skipped = selectedFiles.length - queue.length;

            for (let index = 0; index < queue.length; index += 1) {
                if (
                    controller.signal.aborted
                    || !isCurrent(generation)
                ) {
                    canceled = true;
                    break;
                }

                const file = queue[index];

                try {
                    // Browser-side processing.
                    setProgress({
                        stage: 'processing',
                        current: index + 1,
                        total: queue.length,
                        percent: 0,
                        fileName: file.name,
                    });

                    const processed = await processPhoto(file);

                    if (
                        controller.signal.aborted
                        || !isCurrent(generation)
                    ) {
                        canceled = true;
                        break;
                    }

                    // Upload processed image.
                    setProgress({
                        stage: 'uploading',
                        current: index + 1,
                        total: queue.length,
                        percent: 0,
                        fileName: file.name,
                    });

                    const data =
                        await racesApi.uploadParticipationPhoto(
                            participationId,
                            processed.file,
                            {
                                signal: controller.signal,

                                onUploadProgress: (event) => {
                                    if (
                                        !isCurrent(generation)
                                        || controller.signal.aborted
                                    ) {
                                        return;
                                    }

                                    const percent = event.total
                                        ? Math.min(
                                            100,
                                            Math.round(
                                                event.loaded
                                                / event.total
                                                * 100,
                                            ),
                                        )
                                        : 0;

                                    setProgress({
                                        stage:
                                            percent >= 100
                                                ? 'saving'
                                                : 'uploading',

                                        current: index + 1,
                                        total: queue.length,
                                        percent,
                                        fileName: file.name,
                                    });
                                },
                            },
                        );

                    uploaded += 1;

                    applyGallery(data, generation);
                } catch (uploadError) {
                    if (
                        isCanceled(uploadError)
                        || controller.signal.aborted
                    ) {
                        canceled = true;
                        break;
                    }

                    if (!isCurrent(generation)) {
                        canceled = true;
                        break;
                    }

                    const normalized = normalizeError(
                        uploadError,
                    );

                    errors.push({
                        fileName: file.name,
                        ...normalized,
                    });

                    setUploadErrors([...errors]);

                    // Stop the queue if the server limit is reached.
                    if (
                        normalized.code
                        === 'photo_limit_reached'
                    ) {
                        skipped += queue.length - index - 1;
                        break;
                    }
                }
            }

            // Reconcile server state after cancellation or failure.
            // A request may have completed on the server even
            // if its response was not received by the browser.
            if (
                (canceled || errors.length > 0)
                && isCurrent(generation)
            ) {
                try {
                    const data =
                        await racesApi.getParticipation(
                            participationId,
                        );

                    applyGallery(data, generation);
                } catch (refreshError) {
                    if (isCurrent(generation)) {
                        setError(
                            normalizeError(refreshError),
                        );
                    }
                }
            }

            return {
                uploaded,
                failed: errors.length,
                skipped,
                canceled,
                errors,
            };
        } finally {
            if (isCurrent(generation)) {
                abortControllerRef.current = null;

                setProgress(createEmptyProgress());
            }

            finishOperation(generation);
        }
    }, [
        participationId,
        beginOperation,
        finishOperation,
        applyGallery,
        isCurrent,
    ]);


    // ========================================================
    // CANCEL UPLOAD
    // ========================================================

    const cancelUpload = useCallback(() => {
        abortControllerRef.current?.abort();
    }, []);


    // ========================================================
    // GALLERY MUTATIONS
    // ========================================================

    const runMutation = useCallback(async (
        type,
        callback,
    ) => {
        const generation = beginOperation(type);

        if (generation === null) {
            return null;
        }

        try {
            const data = await callback();

            return applyGallery(data, generation);
        } catch (mutationError) {
            if (isCurrent(generation)) {
                setError(normalizeError(mutationError));
            }

            return null;
        } finally {
            finishOperation(generation);
        }
    }, [
        beginOperation,
        finishOperation,
        applyGallery,
        isCurrent,
    ]);


    // ========================================================
    // DELETE PHOTO
    // ========================================================

    const deletePhoto = useCallback((photoId) => {
        return runMutation(
            'delete',
            () => racesApi.deleteParticipationPhoto(
                participationId,
                photoId,
            ),
        );
    }, [
        participationId,
        runMutation,
    ]);


    // ========================================================
    // SET COVER
    // ========================================================

    const setCover = useCallback((photoId) => {
        return runMutation(
            'cover',
            () => racesApi.setParticipationPhotoCover(
                participationId,
                photoId,
            ),
        );
    }, [
        participationId,
        runMutation,
    ]);


    // ========================================================
    // REORDER PHOTOS
    // ========================================================

    const reorderPhotos = useCallback((photoIds) => {
        return runMutation(
            'reorder',
            () => racesApi.reorderParticipationPhotos(
                participationId,
                photoIds,
            ),
        );
    }, [
        participationId,
        runMutation,
    ]);


    // ========================================================
    // MAP MARKER TYPE
    // ========================================================

    const setMarkerType = useCallback((markerType) => {
        return runMutation(
            'marker',
            () => racesApi.updateParticipationMapMarkerType(
                participationId,
                markerType,
            ),
        );
    }, [
        participationId,
        runMutation,
    ]);


    // ========================================================
    // DERIVED STATE
    // ========================================================

    const photosCount = gallery.photos_count;

    const availableSlots = Math.max(
        0,
        PHOTO_CONFIG.maxPhotos - photosCount,
    );

    const isBusy = operation !== null;

    const isUploading = operation === 'upload';

    const canUpload = Boolean(
        participationId
        && availableSlots > 0
        && !isBusy,
    );

    const canUsePhotoMarker = photosCount > 0;

    const totalProgress = progress.total > 0
        ? Math.round(
            (
                Math.max(0, progress.current - 1)
                + progress.percent / 100
            )
            / progress.total
            * 100,
        )
        : 0;


    // ========================================================
    // PUBLIC API
    // ========================================================

    return {
        // Gallery
        gallery,
        photos: gallery.photos,
        photosCount,
        coverPhoto: gallery.cover_photo,

        // Map
        markerType: gallery.map_marker_type,
        effectiveMarkerType:
            gallery.effective_map_marker_type,

        canUsePhotoMarker,

        // Limits
        maxPhotos: PHOTO_CONFIG.maxPhotos,
        availableSlots,
        canUpload,

        // Operation state
        operation,
        isBusy,
        isUploading,
        progress,
        totalProgress,

        // Errors
        error,
        uploadErrors,
        clearError,

        // Actions
        refresh,
        uploadPhotos,
        cancelUpload,
        deletePhoto,
        setCover,
        reorderPhotos,
        setMarkerType,
    };
}


export default useRaceGallery;