
import { Marker } from 'react-map-gl/maplibre';
import { FiFlag } from 'react-icons/fi';

import { raceStatusColors } from '@/theme/tokens';

export default function RaceMarker({
    marker,
    onClick,
}) {
    const color =
        raceStatusColors[marker.status] || '#94A3B8';

    const latitude = Number(marker.latitude);
    const longitude = Number(marker.longitude);

    if (
        marker.latitude == null ||
        marker.longitude == null ||
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        Math.abs(latitude) > 90 ||
        Math.abs(longitude) > 180
    ) {
        return null;
    }

    return (
        <Marker
            latitude={latitude}
            longitude={longitude}
            anchor="bottom"
        >
            <button
                type="button"
                className="atlas-race-marker"
                style={{
                    '--marker-color': color,
                }}
                aria-label={marker.race_details?.name}
                onClick={(event) => {
                    event.stopPropagation();
                    onClick?.(marker);
                }}
            >
                <span className="atlas-race-marker__body">
                    <FiFlag
                        size={20}
                        aria-hidden="true"
                    />
                </span>

                <span className="atlas-race-marker__pointer" />
            </button>
        </Marker>
    );
}
