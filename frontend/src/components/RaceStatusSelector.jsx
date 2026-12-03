
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

import { RACE_STATUS_OPTIONS } from '@/config/raceFilters';

import '@/styles/race-status-selector.css';

export default function RaceStatusSelector({
    value,
    onChange,
    disabled = false,
    id,
}) {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotion();

    const selectedOption = RACE_STATUS_OPTIONS.find(
        (option) => option.value === value,
    );

    return (
        <div className="atlas-race-status-selector">
            <div
                id={id}
                className="atlas-race-status-selector__options"
                role="group"
                aria-label={t('filters.status')}
            >
                {RACE_STATUS_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const isSelected = value === option.value;

                    return (
                        <motion.button
                            key={option.value}
                            type="button"
                            className={[
                                'atlas-race-status-selector__option',
                                isSelected
                                    ? 'atlas-race-status-selector__option--active'
                                    : '',
                            ].filter(Boolean).join(' ')}
                            style={{
                                '--status-color': option.color,
                            }}
                            disabled={disabled}
                            onClick={() =>
                                onChange?.(option.value)
                            }
                            whileTap={
                                disabled || reduceMotion
                                    ? undefined
                                    : { scale: 0.94 }
                            }
                            aria-label={t(option.label)}
                            aria-pressed={isSelected}
                        >
                            <Icon
                                size={22}
                                aria-hidden="true"
                            />
                        </motion.button>
                    );
                })}
            </div>

            <div
                className="atlas-race-status-selector__label"
                style={{
                    color: selectedOption?.color,
                }}
                aria-live="polite"
            >
                {selectedOption
                    ? t(selectedOption.label)
                    : '—'}
            </div>
        </div>
    );
}
