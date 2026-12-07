import '@/config/maplibre';

import { useCallback, useRef, useState } from 'react';
import Map from 'react-map-gl/maplibre';
import { useReducedMotion } from 'motion/react';

import RaceMarker from '@/components/RaceMarker';
import ClusterMarker from '@/components/ClusterMarker';

import { useTheme } from '@/hooks/useTheme';
import { useMapClusters } from '@/hooks/useMapClusters';


// ============================================================
// CONFIGURATION
// ============================================================

const MAP_STYLES = {
    light: 'https://tiles.openfreemap.org/styles/positron',
    dark: 'https://tiles.openfreemap.org/styles/dark',
};

const INITIAL_VIEW_STATE = {
    longitude: 37.6176,
    latitude: 55.7558,
    zoom: 4,
    pitch: 0,
    bearing: 0,
};

const MAX_ZOOM = 19;


// ============================================================
// ATLAS MAP
// ============================================================

export default function AtlasMap({
    markers = [],
    onMarkerClick,
    onClusterClick,
}) {
    const { isDark } = useTheme();
    const reduceMotion = useReducedMotion();

    const mapRef = useRef(null);

    const [viewport, setViewport] = useState({
        bounds: null,
        zoom: INITIAL_VIEW_STATE.zoom,
    });

    const { clusters, clusterIndex } = useMapClusters(
        markers,
        viewport.bounds,
        viewport.zoom,
    );


    // ========================================================
    // VIEWPORT
    // ========================================================

    const updateViewport = useCallback(() => {
        const map = mapRef.current;

        if (!map) {
            return;
        }

        const bounds = map.getBounds();

        if (!bounds) {
            return;
        }

        setViewport({
            bounds: [
                bounds.getWest(),
                bounds.getSouth(),
                bounds.getEast(),
                bounds.getNorth(),
            ],
            zoom: map.getZoom(),
        });
    }, []);


    // ========================================================
    // CLUSTER INTERACTION
    // ========================================================

    const handleClusterClick = useCallback(
        (feature) => {
            const map = mapRef.current;

            if (!map) {
                return;
            }

            const properties = feature.properties;

            // Соревнования с одинаковыми координатами.

            if (properties.isGroup) {
                onClusterClick?.(properties.markers);
                return;
            }

            // Географический кластер.

            if (properties.cluster) {
                const [longitude, latitude] =
                    feature.geometry.coordinates;

                const expansionZoom =
                    clusterIndex.getClusterExpansionZoom(
                        properties.cluster_id,
                    );

                // Если дальнейшее приближение невозможно,
                // открываем список всех соревнований.

                if (
                    expansionZoom > MAX_ZOOM ||
                    map.getZoom() >= MAX_ZOOM
                ) {
                    const leaves = clusterIndex.getLeaves(
                        properties.cluster_id,
                        Infinity,
                    );

                    const clusterMarkers = leaves.flatMap(
                        (leaf) => leaf.properties.markers,
                    );

                    onClusterClick?.(clusterMarkers);
                    return;
                }

                map.easeTo({
                    center: [longitude, latitude],
                    zoom: Math.min(
                        expansionZoom,
                        MAX_ZOOM,
                    ),
                    duration: reduceMotion ? 0 : 650,
                });
            }
        },
        [
            clusterIndex,
            onClusterClick,
            reduceMotion,
        ],
    );


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <Map
            ref={mapRef}
            initialViewState={INITIAL_VIEW_STATE}
            mapStyle={
                isDark
                    ? MAP_STYLES.dark
                    : MAP_STYLES.light
            }
            style={{
                width: '100%',
                height: '100%',
            }}
            minZoom={1}
            maxZoom={MAX_ZOOM}
            attributionControl={{
                compact: true,
            }}
            renderWorldCopies={false}
            onLoad={updateViewport}
            onMove={updateViewport}
            onResize={updateViewport}
        >
            {clusters.map((feature) => {
                const [longitude, latitude] =
                    feature.geometry.coordinates;

                const properties = feature.properties;


                // ============================================
                // CLUSTER MARKER
                // ============================================

                if (
                    properties.cluster ||
                    properties.isGroup
                ) {
                    const key = properties.cluster
                        ? `cluster-${properties.cluster_id}`
                        : `group-${properties.groupId}`;

                    return (
                        <ClusterMarker
                            key={key}
                            longitude={longitude}
                            latitude={latitude}
                            count={properties.raceCount}
                            photos={properties.photos ?? []}
                            onClick={() =>
                                handleClusterClick(feature)
                            }
                        />
                    );
                }


                // ============================================
                // INDIVIDUAL RACE MARKER
                // ============================================

                const marker = properties.marker;

                return (
                    <RaceMarker
                        key={`race-${marker.id}`}
                        marker={marker}
                        onClick={onMarkerClick}
                    />
                );
            })}
        </Map>
    );
}