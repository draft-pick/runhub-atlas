
import { Segmented } from 'antd';
import HoverTooltip from '@/components/HoverTooltip';
import { useTranslation } from 'react-i18next';

const languages = [
    {
        value: 'ru',
        label: 'РУ',
        title: 'Русский',
    },
    {
        value: 'en',
        label: 'ENG',
        title: 'English',
    },
];

export default function LanguageSwitcher() {
    const { t, i18n } = useTranslation();

    const language = i18n.resolvedLanguage || 'ru';

    return (
        <Segmented
            aria-label={t('language.title')}
            value={language}
            onChange={(value) => i18n.changeLanguage(value)}
            options={languages.map(({ value, label, title }) => ({
                value,
                label: (
                    <HoverTooltip title={title}>
                        <span
                            aria-label={title}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                minWidth: 32,
                                height: 40,
                                fontSize: 13,
                                fontWeight: 800,
                                color:
                                    language === value
                                        ? 'var(--atlas-primary)'
                                        : 'var(--atlas-text-secondary)',
                            }}
                        >
                            {label}
                        </span>
                    </HoverTooltip>
                ),
            }))}
        />
    );
}
