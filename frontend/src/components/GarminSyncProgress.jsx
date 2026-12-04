import { Progress } from 'antd';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';

import {
    FiRefreshCw,
    FiClock,
    FiAlertCircle,
    FiCheckCircle,
} from 'react-icons/fi';

import { useGarminSync } from '@/contexts/GarminSyncContext';

import '@/styles/garmin-sync-progress.css';


function SyncMetric({ label, value }) {
    return (
        <div className="atlas-sync-progress__metric">
            <span className="atlas-sync-progress__metric-label">
                {label}
            </span>

            <strong className="atlas-sync-progress__metric-value">
                {value ?? '—'}
            </strong>
        </div>
    );
}


export default function GarminSyncProgress({
    variant = 'default',
    className = '',
}) {
    const { t } = useTranslation();

    const {
        status,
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
    } = useGarminSync();

    const isCompact = variant === 'compact';
    const isDetailed = variant === 'detailed';

    const isFailed =
        !isSyncActive && status?.status === 'error';

    const isCompleted =
        !isSyncActive && status?.status === 'success';

    const hasProgress =
        !isWaiting &&
        progressPercent !== null &&
        activitiesTotal !== null;

    const showMetrics =
        isDetailed &&
        !isWaiting &&
        (
            hasProgress ||
            isFailed ||
            isCompleted
        );

    const currentStage = isWaiting
        ? 'waiting'
        : isFailed
            ? 'failed'
            : isCompleted
                ? 'completed'
                : syncStage;

    if (!isConnected) {
        return null;
    }

    if (
        !isSyncActive &&
        !(isDetailed && (isFailed || isCompleted))
    ) {
        return null;
    }

    const StatusIcon = isWaiting
        ? FiClock
        : isFailed
            ? FiAlertCircle
            : isCompleted
                ? FiCheckCircle
                : FiRefreshCw;

    const progressStatus = isFailed
        ? 'exception'
        : isCompleted
            ? 'success'
            : 'active';

    const metrics = [
        {
            key: 'total',
            value: activitiesTotal,
        },
        {
            key: 'completed',
            value: activitiesCompleted,
        },
        {
            key: 'processed',
            value: activitiesProcessed,
        },
        {
            key: 'remaining',
            value: activitiesRemaining,
        },
        {
            key: 'skipped',
            value: activitiesSkipped,
        },
        {
            key: 'recordsUpdated',
            value: recordsUpdated,
        },
    ];

    const rootClassName = [
        'atlas-sync-progress',
        `atlas-sync-progress--${variant}`,
        isFailed && 'atlas-sync-progress--failed',
        isCompleted && 'atlas-sync-progress--completed',
        className,
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <motion.section
            className={rootClassName}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            aria-label={t('garminSync.title')}
            aria-busy={isSyncActive}
        >
            {/* HEADER */}

            <div className="atlas-sync-progress__header">
                <div
                    className={[
                        'atlas-sync-progress__icon',
                        isSyncing &&
                        'atlas-sync-progress__icon--spinning',
                    ]
                        .filter(Boolean)
                        .join(' ')}
                    aria-hidden="true"
                >
                    <StatusIcon />
                </div>

                <div className="atlas-sync-progress__heading">
                    <div className="atlas-sync-progress__title">
                        {t('garminSync.title')}
                    </div>

                    <div
                        className="atlas-sync-progress__stage"
                        role="status"
                    >
                        {t(`garminSync.stages.${currentStage}`)}
                    </div>
                </div>

                {hasProgress && (
                    <div className="atlas-sync-progress__percent">
                        {progressPercent}%
                    </div>
                )}
            </div>


            {/* PROGRESS */}

            {hasProgress ? (
                <Progress
                    percent={progressPercent}
                    status={progressStatus}
                    showInfo={false}
                    strokeColor={
                        isFailed
                            ? 'var(--atlas-error)'
                            : isCompleted
                                ? 'var(--atlas-success)'
                                : 'var(--atlas-primary)'
                    }
                    trailColor="var(--atlas-border)"
                    size={['100%', isCompact ? 5 : 8]}
                    strokeLinecap="round"
                />
            ) : isSyncActive ? (
                <div
                    className="atlas-sync-progress__indeterminate"
                    role="progressbar"
                    aria-label={t('garminSync.title')}
                >
                    <div className="atlas-sync-progress__indeterminate-bar" />
                </div>
            ) : null}


            {/* COUNTERS */}

            {hasProgress && (
                <div className="atlas-sync-progress__counters">
                    <span>
                        {t('garminSync.activitiesProgress', {
                            completed: activitiesCompleted,
                            total: activitiesTotal,
                        })}
                    </span>

                    {!isCompact &&
                        activitiesRemaining !== null && (
                            <span>
                                {t('garminSync.remaining', {
                                    count: activitiesRemaining,
                                })}
                            </span>
                        )}
                </div>
            )}


            {/* DESCRIPTION */}

            {!isCompact && isSyncActive && (
                <div className="atlas-sync-progress__description">
                    {t(
                        `garminSync.descriptions.${currentStage}`,
                    )}
                </div>
            )}


            {/* DETAILED METRICS */}

            {showMetrics && (
                <div className="atlas-sync-progress__metrics">
                    {metrics.map(({ key, value }) => (
                        <SyncMetric
                            key={key}
                            label={t(`garminSync.metrics.${key}`)}
                            value={value}
                        />
                    ))}
                </div>
            )}


            {/* ERRORS */}

            {isDetailed && !isWaiting && errorsCount > 0 && (
                <div className="atlas-sync-progress__errors">
                    <FiAlertCircle />

                    <span>
                        {t('garminSync.metrics.errors')}
                    </span>

                    <strong>{errorsCount}</strong>
                </div>
            )}


            {/* BACKGROUND SYNC NOTICE */}

            {isDetailed && isSyncActive && (
                <div className="atlas-sync-progress__notice">
                    <FiClock />

                    <span>
                        {t('garminSync.backgroundNotice')}
                    </span>
                </div>
            )}
        </motion.section>
    );
}