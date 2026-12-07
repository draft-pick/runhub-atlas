import { useState } from 'react';

import { Marker } from 'react-map-gl/maplibre';
import { FiFlag } from 'react-icons/fi';

import { raceStatusColors } from '@/theme/tokens';


// ============================================================
// RACE MARKER
// ============================================================

export default function RaceMarker({
    marker,
    onClick,
}) {
    const [failedPhotoUrl, setFailedPhotoUrl] =
        useState(null);

    const color =
        raceStatusColors[marker.status] || '#94A3B8';

    const latitude = Number(marker.latitude);
    const longitude = Number(marker.longitude);


    // ========================================================
    // COORDINATES
    // ========================================================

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


    // ========================================================
    // PHOTO MARKER
    // ========================================================

    const photoUrl =
        marker.cover_photo?.marker_url ?? null;

    const isPhotoMarker =
        marker.effective_map_marker_type === 'photo' &&
        Boolean(photoUrl) &&
        failedPhotoUrl !== photoUrl;

    const className = [
        'atlas-race-marker',
        isPhotoMarker && 'atlas-race-marker--photo',
    ]
        .filter(Boolean)
        .join(' ');


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <Marker
            latitude={latitude}
            longitude={longitude}
            anchor="bottom"
        >
            <button
                type="button"
                className={className}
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
                    {isPhotoMarker ? (
                        <img
                            key={photoUrl}
                            className="atlas-race-marker__photo"
                            src={photoUrl}
                            alt=""
                            draggable={false}
                            decoding="async"
                            onError={() => {
                                setFailedPhotoUrl(photoUrl);
                            }}
                        />
                    ) : (
                        <FiFlag
                            size={20}
                            aria-hidden="true"
                        />
                    )}
                </span>

                <span
                    className="atlas-race-marker__pointer"
                    aria-hidden="true"
                />
            </button>
        </Marker>
    );
}