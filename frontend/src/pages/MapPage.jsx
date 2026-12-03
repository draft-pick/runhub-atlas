
import { useState } from 'react';
import { Alert } from 'antd';
import { FiSliders } from 'react-icons/fi';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

import AtlasMap from '@/components/AtlasMap';
import RaceCard from '@/components/RaceCard';
import ClusterCard from '@/components/ClusterCard';
import AtlasLoader from '@/components/AtlasLoader';
import MapFilters from '@/components/MapFilters';

import { useMapMarkers } from '@/hooks/useMapMarkers';
import { useMapFilters } from '@/hooks/useMapFilters';
import useMinimumLoading from '@/hooks/useMinimumLoading';

import '@/styles/map.css';

export default function MapPage() {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotion();

    const [selectedMarker, setSelectedMarker] = useState(null);
    const [selectedCluster, setSelectedCluster] = useState(null);
    const [filtersOpen, setFiltersOpen] = useState(false);

    const mapFilters = useMapFilters();

    const {
        markers,
        isLoading,
        error,
    } = useMapMarkers(mapFilters.params);

    const showLoader = useMinimumLoading(isLoading);

    const isCardOpen = Boolean(
        selectedMarker || selectedCluster,
    );

    const handleMarkerClick = (marker) => {
        setFiltersOpen(false);
        setSelectedCluster(null);
        setSelectedMarker(marker);
    };

    const handleClusterClick = (clusterMarkers) => {
        if (!clusterMarkers?.length) {
            return;
        }

        setFiltersOpen(false);
        setSelectedMarker(null);
        setSelectedCluster(clusterMarkers);
    };

    const handleCloseCard = () => {
        setSelectedMarker(null);
        setSelectedCluster(null);
    };

    const handleToggleFilters = () => {
        handleCloseCard();
        setFiltersOpen((previous) => !previous);
    };

    const handleCloseFilters = () => {
        setFiltersOpen(false);
    };

    return (
        <section className="atlas-map-page">
            <div className="atlas-map-page__canvas">
                <AtlasMap
                    markers={markers}
                    onMarkerClick={handleMarkerClick}
                    onClusterClick={handleClusterClick}
                />
            </div>

            {/* Filter button */}

            <motion.button
                type="button"
                className={[
                    'atlas-map-page__filter-button',
                    filtersOpen || mapFilters.hasActiveFilters
                        ? 'atlas-map-page__filter-button--active'
                        : '',
                ].filter(Boolean).join(' ')}
                onClick={handleToggleFilters}
                whileTap={
                    reduceMotion
                        ? undefined
                        : { scale: 0.92 }
                }
                aria-label={t('actions.filter')}
                aria-expanded={filtersOpen}
            >
                <FiSliders size={22} />

                <AnimatePresence>
                    {mapFilters.hasActiveFilters && (
                        <motion.span
                            key="filter-count"
                            className="atlas-map-page__filter-count"
                            initial={{
                                opacity: 0,
                                scale: reduceMotion ? 1 : 0,
                            }}
                            animate={{
                                opacity: 1,
                                scale: 1,
                            }}
                            exit={{
                                opacity: 0,
                                scale: reduceMotion ? 1 : 0,
                            }}
                            transition={{
                                duration: reduceMotion ? 0 : 0.2,
                            }}
                        >
                            {mapFilters.activeCount}
                        </motion.span>
                    )}
                </AnimatePresence>
            </motion.button>

            {/* Filters panel */}

            <AnimatePresence>
                {filtersOpen && (
                    <motion.div
                        key="map-filters"
                        className="atlas-map-page__filters"
                        initial={{
                            opacity: 0,
                            y: reduceMotion ? 0 : 12,
                            scale: reduceMotion ? 1 : 0.97,
                        }}
                        animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                        }}
                        exit={{
                            opacity: 0,
                            y: reduceMotion ? 0 : 12,
                            scale: reduceMotion ? 1 : 0.97,
                        }}
                        transition={
                            reduceMotion
                                ? { duration: 0 }
                                : {
                                    type: 'spring',
                                    stiffness: 350,
                                    damping: 30,
                                    mass: 0.8,
                                }
                        }
                    >
                        <MapFilters
                            {...mapFilters}
                            onClose={handleCloseFilters}
                        />
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Loading */}

            {showLoader && (
                <div className="atlas-map-page__loading">
                    <AtlasLoader
                        size="medium"
                        showBrand
                        showText
                    />
                </div>
            )}

            {/* Error */}

            {error && (
                <div className="atlas-map-page__error">
                    <Alert
                        type="error"
                        showIcon
                        message={t(
                            error.response
                                ? 'errors.generic'
                                : 'errors.network'
                        )}
                    />
                </div>
            )}

            {/* Cards backdrop */}

            <AnimatePresence>
                {isCardOpen && (
                    <motion.button
                        key="map-backdrop"
                        type="button"
                        className="atlas-map-page__backdrop"
                        onClick={handleCloseCard}
                        aria-hidden="true"
                        tabIndex={-1}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{
                            duration: reduceMotion ? 0 : 0.25,
                        }}
                        style={{ animation: 'none' }}
                    />
                )}
            </AnimatePresence>

            {/* Race and cluster cards */}

            <AnimatePresence>
                {isCardOpen && (
                    <motion.div
                        key="map-card"
                        className="atlas-map-page__race-card"
                        initial={{
                            opacity: 0,
                            y: reduceMotion ? 0 : 20,
                            scale: reduceMotion ? 1 : 0.96,
                        }}
                        animate={{
                            opacity: 1,
                            y: 0,
                            scale: 1,
                        }}
                        exit={{
                            opacity: 0,
                            y: reduceMotion ? 0 : 12,
                            scale: reduceMotion ? 1 : 0.98,
                        }}
                        transition={
                            reduceMotion
                                ? { duration: 0 }
                                : {
                                    type: 'spring',
                                    stiffness: 350,
                                    damping: 30,
                                    mass: 0.8,
                                }
                        }
                        style={{ animation: 'none' }}
                    >
                        <AnimatePresence
                            mode="wait"
                            initial={false}
                        >
                            {selectedCluster ? (
                                <motion.div
                                    key="cluster-card"
                                    initial={{
                                        opacity: 0,
                                        x: reduceMotion ? 0 : -12,
                                    }}
                                    animate={{
                                        opacity: 1,
                                        x: 0,
                                    }}
                                    exit={{
                                        opacity: 0,
                                        x: reduceMotion ? 0 : -12,
                                    }}
                                    transition={{
                                        duration: reduceMotion
                                            ? 0
                                            : 0.18,
                                    }}
                                >
                                    <ClusterCard
                                        markers={selectedCluster}
                                        onMarkerClick={handleMarkerClick}
                                        onClose={handleCloseCard}
                                    />
                                </motion.div>
                            ) : selectedMarker ? (
                                <motion.div
                                    key={`race-card-${selectedMarker.id}`}
                                    initial={{
                                        opacity: 0,
                                        x: reduceMotion ? 0 : 12,
                                    }}
                                    animate={{
                                        opacity: 1,
                                        x: 0,
                                    }}
                                    exit={{
                                        opacity: 0,
                                        x: reduceMotion ? 0 : 12,
                                    }}
                                    transition={{
                                        duration: reduceMotion
                                            ? 0
                                            : 0.18,
                                    }}
                                >
                                    <RaceCard
                                        marker={selectedMarker}
                                        onClose={handleCloseCard}
                                    />
                                </motion.div>
                            ) : null}
                        </AnimatePresence>
                    </motion.div>
                )}
            </AnimatePresence>
        </section>
    );
}
