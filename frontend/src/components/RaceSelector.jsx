
import { useEffect, useRef, useState } from 'react';
import { Button, Select, Spin } from 'antd';
import { FiPlus } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import { racesApi } from '@/api/races';

function buildOption(race) {
    const location = [
        race.city,
        race.country,
    ].filter(Boolean).join(', ');

    return {
        value: race.id,
        label: location
            ? `${race.name} · ${location}`
            : race.name,
        race,
    };
}

export default function RaceSelector({
    value,
    onChange,
    onCreateRace,
    disabled = false,
    id,
}) {
    const { t } = useTranslation();

    const [search, setSearch] = useState('');
    const [options, setOptions] = useState([]);
    const [selectedOption, setSelectedOption] = useState(null);
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState(null);

    const requestId = useRef(0);

    useEffect(() => {
        let cancelled = false;

        if (value == null) {
            setSelectedOption(null);
            return;
        }

        const loadSelectedRace = async () => {
            try {
                const race = await racesApi.getRace(value);

                if (!cancelled) {
                    setSelectedOption(buildOption(race));
                }
            } catch {
                if (!cancelled) {
                    setSelectedOption(null);
                }
            }
        };

        loadSelectedRace();

        return () => {
            cancelled = true;
        };
    }, [value]);

    useEffect(() => {
        const currentRequest = ++requestId.current;

        setIsLoading(true);
        setError(null);
        setOptions([]);

        const timeout = setTimeout(async () => {
            try {
                const data = await racesApi.getRaces({
                    search: search.trim(),
                });

                if (currentRequest !== requestId.current) {
                    return;
                }

                const races = Array.isArray(data)
                    ? data
                    : data.results ?? [];

                setOptions(races.map(buildOption));
            } catch (error) {
                if (currentRequest === requestId.current) {
                    setError(error);
                    setOptions([]);
                }
            } finally {
                if (currentRequest === requestId.current) {
                    setIsLoading(false);
                }
            }
        }, 350);

        return () => {
            clearTimeout(timeout);
            requestId.current += 1;
        };
    }, [search]);

    const availableOptions = selectedOption
        && selectedOption.value === value
        && !options.some(
            (option) => option.value === selectedOption.value,
        )
        ? [selectedOption, ...options]
        : options;

    const handleChange = (nextValue, option) => {
        setSelectedOption(option ?? null);
        onChange?.(nextValue ?? null);
        setSearch('');
    };

    return (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                width: '100%',
            }}
        >
            <Select
                id={id}
                value={value ?? undefined}
                options={availableOptions}
                disabled={disabled}
                showSearch
                allowClear
                filterOption={false}
                onSearch={setSearch}
                onChange={handleChange}
                loading={isLoading}
                placeholder={t('races.search')}
                aria-label={t('races.search')}
                notFoundContent={
                    isLoading
                        ? <Spin size="small" />
                        : error
                            ? t('errors.generic')
                            : t('races.noResults')
                }
                style={{
                    flex: 1,
                    minWidth: 0,
                }}
            />

            <Button
                type="default"
                icon={<FiPlus size={20} />}
                disabled={disabled || !onCreateRace}
                onClick={() =>
                    onCreateRace?.(search.trim())
                }
                aria-label={t('actions.create')}
                style={{
                    width: 40,
                    height: 40,
                    flexShrink: 0,
                    borderRadius: 10,
                }}
            />
        </div>
    );
}
