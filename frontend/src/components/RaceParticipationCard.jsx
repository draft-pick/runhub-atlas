import { useState } from 'react';

import {
    Button,
    Card,
    Dropdown,
    Modal,
} from 'antd';

import {
    FiFlag,
    FiMoreVertical,
    FiEdit2,
    FiTrash2,
    FiMapPin,
    FiCheckCircle,
    FiCalendar,
    FiHeart,
    FiMinusCircle,
    FiXCircle,
    FiImage,
    FiChevronRight,
    FiClock,
    FiTarget,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import RaceGallery from '@/components/RaceGallery';

import { raceStatusColors } from '@/theme/tokens';

import {
    formatDistance,
    formatDuration,
    formatDate,
} from '@/utils/formatters';


// ============================================================
// STATUS ICONS
// ============================================================

const STATUS_ICONS = {
    finished: FiCheckCircle,
    planned: FiCalendar,
    wishlist: FiHeart,
    dns: FiMinusCircle,
    dnf: FiXCircle,
};


// ============================================================
// DISTANCE LABEL
// ============================================================

function getDistanceLabel(distance, locale, t) {
    if (distance == null) {
        return '—';
    }

    const value = Number(distance);

    if (!Number.isFinite(value)) {
        return '—';
    }

    if (Math.abs(value - 42.195) < 0.000001) {
        return t('races.distances.marathon', {
            defaultValue: locale === 'ru-RU'
                ? 'Марафон'
                : 'Marathon',
        });
    }

    if (Math.abs(value - 21.0975) < 0.000001) {
        return t('races.distances.halfMarathon', {
            defaultValue: locale === 'ru-RU'
                ? 'Полумарафон'
                : 'Half marathon',
        });
    }

    return `${formatDistance(value, locale)} ${t('units.km')}`;
}


// ============================================================
// TIME BADGE
// ============================================================

function TimeBadge({
    value,
    type,
    label,
}) {
    if (value == null || value <= 0) {
        return null;
    }

    const Icon = type === 'target'
        ? FiTarget
        : FiClock;

    return (
        <span
            className={[
                'atlas-participation-card__time-badge',
                `atlas-participation-card__time-badge--${type}`,
            ].join(' ')}
            title={label}
            aria-label={`${label}: ${formatDuration(value)}`}
        >
            <Icon
                size={12}
                aria-hidden="true"
            />

            <span>
                {formatDuration(value)}
            </span>
        </span>
    );
}


// ============================================================
// PARTICIPATION CARD
// ============================================================

export default function RaceParticipationCard({
    participation,
    onEdit,
    onDelete,
    onShowOnMap,
    onChange,
    editable = false,
}) {
    const { t, i18n } = useTranslation();

    const [galleryOpen, setGalleryOpen] =
        useState(false);

    const [galleryUpdate, setGalleryUpdate] =
        useState(null);

    const [failedCoverUrl, setFailedCoverUrl] =
        useState(null);


    // ========================================================
    // PARTICIPATION DATA
    // ========================================================

    const currentParticipation =
        galleryUpdate?.id === participation.id
            ? {
                ...participation,
                ...galleryUpdate.data,
            }
            : participation;

    const locale = i18n.language.startsWith('ru')
        ? 'ru-RU'
        : 'en-GB';

    const race = currentParticipation.race_details;

    const status = currentParticipation.status;

    const StatusIcon =
        STATUS_ICONS[status] || FiFlag;

    const statusColor =
        raceStatusColors[status] || '#94A3B8';

    const isFinished = status === 'finished';

    const distanceLabel = getDistanceLabel(
        currentParticipation.distance_km,
        locale,
        t,
    );


    // ========================================================
    // METADATA
    // ========================================================

    const date = currentParticipation.date
        ? formatDate(
            currentParticipation.date,
            locale,
            {
                month: 'short',
                year: undefined,
            },
        )
        : null;


    // ========================================================
    // COORDINATES
    // ========================================================

    const latitude =
        currentParticipation.latitude
        ?? currentParticipation.edition_details?.latitude
        ?? race?.latitude;

    const longitude =
        currentParticipation.longitude
        ?? currentParticipation.edition_details?.longitude
        ?? race?.longitude;

    const hasCoordinates =
        latitude != null && longitude != null;


    // ========================================================
    // GALLERY
    // ========================================================

    const photosCount =
        currentParticipation.photos_count
        ?? currentParticipation.photos?.length
        ?? 0;

    const hasPhotos = photosCount > 0;

    const showGallery = editable || hasPhotos;

    const coverPhoto =
        currentParticipation.cover_photo ?? null;

    const coverUrl =
        coverPhoto?.thumbnail_url ?? null;

    const hasCover =
        Boolean(coverUrl) &&
        failedCoverUrl !== coverUrl;

    function handleGalleryChange(
        gallery,
        participationId,
    ) {
        if (participationId !== participation.id) {
            return;
        }

        setGalleryUpdate({
            id: participationId,
            data: gallery,
        });

        onChange?.({
            ...participation,
            ...gallery,
        });
    }


    // ========================================================
    // MENU
    // ========================================================

    const menuItems = [
        {
            key: 'edit',

            label: t('actions.edit'),

            icon: <FiEdit2 size={16} />,

            disabled: !onEdit,

            onClick: () =>
                onEdit?.(currentParticipation),
        },

        ...(hasCoordinates && onShowOnMap
            ? [{
                key: 'map',

                label: t('races.showOnMap'),

                icon: <FiMapPin size={16} />,

                onClick: () =>
                    onShowOnMap(currentParticipation),
            }]
            : []),

        {
            type: 'divider',
        },

        {
            key: 'delete',

            label: t('actions.delete'),

            icon: <FiTrash2 size={16} />,

            danger: true,

            disabled: !onDelete,

            onClick: () =>
                onDelete?.(currentParticipation),
        },
    ];


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <>
            <Card
                className={[
                    'atlas-participation-card',
                    'atlas-participation-card--compact',
                    hasCover
                        ? 'atlas-participation-card--has-cover'
                        : '',
                ].filter(Boolean).join(' ')}
                style={{
                    '--race-color': statusColor,
                }}
            >

                {/* COVER */}

                {hasCover && (
                    <div
                        className="atlas-participation-card__cover"
                        aria-hidden="true"
                    >
                        <img
                            key={coverUrl}
                            src={coverUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            onError={() =>
                                setFailedCoverUrl(coverUrl)
                            }
                        />

                        <div className="atlas-participation-card__cover-overlay" />
                    </div>
                )}


                {/* HEADER */}

                <div className="atlas-participation-card__header">

                    <div
                        className="atlas-participation-card__icon"
                        role="img"
                        aria-label={t(`raceStatus.${status}`)}
                        title={t(`raceStatus.${status}`)}
                    >
                        <StatusIcon
                            size={18}
                            aria-hidden="true"
                        />
                    </div>


                    {/* TIME BADGES */}

                    <div className="atlas-participation-card__times">

                        {isFinished && (
                            <TimeBadge
                                type="result"
                                value={
                                    currentParticipation
                                        .finish_time_seconds
                                }
                                label={t('races.result')}
                            />
                        )}

                        <TimeBadge
                            type="target"
                            value={
                                currentParticipation
                                    .target_time_seconds
                            }
                            label={t('races.targetTime')}
                        />

                    </div>


                    {/* MENU */}

                    <Dropdown
                        menu={{ items: menuItems }}
                        trigger={['click']}
                        placement="bottomRight"
                    >
                        <Button
                            type="text"
                            icon={
                                <FiMoreVertical size={18} />
                            }
                            aria-label={t('races.menu')}
                        />
                    </Dropdown>

                </div>


                {/* RACE INFORMATION */}

                <div className="atlas-participation-card__heading">

                    <h3
                        className="atlas-participation-card__name"
                        title={race?.name}
                    >
                        {race?.name}
                    </h3>

                    {race?.city && (
                        <span className="atlas-participation-card__location">
                            {race.city}
                        </span>
                    )}

                    {date && (
                        <span className="atlas-participation-card__date">
                            {date}
                        </span>
                    )}

                </div>


                {/* DISTANCE */}

                <div className="atlas-participation-card__distance">
                    <span className="atlas-participation-card__distance-badge">
                        {distanceLabel}
                    </span>
                </div>


                {/* GALLERY BUTTON */}

                {showGallery && (
                    <button
                        type="button"
                        className="atlas-participation-card__gallery-button"
                        aria-label={t('races.gallery.title')}
                        aria-haspopup="dialog"
                        onClick={() =>
                            setGalleryOpen(true)
                        }
                    >
                        <FiImage size={16} />

                        <span className="atlas-participation-card__gallery-count">
                            {photosCount}
                        </span>

                        <span className="atlas-participation-card__gallery-spacer" />

                        <FiChevronRight size={16} />
                    </button>
                )}

            </Card>


            {/* GALLERY MODAL */}

            <Modal
                className="atlas-participation-gallery-modal"
                title={race?.name}
                open={galleryOpen}
                onCancel={() => setGalleryOpen(false)}
                footer={null}
                centered
                width={560}
                destroyOnHidden
            >
                <RaceGallery
                    key={currentParticipation.id}
                    participation={currentParticipation}
                    editable={editable}
                    onChange={handleGalleryChange}
                />
            </Modal>
        </>
    );
}