import '@/styles/map-race-gallery.css';
import {
    useEffect,
    useState,
} from 'react';

import {
    Alert,
    Button,
    Card,
    Divider,
    Flex,
    Spin,
    Typography,
} from 'antd';

import {
    FiFlag,
    FiX,
    FiCalendar,
    FiMapPin,
    FiUser,
    FiImage,
    FiChevronDown,
    FiRefreshCw,
} from 'react-icons/fi';

import {
    AnimatePresence,
    motion,
    useReducedMotion,
} from 'motion/react';

import { useTranslation } from 'react-i18next';

import RaceGallery from '@/components/RaceGallery';

import { racesApi } from '@/api/races';

import { raceStatusColors } from '@/theme/tokens';

const { Title, Text } = Typography;


// ============================================================
// MAP RACE GALLERY
// ============================================================

function MapRaceGallery({
    marker,
}) {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotion();

    const [expanded, setExpanded] = useState(false);
    const [photos, setPhotos] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const [retryCount, setRetryCount] = useState(0);

    const participationId = marker.id;
    const photosCount = Number(marker.photos_count ?? 0);

    const hasLoaded = photos !== null;


    // ========================================================
    // LOAD PHOTOS ON DEMAND
    // ========================================================

    useEffect(() => {
        if (
            !expanded ||
            hasLoaded ||
            !participationId ||
            photosCount === 0
        ) {
            return;
        }

        const controller = new AbortController();

        let active = true;

        async function loadPhotos() {
            setLoading(true);
            setError(false);

            try {
                const data =
                    await racesApi.getParticipationPhotos(
                        participationId,
                        {
                            signal: controller.signal,
                        },
                    );

                if (!active) {
                    return;
                }

                if (!Array.isArray(data)) {
                    throw new Error(
                        'Invalid photo gallery response',
                    );
                }

                setPhotos(data);
            } catch {
                if (
                    active &&
                    !controller.signal.aborted
                ) {
                    setError(true);
                }
            } finally {
                if (active) {
                    setLoading(false);
                }
            }
        }

        loadPhotos();

        return () => {
            active = false;
            controller.abort();
        };
    }, [
        expanded,
        hasLoaded,
        participationId,
        photosCount,
        retryCount,
    ]);


    // ========================================================
    // GALLERY DATA
    // ========================================================

    if (!photosCount) {
        return null;
    }

    const galleryParticipation = photos !== null
        ? {
            ...marker,
            photos,
            photos_count: photos.length,
            cover_photo:
                photos.find((photo) => photo.is_cover)
                ?? photos[0]
                ?? null,
        }
        : null;

    const displayCount =
        photos?.length ?? photosCount;


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <div className="atlas-race-card__gallery">
            <Divider style={{ margin: '0 0 12px' }} />

            <button
                type="button"
                className={[
                    'atlas-race-card__gallery-toggle',
                    expanded &&
                    'atlas-race-card__gallery-toggle--expanded',
                ]
                    .filter(Boolean)
                    .join(' ')}
                aria-expanded={expanded}
                onClick={() =>
                    setExpanded((previous) => !previous)
                }
            >
                <span className="atlas-race-card__gallery-info">
                    <FiImage size={20} />

                    <span className="atlas-race-card__gallery-label">
                        {t('races.gallery.title')}
                    </span>

                    <span className="atlas-race-card__gallery-count">
                        {displayCount}
                    </span>
                </span>

                <motion.span
                    className="atlas-race-card__gallery-chevron"
                    animate={{
                        rotate: expanded ? 180 : 0,
                    }}
                    transition={{
                        duration: reduceMotion ? 0 : 0.2,
                    }}
                    aria-hidden="true"
                >
                    <FiChevronDown size={18} />
                </motion.span>
            </button>

            <AnimatePresence initial={false}>
                {expanded && (
                    <motion.div
                        className="atlas-race-card__gallery-content"
                        initial={{
                            height: 0,
                            opacity: 0,
                        }}
                        animate={{
                            height: 'auto',
                            opacity: 1,
                        }}
                        exit={{
                            height: 0,
                            opacity: 0,
                        }}
                        transition={{
                            duration: reduceMotion ? 0 : 0.25,
                        }}
                        style={{
                            overflow: 'hidden',
                        }}
                    >
                        {loading && (
                            <div className="atlas-race-card__gallery-loading">
                                <Spin />
                            </div>
                        )}

                        {!loading && error && (
                            <Alert
                                type="error"
                                showIcon
                                message={t(
                                    'races.gallery.errors.network',
                                )}
                                action={
                                    <Button
                                        type="text"
                                        icon={<FiRefreshCw />}
                                        aria-label={t(
                                            'actions.retry',
                                            {
                                                defaultValue:
                                                    'Retry',
                                            },
                                        )}
                                        onClick={() =>
                                            setRetryCount(
                                                (value) => value + 1,
                                            )
                                        }
                                    />
                                }
                            />
                        )}

                        {!loading &&
                            !error &&
                            galleryParticipation &&
                            photos.length > 0 && (
                                <RaceGallery
                                    participation={
                                        galleryParticipation
                                    }
                                    editable={false}
                                />
                            )}

                        {!loading &&
                            !error &&
                            photos !== null &&
                            photos.length === 0 && (
                                <Text type="secondary">
                                    {t('races.gallery.empty')}
                                </Text>
                            )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}


// ============================================================
// RACE CARD
// ============================================================

export default function RaceCard({
    marker,
    onClose,
}) {
    const { t, i18n } = useTranslation();

    if (!marker) {
        return null;
    }

    const race = marker.race_details;
    const athlete = marker.athlete_details;

    const color =
        raceStatusColors[marker.status] || '#94A3B8';

    const athleteName = [
        athlete?.first_name,
        athlete?.last_name,
    ]
        .filter(Boolean)
        .join(' ') || athlete?.username;

    const locale =
        i18n.resolvedLanguage === 'en'
            ? 'en-GB'
            : 'ru-RU';

    const formattedDate = marker.date
        ? new Intl.DateTimeFormat(locale, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            timeZone: 'UTC',
        }).format(new Date(marker.date))
        : '—';

    const distance = marker.distance_km != null
        ? new Intl.NumberFormat(locale, {
            maximumFractionDigits: 3,
        }).format(Number(marker.distance_km))
        : '—';


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <Card className="atlas-race-card">
            <Flex vertical gap={16}>

                {/* Race header */}

                <Flex align="start" gap={12}>
                    <div
                        className="atlas-race-card__icon"
                        style={{
                            '--race-color': color,
                        }}
                    >
                        <FiFlag size={24} />
                    </div>

                    <Flex
                        vertical
                        gap={4}
                        flex={1}
                        style={{ minWidth: 0 }}
                    >
                        <Title
                            level={5}
                            style={{ margin: 0 }}
                        >
                            {race?.name}
                        </Title>

                        <Flex align="center" gap={6}>
                            <FiMapPin />

                            <Text type="secondary">
                                {[
                                    race?.city,
                                    race?.country,
                                ]
                                    .filter(Boolean)
                                    .join(', ')}
                            </Text>
                        </Flex>
                    </Flex>

                    <Button
                        type="text"
                        icon={<FiX size={20} />}
                        aria-label={t('actions.close')}
                        onClick={onClose}
                    />
                </Flex>


                {/* Status and date */}

                <Flex
                    align="center"
                    justify="space-between"
                    gap={8}
                    wrap="wrap"
                >
                    <span
                        className="atlas-race-card__status"
                        style={{
                            '--race-color': color,
                        }}
                    >
                        {t(`raceStatus.${marker.status}`)}
                    </span>

                    <Flex align="center" gap={6}>
                        <FiCalendar />

                        <Text type="secondary">
                            {formattedDate}
                        </Text>
                    </Flex>
                </Flex>

                <Divider style={{ margin: 0 }} />


                {/* Distance */}

                <Flex align="baseline" gap={8}>
                    <span className="atlas-race-card__distance">
                        {distance}
                    </span>

                    <Text type="secondary">
                        {t('units.km')}
                    </Text>
                </Flex>

                <Divider style={{ margin: 0 }} />


                {/* Athlete */}

                <Flex align="center" gap={8}>
                    <FiUser size={16} />

                    <Text>{athleteName}</Text>
                </Flex>


                {/* Read-only photo gallery */}

                <MapRaceGallery
                    key={marker.id}
                    marker={marker}
                />

            </Flex>
        </Card>
    );
}