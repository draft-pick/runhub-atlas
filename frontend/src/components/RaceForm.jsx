
import { useEffect, useState } from 'react';
import { App, Button, Form, Input } from 'antd';
import {
    FiCheck,
    FiX,
    FiMapPin,
    FiSearch,
    FiMap,
} from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import LocationPicker from '@/components/LocationPicker';

import { racesApi } from '@/api/races';

import '@/styles/race-participation-form.css';

const INITIAL_VALUES = {
    name: '',
    country: '',
    city: '',
    website: '',
    description: '',
    latitude: null,
    longitude: null,
};

export default function RaceForm({
    race = null,
    initialName = '',
    isSaving = false,
    onSubmit,
    onCancel,
}) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const [form] = Form.useForm();

    const [isGeocoding, setIsGeocoding] =
        useState(false);

    const [locationName, setLocationName] =
        useState('');

    const [locationPickerOpen, setLocationPickerOpen] =
        useState(false);

    const country = Form.useWatch('country', form);
    const city = Form.useWatch('city', form);
    const latitude = Form.useWatch('latitude', form);
    const longitude = Form.useWatch('longitude', form);

    const hasCoordinates =
        latitude != null &&
        longitude != null &&
        latitude !== '' &&
        longitude !== '' &&
        Number.isFinite(Number(latitude)) &&
        Number.isFinite(Number(longitude));

    const canGeocode =
        Boolean(country?.trim()) &&
        Boolean(city?.trim()) &&
        !isSaving &&
        !isGeocoding &&
        !locationPickerOpen;

    // ========================================================
    // INITIAL VALUES
    // ========================================================

    useEffect(() => {
        form.resetFields();
        setLocationName('');
        setLocationPickerOpen(false);

        form.setFieldsValue(
            race
                ? {
                    name: race.name ?? '',
                    country: race.country ?? '',
                    city: race.city ?? '',
                    website: race.website ?? '',
                    description: race.description ?? '',
                    latitude: race.latitude ?? null,
                    longitude: race.longitude ?? null,
                }
                : {
                    ...INITIAL_VALUES,
                    name: initialName,
                },
        );
    }, [form, race, initialName]);

    const requiredRule = {
        required: true,
        whitespace: true,
        message: t('errors.required'),
    };

    // ========================================================
    // LOCATION CHANGES
    // ========================================================

    const handleValuesChange = (changedValues) => {
        if (
            Object.hasOwn(changedValues, 'country') ||
            Object.hasOwn(changedValues, 'city')
        ) {
            form.setFieldsValue({
                latitude: null,
                longitude: null,
            });

            setLocationName('');
        }
    };

    // ========================================================
    // GEOCODING
    // ========================================================

    const handleGeocode = async () => {
        if (!canGeocode) return;

        const searchCountry = country.trim();
        const searchCity = city.trim();

        setIsGeocoding(true);

        try {
            const result = await racesApi.geocodeCity(
                searchCountry,
                searchCity,
            );

            // Ignore outdated results.

            if (
                form.getFieldValue('country')?.trim() !==
                    searchCountry ||
                form.getFieldValue('city')?.trim() !==
                    searchCity
            ) {
                return;
            }

            form.setFieldsValue({
                latitude: result.latitude,
                longitude: result.longitude,
            });

            setLocationName(
                result.display_name ?? '',
            );

            message.success(
                t('races.geocodingSuccess'),
            );
        } catch (error) {
            const status = error.response?.status;

            message.error(
                t(
                    status === 404
                        ? 'races.geocodingNotFound'
                        : 'races.geocodingError',
                ),
            );
        } finally {
            setIsGeocoding(false);
        }
    };

    // ========================================================
    // MANUAL LOCATION PICKER
    // ========================================================

    const handleOpenLocationPicker = () => {
        if (isSaving || isGeocoding) return;

        setLocationPickerOpen(true);
    };

    const handleCloseLocationPicker = () => {
        setLocationPickerOpen(false);
    };

    const handleConfirmLocation = (coordinates) => {
        form.setFieldsValue({
            latitude: coordinates.latitude,
            longitude: coordinates.longitude,
        });

        setLocationName('');
        setLocationPickerOpen(false);
    };

    // ========================================================
    // SUBMIT
    // ========================================================

    const handleSubmit = async (values) => {
        if (
            isSaving ||
            isGeocoding ||
            locationPickerOpen
        ) {
            return;
        }

        const payload = {
            name: values.name.trim(),
            country: values.country.trim(),
            city: values.city.trim(),
            website: values.website?.trim() || '',
            description: values.description?.trim() || '',
            latitude: values.latitude ?? null,
            longitude: values.longitude ?? null,
        };

        try {
            await onSubmit?.(payload);
        } catch (error) {
            const data = error.response?.data;

            if (
                !data ||
                typeof data !== 'object' ||
                Array.isArray(data)
            ) {
                return;
            }

            const fieldErrors = Object.entries(data)
                .filter(([field]) =>
                    Object.hasOwn(INITIAL_VALUES, field),
                )
                .map(([field, messages]) => ({
                    name: field,
                    errors: Array.isArray(messages)
                        ? messages.map(String)
                        : [String(messages)],
                }));

            form.setFields(fieldErrors);
        }
    };

    // ========================================================
    // RENDER
    // ========================================================

    return (
        <>
            <Form
                form={form}
                layout="vertical"
                initialValues={INITIAL_VALUES}
                onFinish={handleSubmit}
                onValuesChange={handleValuesChange}
                disabled={
                    isSaving ||
                    isGeocoding ||
                    locationPickerOpen
                }
                requiredMark={false}
                className="atlas-participation-form atlas-race-create-form"
            >
                {/* Race name */}

                <Form.Item
                    name="name"
                    label={t('races.raceName')}
                    rules={[
                        requiredRule,
                        { max: 255 },
                    ]}
                >
                    <Input
                        placeholder={t('races.raceName')}
                        autoComplete="off"
                        maxLength={255}
                    />
                </Form.Item>

                {/* Country and city */}

                <div className="atlas-participation-form__row">
                    <Form.Item
                        name="country"
                        label={t('races.country')}
                        rules={[
                            requiredRule,
                            { max: 100 },
                        ]}
                    >
                        <Input
                            placeholder={t('races.country')}
                            autoComplete="off"
                            maxLength={100}
                        />
                    </Form.Item>

                    <Form.Item
                        name="city"
                        label={t('races.city')}
                        rules={[
                            requiredRule,
                            { max: 150 },
                        ]}
                    >
                        <Input
                            placeholder={t('races.city')}
                            autoComplete="off"
                            maxLength={150}
                        />
                    </Form.Item>
                </div>

                {/* Official website */}

                <Form.Item
                    name="website"
                    label={t('races.website')}
                    rules={[
                        {
                            type: 'url',
                            message: t('races.invalidUrl'),
                        },
                        { max: 500 },
                    ]}
                >
                    <Input
                        placeholder="https://"
                        maxLength={500}
                    />
                </Form.Item>

                {/* Description */}

                <Form.Item
                    name="description"
                    label={t('races.description')}
                >
                    <Input.TextArea
                        autoSize={{
                            minRows: 3,
                            maxRows: 6,
                        }}
                    />
                </Form.Item>

                {/* Coordinates */}

                <Form.Item name="latitude" hidden>
                    <Input />
                </Form.Item>

                <Form.Item name="longitude" hidden>
                    <Input />
                </Form.Item>

                {/* Location */}

                <div className="atlas-race-create-form__location">
                    <FiMapPin
                        size={24}
                        className="atlas-race-create-form__location-icon"
                    />

                    <div className="atlas-race-create-form__location-info">
                        <span>
                            {t('races.location')}
                        </span>

                        <small>
                            {hasCoordinates
                                ? `${Number(latitude).toFixed(6)}, ${Number(longitude).toFixed(6)}`
                                : t('races.locationNotSet')}
                        </small>

                        {locationName && (
                            <small className="atlas-race-create-form__location-name">
                                {locationName}
                            </small>
                        )}

                        <a
                            href="https://www.openstreetmap.org/copyright"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="atlas-race-create-form__attribution"
                        >
                            © OpenStreetMap contributors
                        </a>
                    </div>

                    {/* Location actions */}

                    <div className="atlas-race-create-form__location-actions">
                        <Button
                            type="default"
                            icon={<FiSearch size={20} />}
                            loading={isGeocoding}
                            disabled={!canGeocode}
                            onClick={handleGeocode}
                            aria-label={t('races.geocode')}
                            className="atlas-race-create-form__geocode"
                        />

                        <Button
                            type="default"
                            icon={<FiMap size={20} />}
                            disabled={
                                isSaving ||
                                isGeocoding ||
                                locationPickerOpen
                            }
                            onClick={handleOpenLocationPicker}
                            aria-label={t('races.selectLocation')}
                            className="atlas-race-create-form__geocode"
                        />
                    </div>
                </div>

                {/* Actions */}

                <div className="atlas-participation-form__actions">
                    <Button
                        type="default"
                        icon={<FiX size={22} />}
                        onClick={onCancel}
                        disabled={
                            isSaving ||
                            isGeocoding ||
                            locationPickerOpen
                        }
                        aria-label={t('actions.cancel')}
                    />

                    <Button
                        type="primary"
                        htmlType="submit"
                        icon={<FiCheck size={22} />}
                        loading={isSaving}
                        disabled={
                            isGeocoding ||
                            locationPickerOpen
                        }
                        aria-label={t('actions.save')}
                    />
                </div>
            </Form>

            {/* Manual location picker */}

            <LocationPicker
                open={locationPickerOpen}
                latitude={latitude}
                longitude={longitude}
                onConfirm={handleConfirmLocation}
                onCancel={handleCloseLocationPicker}
            />
        </>
    );
}
