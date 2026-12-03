
import { Button, Card, Dropdown } from 'antd';
import {
    FiFlag,
    FiMoreVertical,
    FiEdit2,
    FiTrash2,
    FiMapPin,
    FiCheckCircle,
    FiCalendar,
    FiHeart,
    FiMinusCircle,
    FiXCircle,
} from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import { raceStatusColors } from '@/theme/tokens';

import {
    formatDistance,
    formatDuration,
    formatPace,
    formatDate,
} from '@/utils/formatters';

const STATUS_ICONS = {
    finished: FiCheckCircle,
    planned: FiCalendar,
    wishlist: FiHeart,
    dns: FiMinusCircle,
    dnf: FiXCircle,
};

function RaceMetric({
    label,
    value,
    accent = false,
}) {
    return (
        <div className="atlas-participation-card__metric">
            <div
                className={[
                    'atlas-participation-card__metric-value',
                    accent
                        ? 'atlas-participation-card__metric-value--accent'
                        : '',
                ].filter(Boolean).join(' ')}
            >
                {value}
            </div>

            <span className="atlas-participation-card__metric-label">
                {label}
            </span>
        </div>
    );
}

export default function RaceParticipationCard({
    participation,
    onEdit,
    onDelete,
    onShowOnMap,
}) {
    const { t, i18n } = useTranslation();

    const locale = i18n.language.startsWith('ru')
        ? 'ru-RU'
        : 'en-GB';

    const race = participation.race_details;
    const status = participation.status;

    const StatusIcon = STATUS_ICONS[status] || FiFlag;

    const statusColor =
        raceStatusColors[status] || '#94A3B8';

    const isFinished = status === 'finished';

    const hasTarget =
        status === 'planned' || status === 'wishlist';

    const date = participation.date
        ? formatDate(participation.date, locale, {
            month: 'short',
            year: undefined,
        })
        : null;

    const metadata = [
        race?.city,
        date,
    ].filter(Boolean).join(' · ');

    const latitude =
        participation.latitude
        ?? participation.edition_details?.latitude
        ?? race?.latitude;

    const longitude =
        participation.longitude
        ?? participation.edition_details?.longitude
        ?? race?.longitude;

    const hasCoordinates =
        latitude != null && longitude != null;

    const menuItems = [
        {
            key: 'edit',
            label: t('actions.edit'),
            icon: <FiEdit2 size={16} />,
            disabled: !onEdit,
            onClick: () => onEdit?.(participation),
        },
        ...(hasCoordinates && onShowOnMap
            ? [{
                key: 'map',
                label: t('races.showOnMap'),
                icon: <FiMapPin size={16} />,
                onClick: () =>
                    onShowOnMap(participation),
            }]
            : []),
        {
            type: 'divider',
        },
        {
            key: 'delete',
            label: t('actions.delete'),
            icon: <FiTrash2 size={16} />,
            danger: true,
            disabled: !onDelete,
            onClick: () => onDelete?.(participation),
        },
    ];

    return (
        <Card
            className="atlas-participation-card"
            style={{
                '--race-color': statusColor,
            }}
        >
            <div className="atlas-participation-card__header">
                <div
                    className="atlas-participation-card__icon"
                    role="img"
                    aria-label={t(`raceStatus.${status}`)}
                    title={t(`raceStatus.${status}`)}
                >
                    <StatusIcon
                        size={22}
                        aria-hidden="true"
                    />
                </div>

                <div className="atlas-participation-card__heading">
                    <h3 className="atlas-participation-card__name">
                        {race?.name}
                    </h3>

                    {metadata && (
                        <span className="atlas-participation-card__location">
                            {metadata}
                        </span>
                    )}
                </div>

                <Dropdown
                    menu={{ items: menuItems }}
                    trigger={['click']}
                    placement="bottomRight"
                >
                    <Button
                        type="text"
                        icon={<FiMoreVertical size={18} />}
                        aria-label={t('races.menu')}
                    />
                </Dropdown>
            </div>

            <div className="atlas-participation-card__metrics">
                <RaceMetric
                    label={t('units.km')}
                    value={formatDistance(
                        participation.distance_km,
                        locale,
                    )}
                />

                {isFinished && (
                    <>
                        <RaceMetric
                            label={t('races.result')}
                            value={formatDuration(
                                participation.finish_time_seconds,
                            )}
                            accent
                        />

                        <RaceMetric
                            label={`${t('races.pace')} /${t('units.km')}`}
                            value={formatPace(
                                participation.average_pace_seconds,
                            )}
                        />
                    </>
                )}

                {hasTarget && (
                    <>
                        <RaceMetric
                            label={t('races.targetTime')}
                            value={formatDuration(
                                participation.target_time_seconds,
                            )}
                            accent
                        />

                        <RaceMetric
                            label={t('races.targetPace')}
                            value={formatPace(
                                participation.target_pace_seconds,
                            )}
                        />
                    </>
                )}
            </div>
        </Card>
    );
}
