import { useTranslation } from 'react-i18next';

export default function RunningStatistics({ statistics }) {
    const { t, i18n } = useTranslation();

    if (!statistics) return null;

    const formatter = new Intl.NumberFormat(i18n.language, {
        maximumFractionDigits: 2,
    });

    return (
        <section className="atlas-running-statistics" aria-labelledby="running-statistics-title">
            <h2 id="running-statistics-title">{t('records.statistics.title')}</h2>
            <dl className="atlas-running-statistics__grid">
                {['year', 'month', 'week', 'total'].map((period) => (
                    <div className="atlas-running-statistics__card" key={period}>
                        <dt>{t(`records.statistics.${period}`)}</dt>
                        <dd>
                            {formatter.format(Number(statistics.distance_meters[period]) / 1000)}
                            <span>{t('units.km')}</span>
                        </dd>
                    </div>
                ))}
            </dl>
            <p>{t('records.statistics.description')}</p>
            {statistics.pending_activities > 0 && (
                <p role="status">{t('records.statistics.pending')}</p>
            )}
        </section>
    );
}
