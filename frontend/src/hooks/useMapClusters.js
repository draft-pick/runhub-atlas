import { useMemo } from 'react';
import Supercluster from 'supercluster';


// ============================================================
// CONFIGURATION
// ============================================================

const MAX_CLUSTER_PHOTOS = 3;


// ============================================================
// PHOTO HELPERS
// ============================================================

function getMarkerPhoto(marker) {
    if (
        marker.effective_map_marker_type !== 'photo' ||
        !marker.cover_photo?.marker_url
    ) {
        return null;
    }

    return {
        id: marker.cover_photo.id,
        participation_id: marker.id,
        marker_url: marker.cover_photo.marker_url,
        status: marker.status,
    };
}


function mergeClusterPhotos(
    currentPhotos = [],
    incomingPhotos = [],
) {
    const result = [];
    const seenUrls = new Set();

    for (const photo of [
        ...currentPhotos,
        ...incomingPhotos,
    ]) {
        if (
            !photo?.marker_url ||
            seenUrls.has(photo.marker_url)
        ) {
            continue;
        }

        seenUrls.add(photo.marker_url);
        result.push(photo);

        if (result.length >= MAX_CLUSTER_PHOTOS) {
            break;
        }
    }

    return result;
}


// ============================================================
// CLUSTER OPTIONS
// ============================================================

const CLUSTER_OPTIONS = {
    radius: 60,
    maxZoom: 16,
    minPoints: 2,

    map: (properties) => ({
        raceCount: properties.raceCount,
        photos: [...(properties.photos ?? [])],
    }),

    reduce: (accumulated, properties) => {
        accumulated.raceCount += properties.raceCount;

        if (
            accumulated.photos.length <
            MAX_CLUSTER_PHOTOS
        ) {
            accumulated.photos = mergeClusterPhotos(
                accumulated.photos,
                properties.photos,
            );
        }
    },
};


// ============================================================
// MAP CLUSTERS HOOK
// ============================================================

export function useMapClusters(
    markers = [],
    bounds = null,
    zoom = 4,
) {

    // ========================================================
    // GROUP MARKERS BY COORDINATES
    // ========================================================

    const points = useMemo(() => {
        const groups = new Map();

        for (const marker of markers) {
            if (
                marker.latitude == null ||
                marker.longitude == null
            ) {
                continue;
            }

            const latitude = Number(marker.latitude);
            const longitude = Number(marker.longitude);

            if (
                !Number.isFinite(latitude) ||
                !Number.isFinite(longitude) ||
                Math.abs(latitude) > 90 ||
                Math.abs(longitude) > 180
            ) {
                continue;
            }

            const key = `${longitude}:${latitude}`;

            if (!groups.has(key)) {
                groups.set(key, {
                    longitude,
                    latitude,
                    markers: [],
                    photos: [],
                });
            }

            const group = groups.get(key);

            group.markers.push(marker);

            if (
                group.photos.length <
                MAX_CLUSTER_PHOTOS
            ) {
                const photo = getMarkerPhoto(marker);

                if (photo) {
                    group.photos = mergeClusterPhotos(
                        group.photos,
                        [photo],
                    );
                }
            }
        }

        return Array.from(groups.entries()).map(
            ([key, group]) => ({
                type: 'Feature',

                geometry: {
                    type: 'Point',
                    coordinates: [
                        group.longitude,
                        group.latitude,
                    ],
                },

                properties: {
                    cluster: false,
                    groupId: key,

                    raceCount: group.markers.length,

                    isGroup: group.markers.length > 1,

                    markers: group.markers,
                    marker: group.markers[0],

                    photos: group.photos,
                },
            }),
        );
    }, [markers]);


    // ========================================================
    // CLUSTER INDEX
    // ========================================================

    const clusterIndex = useMemo(() => {
        const index = new Supercluster(CLUSTER_OPTIONS);

        index.load(points);

        return index;
    }, [points]);


    // ========================================================
    // VISIBLE CLUSTERS
    // ========================================================

    const clusters = useMemo(() => {
        if (!bounds) {
            return [];
        }

        return clusterIndex.getClusters(
            bounds,
            Math.max(0, Math.floor(zoom)),
        );
    }, [clusterIndex, bounds, zoom]);


    // ========================================================
    // PUBLIC API
    // ========================================================

    return {
        clusters,
        clusterIndex,
    };
}