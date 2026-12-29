
import { Segmented } from 'antd';
import HoverTooltip from '@/components/HoverTooltip';
import { useTranslation } from 'react-i18next';

import {
    FiMonitor,
    FiSun,
    FiMoon,
} from 'react-icons/fi';

import { useTheme } from '@/hooks/useTheme';

export default function ThemeSwitcher() {
    const { t } = useTranslation();
    const { mode, setThemeMode } = useTheme();

    const options = [
        {
            value: 'system',
            icon: FiMonitor,
        },
        {
            value: 'light',
            icon: FiSun,
        },
        {
            value: 'dark',
            icon: FiMoon,
        },
    ];

    return (
        <Segmented
            aria-label={t('theme.title')}
            value={mode}
            onChange={setThemeMode}
            options={options.map(({ value, icon: Icon }) => ({
                value,
                label: (
                    <HoverTooltip title={t(`theme.${value}`)}>
                        <span
                            aria-label={t(`theme.${value}`)}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 28,
                                height: 40,
                                color:
                                    mode === value
                                        ? 'var(--atlas-primary)'
                                        : 'var(--atlas-text-secondary)',
                            }}
                        >
                            <Icon size={20} aria-hidden="true" />
                        </span>
                    </HoverTooltip>
                ),
            }))}
        />
    );
}
