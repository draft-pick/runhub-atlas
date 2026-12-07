import { useState } from 'react';

import { Button, Card } from 'antd';

import {
    FiX,
    FiChevronRight,
    FiFlag,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import { raceStatusColors } from '@/theme/tokens';


// ============================================================
// RACE THUMBNAIL
// ============================================================

function RaceThumbnail({
    marker,
    statusLabel,
}) {
    const [failedPhotoUrl, setFailedPhotoUrl] =
        useState(null);

    const photoUrl =
        marker.cover_photo?.thumbnail_url ?? null;

    const hasPhoto =
        Boolean(photoUrl) &&
        failedPhotoUrl !== photoUrl;

    const className = [
        'atlas-cluster-card__icon',
        hasPhoto && 'atlas-cluster-card__icon--photo',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <span
            className={className}
            role="img"
            aria-label={statusLabel}
        >
            {hasPhoto ? (
                <img
                    key={photoUrl}
                    className="atlas-cluster-card__photo"
                    src={photoUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    onError={() =>
                        setFailedPhotoUrl(photoUrl)
                    }
                />
            ) : (
                <FiFlag
                    size={20}
                    aria-hidden="true"
                />
            )}
        </span>
    );
}


// ============================================================
// CLUSTER CARD
// ============================================================

export default function ClusterCard({
    markers = [],
    onMarkerClick,
    onClose,
}) {
    const { t, i18n } = useTranslation();

    const locale = i18n.language.startsWith('ru')
        ? 'ru-RU'
        : 'en-GB';

    const dateFormatter = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });

    const distanceFormatter = new Intl.NumberFormat(locale, {
        maximumFractionDigits: 3,
    });

    const sortedMarkers = [...markers].sort(
        (a, b) =>
            (b.date || '').localeCompare(a.date || ''),
    );


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <Card className="atlas-cluster-card">

            {/* Header */}

            <div className="atlas-cluster-card__header">
                <div className="atlas-cluster-card__heading">
                    <FiFlag size={20} />

                    <h3>{t('navigation.races')}</h3>

                    <span className="atlas-cluster-card__count">
                        {markers.length}
                    </span>
                </div>

                <Button
                    type="text"
                    icon={<FiX size={20} />}
                    onClick={onClose}
                    aria-label={t('actions.close')}
                />
            </div>


            {/* Race list */}

            <div className="atlas-cluster-card__list">
                {sortedMarkers.map((marker) => {
                    const race = marker.race_details;
                    const athlete = marker.athlete_details;

                    const athleteName = [
                        athlete?.first_name,
                        athlete?.last_name,
                    ]
                        .filter(Boolean)
                        .join(' ') || athlete?.username;

                    const color =
                        raceStatusColors[marker.status]
                        || '#94A3B8';

                    const date = marker.date
                        ? dateFormatter.format(
                            new Date(marker.date),
                        )
                        : '—';

                    const distance =
                        marker.distance_km != null
                            ? `${distanceFormatter.format(
                                Number(marker.distance_km),
                            )} ${t('units.km')}`
                            : '—';

                    return (
                        <button
                            key={marker.id}
                            type="button"
                            className="atlas-cluster-card__item"
                            onClick={() =>
                                onMarkerClick?.(marker)
                            }
                            style={{
                                '--race-color': color,
                            }}
                        >
                            {/* Race thumbnail */}

                            <RaceThumbnail
                                marker={marker}
                                statusLabel={t(
                                    `raceStatus.${marker.status}`,
                                )}
                            />


                            {/* Race information */}

                            <span className="atlas-cluster-card__info">
                                <span className="atlas-cluster-card__name">
                                    {race?.name}
                                </span>

                                <span className="atlas-cluster-card__details">
                                    {date} · {distance}
                                </span>

                                <span className="atlas-cluster-card__athlete">
                                    {athleteName}
                                </span>
                            </span>


                            {/* Navigation arrow */}

                            <FiChevronRight
                                size={18}
                                className="atlas-cluster-card__arrow"
                                aria-hidden="true"
                            />
                        </button>
                    );
                })}
            </div>
        </Card>
    );
}