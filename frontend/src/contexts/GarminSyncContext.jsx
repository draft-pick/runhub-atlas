import {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    useMemo,
    useRef,
} from 'react';

import { AuthContext } from '@/contexts/AuthContext';
import garminApi from '@/api/garmin';

export const GarminSyncContext = createContext(null);

const POLLING_INTERVALS = {
    syncing: 3000,
    waiting: 5000,
    idle: 60000,
    error: 60000,
};


// ============================================================
// SYNC STATUS HELPERS
// ============================================================

function canUseGarmin(status) {
    return Boolean(
        status?.is_connected &&
        !status?.key_expired &&
        status?.key_status !== 'invalid'
    );
}

function isManualSyncPending(status) {
    return Boolean(
        canUseGarmin(status) &&
        status?.manual_sync_requested_at &&
        status?.status !== 'syncing'
    );
}

function isWaitingForSync(status) {
    if (!canUseGarmin(status)) {
        return false;
    }

    if (status.status === 'syncing') {
        return false;
    }

    if (isManualSyncPending(status)) {
        return true;
    }

    return Boolean(
        status.sync_enabled &&
        !status.initial_sync_completed &&
        status.status === 'idle'
    );
}

function getPollingInterval(status) {
    if (!status?.is_connected) {
        return null;
    }

    if (status.status === 'syncing') {
        return POLLING_INTERVALS.syncing;
    }

    if (isWaitingForSync(status)) {
        return POLLING_INTERVALS.waiting;
    }

    return POLLING_INTERVALS.idle;
}


// ============================================================
// PROVIDER
// ============================================================

