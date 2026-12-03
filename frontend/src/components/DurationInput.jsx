
import { InputNumber } from 'antd';
import { useTranslation } from 'react-i18next';

import '@/styles/duration-input.css';

export default function DurationInput({
    value,
    onChange,
    disabled = false,
    id,
}) {
    const { t } = useTranslation();

    const total = Math.max(
        0,
        Math.floor(Number(value) || 0),
    );

    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;

    const updateValue = (field, nextValue) => {
        const parts = {
            hours,
            minutes,
            seconds,
            [field]: Math.max(
                0,
                Math.floor(Number(nextValue) || 0),
            ),
        };

        const nextTotal =
            parts.hours * 3600 +
            parts.minutes * 60 +
            parts.seconds;

        onChange?.(nextTotal || null);
    };

    const fields = [
        {
            key: 'hours',
            label: t('units.hours'),
            value: hours,
            max: 999,
        },
        {
            key: 'minutes',
            label: t('units.minutes'),
            value: minutes,
            max: 59,
        },
        {
            key: 'seconds',
            label: t('units.seconds'),
            value: seconds,
            max: 59,
        },
    ];

    return (
        <div className="atlas-duration-input">
            {fields.map((field, index) => (
                <div
                    key={field.key}
                    className="atlas-duration-input__field"
                >
                    <InputNumber
                        id={index === 0 ? id : undefined}
                        min={0}
                        max={field.max}
                        precision={0}
                        controls={false}
                        disabled={disabled}
                        value={field.value}
                        formatter={(number) =>
                            String(number ?? 0).padStart(2, '0')
                        }
                        parser={(text) =>
                            text.replace(/\D/g, '')
                        }
                        onChange={(nextValue) =>
                            updateValue(
                                field.key,
                                nextValue,
                            )
                        }
                        aria-label={field.label}
                        style={{ width: '100%' }}
                    />

                    <span className="atlas-duration-input__label">
                        {field.label}
                    </span>
                </div>
            ))}
        </div>
    );
}
