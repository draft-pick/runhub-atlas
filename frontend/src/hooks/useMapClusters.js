
import { useMemo } from 'react';
import Supercluster from 'supercluster';

const CLUSTER_OPTIONS = {
    radius: 60,
    maxZoom: 16,
    minPoints: 2,
    map: (properties) => ({
        raceCount: properties.raceCount,
    }),
    reduce: (accumulated, properties) => {
        accumulated.raceCount += properties.raceCount;
    },
};

export function useMapClusters(
    markers = [],
    bounds = null,
    zoom = 4,
) {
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
                });
            }

            groups.get(key).markers.push(marker);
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
                },
            }),
        );
    }, [markers]);

    const clusterIndex = useMemo(() => {
        const index = new Supercluster(CLUSTER_OPTIONS);

        index.load(points);

        return index;
    }, [points]);

    const clusters = useMemo(() => {
        if (!bounds) {
            return [];
        }

        return clusterIndex.getClusters(
            bounds,
            Math.max(0, Math.floor(zoom)),
        );
    }, [clusterIndex, bounds, zoom]);

    return {
        clusters,
        clusterIndex,
    };
}
