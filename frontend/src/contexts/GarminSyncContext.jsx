import {
    createContext,
    useContext,
    useState,
    useEffect,
    useCallback,
    useMemo,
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

function isWaitingForSync(status) {
    return Boolean(
        status?.is_connected &&
        status?.sync_enabled &&
        !status?.initial_sync_completed &&
        !status?.key_expired &&
        status?.key_status !== 'invalid' &&
        status?.status === 'idle'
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

export function GarminSyncProvider({ children }) {
    const { user, isAuthenticated } = useContext(AuthContext);

    const userId = isAuthenticated ? user?.id : null;

    const [snapshot, setSnapshot] = useState(null);
    const [requestVersion, setRequestVersion] = useState(0);

    const refreshStatus = useCallback(() => {
        setRequestVersion((version) => version + 1);
    }, []);

    useEffect(() => {
        if (!userId) {
            setSnapshot(null);
            return;
        }

        let isActive = true;
        let timeoutId = null;

        const controller = new AbortController();

        async function fetchStatus() {
            try {
                const data = await garminApi.getStatus({
                    signal: controller.signal,
                });

                if (!isActive) {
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
                if (!isActive || controller.signal.aborted) {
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

    const isSyncing =
        status?.status === 'syncing';

    const isWaiting = isWaitingForSync(status);

    const isSyncActive =
        isSyncing || isWaiting;

    const syncStage = isWaiting
        ? 'waiting'
        : status?.sync_stage ?? 'idle';

    const progressPercent =
        status?.sync_progress_percent ?? null;

    const activitiesTotal =
        status?.activities_total ?? null;

    const activitiesCompleted =
        status?.activities_completed ?? 0;

    const activitiesRemaining =
        status?.activities_remaining ?? null;

    const activitiesProcessed =
        status?.activities_processed ?? 0;

    const activitiesSkipped =
        status?.activities_skipped ?? 0;

    const recordsUpdated =
        status?.records_updated ?? 0;

    const errorsCount =
        status?.errors_count ?? 0;

    const contextValue = useMemo(
        () => ({
            status,
            error,
            isLoading,

            isConnected,
            isSyncing,
            isWaiting,
            isSyncActive,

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
        }),
        [
            status,
            error,
            isLoading,

            isConnected,
            isSyncing,
            isWaiting,
            isSyncActive,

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
        ],
    );

    return (
        <GarminSyncContext.Provider value={contextValue}>
            {children}
        </GarminSyncContext.Provider>
    );
}

export function useGarminSync() {
    const context = useContext(GarminSyncContext);

    if (!context) {
        throw new Error(
            'useGarminSync must be used within GarminSyncProvider',
        );
    }

    return context;
}