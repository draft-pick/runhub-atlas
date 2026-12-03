
import { Alert, Button, Select } from 'antd';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

import {
    FiX,
    FiUsers,
    FiCalendar,
    FiFlag,
    FiRotateCcw,
} from 'react-icons/fi';

import AtlasLoader from '@/components/AtlasLoader';

import { RACE_STATUS_OPTIONS } from '@/config/raceFilters';

import '@/styles/map-filters.css';

export default function MapFilters({
    filters,
    availableFilters,
    isLoading,
    error,
    hasActiveFilters,
    setAthletes,
    setYear,
    toggleStatus,
    resetFilters,
    onClose,
}) {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotion();

    const athleteOptions = availableFilters.athletes.map(
        (athlete) => ({
            value: athlete.username,
            label:
                [
                    athlete.first_name,
                    athlete.last_name,
                ].filter(Boolean).join(' ') ||
                athlete.username,
        })
    );

    const yearOptions = availableFilters.years.map(
        (year) => ({
            value: year,
            label: String(year),
        })
    );

    return (
        <div className="atlas-map-filters">
            <header className="atlas-map-filters__header">
                <h3>{t('actions.filter')}</h3>

                <div className="atlas-map-filters__actions">
                    <Button
                        type="text"
                        icon={<FiRotateCcw size={18} />}
                        disabled={!hasActiveFilters}
                        onClick={resetFilters}
                        aria-label={t('actions.reset')}
                    />

                    <Button
                        type="text"
                        icon={<FiX size={20} />}
                        onClick={onClose}
                        aria-label={t('actions.close')}
                    />
                </div>
            </header>

            {isLoading ? (
                <div className="atlas-map-filters__loading">
                    <AtlasLoader size="small" />
                </div>
            ) : error ? (
                <Alert
                    type="error"
                    showIcon
                    message={t('errors.generic')}
                />
            ) : (
                <div className="atlas-map-filters__content">
                    <div className="atlas-map-filters__group">
                        <label className="atlas-map-filters__label">
                            <FiUsers size={16} />
                            {t('navigation.athletes')}
                        </label>

                        <Select
                            mode="multiple"
                            allowClear
                            showSearch
                            optionFilterProp="label"
                            maxTagCount="responsive"
                            placeholder={t('filters.all')}
                            value={filters.athletes}
                            options={athleteOptions}
                            onChange={setAthletes}
                            aria-label={t('navigation.athletes')}
                            style={{ width: '100%' }}
                        />
                    </div>

                    <div className="atlas-map-filters__group">
                        <label className="atlas-map-filters__label">
                            <FiCalendar size={16} />
                            {t('filters.year')}
                        </label>

                        <Select
                            allowClear
                            placeholder={t('filters.all')}
                            value={filters.year ?? undefined}
                            options={yearOptions}
                            onChange={setYear}
                            aria-label={t('filters.year')}
                            style={{ width: '100%' }}
                        />
                    </div>

                    <div className="atlas-map-filters__group">
                        <label className="atlas-map-filters__label">
                            <FiFlag size={16} />
                            {t('filters.status')}
                        </label>

                        <div className="atlas-map-filters__statuses">
                            {RACE_STATUS_OPTIONS.map(
                                ({ value, label, color, icon: Icon }) => {
                                    const selected =
                                        filters.statuses.includes(value);

                                    const isVisible =
                                        filters.statuses.length === 0 ||
                                        selected;

                                    return (
                                        <motion.button
                                            key={value}
                                            type="button"
                                            className={[
                                                'atlas-map-filters__status',
                                                isVisible
                                                    ? 'atlas-map-filters__status--active'
                                                    : '',
                                            ].filter(Boolean).join(' ')}
                                            style={{
                                                '--status-color': color,
                                            }}
                                            whileHover={
                                                reduceMotion
                                                    ? undefined
                                                    : { y: -2 }
                                            }
                                            whileTap={
                                                reduceMotion
                                                    ? undefined
                                                    : { scale: 0.9 }
                                            }
                                            onClick={() =>
                                                toggleStatus(value)
                                            }
                                            aria-label={t(label)}
                                            aria-pressed={isVisible}
                                            title={t(label)}
                                        >
                                            <Icon size={22} />
                                        </motion.button>
                                    );
                                }
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
