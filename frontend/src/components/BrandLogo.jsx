
import { Flex, Typography } from 'antd';
import { FiMap } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import '@fontsource/barlow-condensed/900.css';

const { Text } = Typography;

export default function BrandLogo({
    size = 'large',
    showDescription = true,
}) {
    const { t } = useTranslation();

    const sizes = {
        small: {
            icon: 24,
            title: 48,
            subtitle: 10,
            gap: 4,
        },
        medium: {
            icon: 36,
            title: 80,
            subtitle: 12,
            gap: 8,
        },
        large: {
            icon: 48,
            title: 'clamp(96px, 22vw, 128px)',
            subtitle: 14,
            gap: 12,
        },
    };

    const config = sizes[size] || sizes.large;

    return (
        <Flex
            vertical
            align="center"
            gap={config.gap}
            style={{ textAlign: 'center' }}
        >
            <FiMap
                size={config.icon}
                color="var(--atlas-primary)"
                aria-hidden="true"
            />

            <Text
                style={{
                    fontSize: config.subtitle,
                    fontWeight: 800,
                    letterSpacing: '0.3em',
                }}
            >
                RUNHUB
            </Text>

            <span
                style={{
                    fontFamily: '"Barlow Condensed", sans-serif',
                    fontSize: config.title,
                    fontWeight: 900,
                    lineHeight: 0.85,
                    letterSpacing: '-0.025em',
                    color: 'var(--atlas-primary)',
                }}
            >
                ATLAS
            </span>

            {showDescription && (
                <Text
                    type="secondary"
                    style={{ marginTop: 8 }}
                >
                    {t('app.description')}
                </Text>
            )}
        </Flex>
    );
}
