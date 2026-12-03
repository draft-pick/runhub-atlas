
import { Button, Card } from 'antd';
import { FiX, FiChevronRight, FiFlag } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import { raceStatusColors } from '@/theme/tokens';

export default function ClusterCard({
    markers = [],
    onMarkerClick,
    onClose,
}) {
    const { t, i18n } = useTranslation();

    const locale = i18n.language.startsWith('ru')
        ? 'ru-RU'
        : 'en-GB';

    const dateFormatter = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    });

    const distanceFormatter = new Intl.NumberFormat(locale, {
        maximumFractionDigits: 3,
    });

    const sortedMarkers = [...markers].sort(
        (a, b) =>
            (b.date || '').localeCompare(a.date || ''),
    );

    return (
        <Card className="atlas-cluster-card">
            <div className="atlas-cluster-card__header">
                <div className="atlas-cluster-card__heading">
                    <FiFlag size={20} />

                    <h3>{t('navigation.races')}</h3>

                    <span className="atlas-cluster-card__count">
                        {markers.length}
                    </span>
                </div>

                <Button
                    type="text"
                    icon={<FiX size={20} />}
                    onClick={onClose}
                    aria-label={t('actions.close')}
                />
            </div>

            <div className="atlas-cluster-card__list">
                {sortedMarkers.map((marker) => {
                    const race = marker.race_details;
                    const athlete = marker.athlete_details;

                    const athleteName = [
                        athlete?.first_name,
                        athlete?.last_name,
                    ]
                        .filter(Boolean)
                        .join(' ') || athlete?.username;

                    const color =
                        raceStatusColors[marker.status]
                        || '#94A3B8';

                    const date = marker.date
                        ? dateFormatter.format(
                            new Date(marker.date),
                        )
                        : '—';

                    const distance =
                        marker.distance_km != null
                            ? `${distanceFormatter.format(
                                Number(marker.distance_km),
                            )} ${t('units.km')}`
                            : '—';

                    return (
                        <button
                            key={marker.id}
                            type="button"
                            className="atlas-cluster-card__item"
                            onClick={() =>
                                onMarkerClick?.(marker)
                            }
                            style={{
                                '--race-color': color,
                            }}
                        >
                            <span
                                className="atlas-cluster-card__icon"
                                aria-label={t(
                                    `raceStatus.${marker.status}`,
                                )}
                            >
                                <FiFlag size={20} />
                            </span>

                            <span className="atlas-cluster-card__info">
                                <span className="atlas-cluster-card__name">
                                    {race?.name}
                                </span>

                                <span className="atlas-cluster-card__details">
                                    {date} · {distance}
                                </span>

                                <span className="atlas-cluster-card__athlete">
                                    {athleteName}
                                </span>
                            </span>

                            <FiChevronRight
                                size={18}
                                className="atlas-cluster-card__arrow"
                                aria-hidden="true"
                            />
                        </button>
                    );
                })}
            </div>
        </Card>
    );
}
