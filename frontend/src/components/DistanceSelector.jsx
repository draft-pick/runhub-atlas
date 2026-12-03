
import { useState } from 'react';
import { InputNumber, Select } from 'antd';
import { useTranslation } from 'react-i18next';

const DISTANCES = [
    {
        value: 5000,
        label: 'distances.5km',
    },
    {
        value: 10000,
        label: 'distances.10km',
    },
    {
        value: 21097.5,
        label: 'distances.halfMarathon',
    },
    {
        value: 42195,
        label: 'distances.marathon',
    },
];

const CUSTOM = 'custom';

export default function DistanceSelector({
    value,
    onChange,
    disabled = false,
    id,
}) {
    const { t } = useTranslation();

    const [manualMode, setManualMode] = useState(false);

    const numericValue =
        value == null ? null : Number(value);

    const isStandard = DISTANCES.some(
        (distance) => distance.value === numericValue,
    );

    const isCustom =
        manualMode ||
        (numericValue != null && !isStandard);

    const selectedValue = isCustom
        ? CUSTOM
        : numericValue ?? undefined;

    const options = [
        ...DISTANCES.map((distance) => ({
            value: distance.value,
            label: t(distance.label),
        })),
        {
            value: CUSTOM,
            label: t('distances.custom'),
        },
    ];

    const handleSelect = (nextValue) => {
        if (nextValue === CUSTOM) {
            setManualMode(true);
            onChange?.(null);
            return;
        }

        setManualMode(false);
        onChange?.(nextValue ?? null);
    };

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                width: '100%',
            }}
        >
            <Select
                id={id}
                value={selectedValue}
                options={options}
                onChange={handleSelect}
                disabled={disabled}
                placeholder={t('races.distance')}
                allowClear
                style={{ width: '100%' }}
            />

            {isCustom && (
                <InputNumber
                    value={
                        numericValue != null
                            ? numericValue / 1000
                            : null
                    }
                    onChange={(kilometers) =>
                        onChange?.(
                            kilometers != null
                                ? Number(
                                    (kilometers * 1000)
                                        .toFixed(3),
                                )
                                : null,
                        )
                    }
                    min={0.001}
                    precision={6}
                    controls={false}
                    disabled={disabled}
                    placeholder="15.5"
                    suffix={t('units.km')}
                    aria-label={t('races.distance')}
                    style={{ width: '100%' }}
                />
            )}
        </div>
    );
}
