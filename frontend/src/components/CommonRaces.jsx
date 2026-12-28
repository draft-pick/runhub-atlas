import { useTranslation } from 'react-i18next';

import { formatDate, formatDistance } from '@/utils/formatters';

export default function CommonRaces({ races }) {
    const { t, i18n } = useTranslation();

    if (!races?.length) return null;

    return (
        <span className="atlas-common-races">
            <span className="atlas-common-races__title">
                {t('athletes.commonRaces')}
            </span>
            {races.map((race) => (
                <span
                    className="atlas-common-races__race"
                    key={`${race.race_id}-${race.date}-${race.distance_meters}`}
                >
                    <span>{race.name}</span>
                    <span className="atlas-common-races__details">
                        {formatDate(race.date, i18n.language)} ·{' '}
                        {formatDistance(Number(race.distance_meters) / 1000, i18n.language)}{' '}
                        {t('units.km')}
                    </span>
                </span>
            ))}
        </span>
    );
}
