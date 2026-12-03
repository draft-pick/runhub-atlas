import '@/styles/location-picker.css';
import '@/config/maplibre';

import { useState } from 'react';
import { Button, Grid, Modal } from 'antd';
import Map, {
    Marker,
    NavigationControl,
} from 'react-map-gl/maplibre';
import {
    FiCheck,
    FiX,
    FiMapPin,
} from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/hooks/useTheme';

const { useBreakpoint } = Grid;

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

// ========================================================
// COORDINATE HELPERS
// ========================================================

function getCoordinates(latitude, longitude) {
    if (
        latitude == null ||
        longitude == null ||
        latitude === '' ||
        longitude === ''
    ) {
        return null;
    }

    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
    ) {
        return null;
    }

    return {
        latitude: lat,
        longitude: lng,
    };
}

// ========================================================
// LOCATION PICKER CONTENT
// ========================================================

function LocationPickerContent({
    latitude,
    longitude,
    onConfirm,
    onCancel,
}) {
    const { t } = useTranslation();
    const { isDark } = useTheme();
    const screens = useBreakpoint();

    const isMobile = !screens.md;

    const [coordinates, setCoordinates] = useState(
        () => getCoordinates(latitude, longitude),
    );

    const [initialViewState] = useState(() => {
        const initialCoordinates = getCoordinates(
            latitude,
            longitude,
        );

        return initialCoordinates
            ? {
                ...INITIAL_VIEW_STATE,
                ...initialCoordinates,
                zoom: 12,
            }
            : INITIAL_VIEW_STATE;
    });

    // ====================================================
    // MAP ACTIONS
    // ====================================================

    const updateCoordinates = (lngLat) => {
        const normalized = lngLat.wrap();

        const nextCoordinates = getCoordinates(
            normalized.lat,
            normalized.lng,
        );

        if (!nextCoordinates) return;

        setCoordinates({
            latitude: Number(
                nextCoordinates.latitude.toFixed(6),
            ),
            longitude: Number(
                nextCoordinates.longitude.toFixed(6),
            ),
        });
    };

    const handleMapClick = (event) => {
        updateCoordinates(event.lngLat);
    };

    const handleMarkerDrag = (event) => {
        updateCoordinates(event.lngLat);
    };

    const handleConfirm = () => {
        if (!coordinates) return;

        onConfirm?.(coordinates);
    };

    // ====================================================
    // RENDER
    // ====================================================

    return (
        <div className="atlas-location-picker">

            {/* Map */}

            <div
                className="atlas-location-picker__map"
                style={{
                    height: isMobile
                        ? '65dvh'
                        : 'min(60dvh, 560px)',
                }}
            >
                <Map
                    initialViewState={initialViewState}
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
                    dragRotate={false}
                    touchPitch={false}
                    cursor="crosshair"
                    onClick={handleMapClick}
                >
                    <NavigationControl
                        position="top-right"
                        showCompass={false}
                    />

                    {coordinates && (
                        <Marker
                            latitude={coordinates.latitude}
                            longitude={coordinates.longitude}
                            anchor="bottom"
                            draggable
                            onDragEnd={handleMarkerDrag}
                        >
                            <div className="atlas-location-picker__marker">
                                <FiMapPin size={32} />
                            </div>
                        </Marker>
                    )}
                </Map>

                <div className="atlas-location-picker__hint">
                    {t('races.locationPickerHint')}
                </div>
            </div>

            {/* Footer */}

            <div className="atlas-location-picker__footer">
                <div className="atlas-location-picker__coordinates">
                    <span>
                        {t('races.selectedCoordinates')}
                    </span>

                    <strong>
                        {coordinates
                            ? `${coordinates.latitude.toFixed(6)}, ${coordinates.longitude.toFixed(6)}`
                            : t('races.locationNotSet')}
                    </strong>
                </div>

                <div className="atlas-location-picker__actions">
                    <Button
                        type="default"
                        icon={<FiX size={22} />}
                        onClick={onCancel}
                        aria-label={t('actions.cancel')}
                    />

                    <Button
                        type="primary"
                        icon={<FiCheck size={22} />}
                        disabled={!coordinates}
                        onClick={handleConfirm}
                        aria-label={t('actions.save')}
                    />
                </div>
            </div>
        </div>
    );
}

// ========================================================
// LOCATION PICKER MODAL
// ========================================================

export default function LocationPicker({
    open,
    latitude = null,
    longitude = null,
    onConfirm,
    onCancel,
}) {
    const { t } = useTranslation();
    const screens = useBreakpoint();

    const isMobile = !screens.md;

    return (
        <Modal
            open={open}
            title={t('races.locationPickerTitle')}
            width={isMobile ? '100%' : 900}
            centered
            footer={null}
            closeIcon={<FiX size={20} />}
            onCancel={onCancel}
            destroyOnHidden
            maskClosable={false}
            zIndex={1200}
            className="atlas-location-picker-modal"
            styles={{
                body: {
                    padding: 0,
                },
            }}
        >
            {open && (
                <LocationPickerContent
                    latitude={latitude}
                    longitude={longitude}
                    onConfirm={onConfirm}
                    onCancel={onCancel}
                />
            )}
        </Modal>
    );
}