export function GarminSyncProvider({ children }) {
    const { user, isAuthenticated } = useContext(AuthContext);

    const userId = isAuthenticated ? user?.id : null;

    const [snapshot, setSnapshot] = useState(null);
    const [requestVersion, setRequestVersion] = useState(0);
    const [requestingUserId, setRequestingUserId] = useState(null);

    const syncRequestRef = useRef(null);
    const pollingGenerationRef = useRef(0);
    const activeUserRef = useRef(userId);

    useEffect(() => {
        activeUserRef.current = userId;

        return () => {
            activeUserRef.current = null;
        };
    }, [userId]);


    // ========================================================
    // REFRESH STATUS
    // ========================================================

    const refreshStatus = useCallback(() => {
        pollingGenerationRef.current += 1;

        setRequestVersion((version) => version + 1);
    }, []);


    // ========================================================
    // CURRENT STATUS
    // ========================================================

    const currentSnapshot =
        userId && snapshot?.userId === userId
            ? snapshot
            : null;

    const status = currentSnapshot?.data ?? null;
    const error = currentSnapshot?.error ?? null;

    const isLoading = Boolean(
        userId && !currentSnapshot
    );

    const isConnected = Boolean(
        status?.is_connected
    );

    const isRequestingSync = Boolean(
        userId && requestingUserId === userId
    );

    const isSyncing =
        status?.status === 'syncing';

    const isManualPending =
        isManualSyncPending(status);

    const isWaiting =
        !isSyncing &&
        (
            isRequestingSync ||
            isWaitingForSync(status)
        );

    const isSyncActive =
        isSyncing || isWaiting;

    const canRequestSync = Boolean(
        userId &&
        canUseGarmin(status) &&
        !isSyncActive &&
        !isLoading
    );


    // ========================================================
    // MANUAL SYNC REQUEST
    // ========================================================

    const requestSync = useCallback(async () => {
        if (!userId) {
            return null;
        }

        const existingRequest = syncRequestRef.current;

        if (existingRequest?.userId === userId) {
            return existingRequest.promise;
        }

        if (!canRequestSync) {
            return null;
        }

        const request = {
            userId,
            promise: null,
        };

        syncRequestRef.current = request;

        setRequestingUserId(userId);

        // Не позволяем старому polling-запросу
        // перезаписать новое состояние синхронизации.

        pollingGenerationRef.current += 1;

        request.promise = (async () => {
            try {
                const data = await garminApi.requestSync();

                if (
                    activeUserRef.current === userId &&
                    syncRequestRef.current === request
                ) {
                    setSnapshot({
                        userId,
                        data,
                        error: null,
                    });
                }

                return data;
            } finally {
                if (syncRequestRef.current === request) {
                    syncRequestRef.current = null;

                    setRequestingUserId(null);

                    if (activeUserRef.current === userId) {
                        refreshStatus();
                    }
                }
            }
        })();

        return request.promise;
    }, [
        userId,
        canRequestSync,
        refreshStatus,
    ]);


    // ========================================================
    // STATUS POLLING
    // ========================================================

    useEffect(() => {
        if (!userId) {
            setSnapshot(null);
            return;
        }

        let isActive = true;
        let timeoutId = null;

        const controller = new AbortController();

        const generation =
            pollingGenerationRef.current;

        function isCurrentRequest() {
            return (
                isActive &&
                !controller.signal.aborted &&
                generation === pollingGenerationRef.current
            );
        }

        async function fetchStatus() {
            if (!isCurrentRequest()) {
                return;
            }

            try {
                const data = await garminApi.getStatus({
                    signal: controller.signal,
                });

                if (!isCurrentRequest()) {
                    return;
                }

                setSnapshot({
                    userId,
                    data,
                    error: null,
                });

                const interval = getPollingInterval(data);

                if (interval !== null) {
                    timeoutId = setTimeout(
                        fetchStatus,
                        interval,
                    );
                }
            } catch (err) {
                if (!isCurrentRequest()) {
                    return;
                }

                setSnapshot((previous) => ({
                    userId,
                    data:
                        previous?.userId === userId
                            ? previous.data
                            : null,
                    error: err,
                }));

                const responseStatus = err.response?.status;

                if (
                    responseStatus === 401 ||
                    responseStatus === 403
                ) {
                    return;
                }

                timeoutId = setTimeout(
                    fetchStatus,
                    POLLING_INTERVALS.error,
                );
            }
        }

        fetchStatus();

        return () => {
            isActive = false;

            controller.abort();

            if (timeoutId !== null) {
                clearTimeout(timeoutId);
            }
        };
    }, [userId, requestVersion]);


    // ========================================================
    // SYNC PROGRESS
    // ========================================================

    const syncStage = isWaiting
        ? 'waiting'
        : status?.sync_stage ?? 'idle';

    // Во время ожидания не показываем результаты
    // предыдущей синхронизации.

    const progressPercent = isWaiting
        ? null
        : status?.sync_progress_percent ?? null;

    const activitiesTotal = isWaiting
        ? null
        : status?.activities_total ?? null;

    const activitiesCompleted = isWaiting
        ? 0
        : status?.activities_completed ?? 0;

    const activitiesRemaining = isWaiting
        ? null
        : status?.activities_remaining ?? null;

    const activitiesProcessed = isWaiting
        ? 0
        : status?.activities_processed ?? 0;

    const activitiesSkipped = isWaiting
        ? 0
        : status?.activities_skipped ?? 0;

    const recordsUpdated =
        status?.records_updated ?? 0;

    const errorsCount = isWaiting
        ? 0
        : status?.errors_count ?? 0;


    // ========================================================
    // CONTEXT VALUE
    // ========================================================

    const contextValue = useMemo(
        () => ({
            status,
            error,
            isLoading,

            isConnected,
            isSyncing,
            isWaiting,
            isSyncActive,

            isRequestingSync,
            isManualPending,
            canRequestSync,

            syncStage,
            progressPercent,

            activitiesTotal,
            activitiesCompleted,
            activitiesRemaining,
            activitiesProcessed,
            activitiesSkipped,

            recordsUpdated,
            errorsCount,

            refreshStatus,
            requestSync,
        }),
        [
            status,
            error,
            isLoading,

            isConnected,
            isSyncing,
            isWaiting,
            isSyncActive,

            isRequestingSync,
            isManualPending,
            canRequestSync,

            syncStage,
            progressPercent,

            activitiesTotal,
            activitiesCompleted,
            activitiesRemaining,
            activitiesProcessed,
            activitiesSkipped,

            recordsUpdated,
            errorsCount,

            refreshStatus,
            requestSync,
        ],
    );

    return (
        <GarminSyncContext.Provider value={contextValue}>
            {children}
        </GarminSyncContext.Provider>
    );
}


// ============================================================
// HOOK
// ============================================================

export function useGarminSync() {
    const context = useContext(GarminSyncContext);

    if (!context) {
        throw new Error(
            'useGarminSync must be used within GarminSyncProvider',
        );
    }

    return context;
}