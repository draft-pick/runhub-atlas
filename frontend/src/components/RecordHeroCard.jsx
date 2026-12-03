
import {
    FiAward,
    FiCalendar,
    FiClock,
} from 'react-icons/fi';

import { LuFootprints } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';

import {
    formatDistance,
    formatDuration,
    formatPace,
    formatDate,
} from '@/utils/formatters';


export default function RecordHeroCard({ item }) {
    const { t } = useTranslation();

    if (!item?.record) {
        return null;
    }

    const { record } = item;

    const isLongest = item.id === 'longest';

    const distanceLabel = t(
        `records.distances.${item.id}`,
        {
            defaultValue: item.label,
        },
    );


    return (
        <article className="atlas-record-hero">

            <svg
                className="atlas-record-hero-landscape"
                viewBox="0 0 400 180"
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
            >
                <path
                    className="atlas-record-hero-mountain-back"
                    d="
                        M 0 85
                        L 25 65
                        Q 30 62 35 65
                        L 60 77
                        L 90 72
                        L 125 43
                        Q 130 39 135 43
                        L 190 90
                        L 240 102
                        L 285 68
                        L 350 22
                        Q 355 18 360 22
                        L 400 55
                        L 400 180
                        L 0 180
                        Z
                    "
                />

                <path
                    className="atlas-record-hero-mountain-front"
                    d="
                        M 0 115
                        L 55 95
                        L 105 110
                        L 165 80
                        L 220 118
                        L 270 105
                        L 330 75
                        L 400 100
                        L 400 180
                        L 0 180
                        Z
                    "
                />
            </svg>


            <header className="atlas-record-hero-header">

                <div className="atlas-record-hero-distance">

                    <span className="atlas-record-hero-icon">
                        <LuFootprints />
                    </span>

                    <h2>
                        {distanceLabel}
                    </h2>

                </div>

                <span className="atlas-record-hero-badge">
                    <FiAward />

                    {t('records.personalBest')}
                </span>

            </header>


            <div className="atlas-record-hero-result">

                {isLongest ? (
                    <>
                        {formatDistance(record.distance_km)}

                        <span className="atlas-record-hero-unit">
                            {t('units.km')}
                        </span>
                    </>
                ) : (
                    formatDuration(record.elapsed_time_seconds)
                )}

            </div>


            <div className="atlas-record-hero-metrics">

                <div className="atlas-record-hero-metric">

                    <FiClock />

                    <div>
                        <span>
                            {t('records.pace')}
                        </span>

                        <strong>
                            {formatPace(
                                record.average_pace_seconds,
                            )}

                            <small>
                                {' /'}
                                {t('units.km')}
                            </small>
                        </strong>
                    </div>

                </div>


                <div
                    className="atlas-record-hero-divider"
                    aria-hidden="true"
                />


                <div className="atlas-record-hero-metric">

                    <FiCalendar />

                    <div>
                        <span>
                            {t('records.date')}
                        </span>

                        <strong>
                            {formatDate(record.achieved_at)}
                        </strong>
                    </div>

                </div>

            </div>

        </article>
    );
}
