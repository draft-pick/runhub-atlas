
import {
    Button,
    Card,
    Divider,
    Flex,
    Typography,
} from 'antd';

import {
    FiFlag,
    FiX,
    FiCalendar,
    FiMapPin,
    FiUser,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import { raceStatusColors } from '@/theme/tokens';

const { Title, Text } = Typography;

export default function RaceCard({
    marker,
    onClose,
}) {
    const { t, i18n } = useTranslation();

    if (!marker) {
        return null;
    }

    const race = marker.race_details;
    const athlete = marker.athlete_details;

    const color =
        raceStatusColors[marker.status] || '#94A3B8';

    const athleteName = [
        athlete?.first_name,
        athlete?.last_name,
    ]
        .filter(Boolean)
        .join(' ') || athlete?.username;

    const locale =
        i18n.resolvedLanguage === 'en'
            ? 'en-GB'
            : 'ru-RU';

    const formattedDate = marker.date
        ? new Intl.DateTimeFormat(locale, {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            timeZone: 'UTC',
        }).format(new Date(marker.date))
        : '—';

    const distance = marker.distance_km != null
        ? new Intl.NumberFormat(locale, {
            maximumFractionDigits: 3,
        }).format(Number(marker.distance_km))
        : '—';

    return (
        <Card className="atlas-race-card">
            <Flex vertical gap={16}>
                <Flex align="start" gap={12}>
                    <div
                        className="atlas-race-card__icon"
                        style={{
                            '--race-color': color,
                        }}
                    >
                        <FiFlag size={24} />
                    </div>

                    <Flex
                        vertical
                        gap={4}
                        flex={1}
                        style={{ minWidth: 0 }}
                    >
                        <Title
                            level={5}
                            style={{ margin: 0 }}
                        >
                            {race?.name}
                        </Title>

                        <Flex align="center" gap={6}>
                            <FiMapPin />

                            <Text type="secondary">
                                {[
                                    race?.city,
                                    race?.country,
                                ]
                                    .filter(Boolean)
                                    .join(', ')}
                            </Text>
                        </Flex>
                    </Flex>

                    <Button
                        type="text"
                        icon={<FiX size={20} />}
                        aria-label={t('actions.close')}
                        onClick={onClose}
                    />
                </Flex>

                <Flex
                    align="center"
                    justify="space-between"
                    gap={8}
                    wrap="wrap"
                >
                    <span
                        className="atlas-race-card__status"
                        style={{
                            '--race-color': color,
                        }}
                    >
                        {t(`raceStatus.${marker.status}`)}
                    </span>

                    <Flex align="center" gap={6}>
                        <FiCalendar />

                        <Text type="secondary">
                            {formattedDate}
                        </Text>
                    </Flex>
                </Flex>

                <Divider style={{ margin: 0 }} />

                <Flex align="baseline" gap={8}>
                    <span className="atlas-race-card__distance">
                        {distance}
                    </span>

                    <Text type="secondary">
                        {t('units.km')}
                    </Text>
                </Flex>

                <Divider style={{ margin: 0 }} />

                <Flex align="center" gap={8}>
                    <FiUser size={16} />

                    <Text>{athleteName}</Text>
                </Flex>
            </Flex>
        </Card>
    );
}
