
import { FiChevronRight } from 'react-icons/fi';
import { LuFootprints } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';

import {
    formatDistance,
    formatDuration,
    formatPace,
    formatDate,
} from '@/utils/formatters';


export default function RecordListItem({
    item,
    isActive = false,
    onSelect,
}) {
    const { t } = useTranslation();

    const { record, hasRecord } = item;

    const isLongest = item.id === 'longest';

    const distanceLabel = t(
        `records.distances.${item.id}`,
        {
            defaultValue: item.label,
        },
    );

    const result = hasRecord
        ? isLongest
            ? `${formatDistance(record.distance_km)} ${t('units.km')}`
            : formatDuration(record.elapsed_time_seconds)
        : '—';


    function handleClick() {
        if (hasRecord) {
            onSelect?.(item.id);
        }
    }


    return (
        <button
            type="button"
            className={[
                'atlas-record-list-item',
                isActive ? 'is-active' : '',
                !hasRecord ? 'is-empty' : '',
            ].filter(Boolean).join(' ')}
            disabled={!hasRecord}
            onClick={handleClick}
            aria-pressed={isActive}
        >

            <div className="atlas-record-list-icon">
                <LuFootprints />
            </div>


            <div className="atlas-record-list-info">

                <span className="atlas-record-list-distance">
                    {distanceLabel}
                </span>

                <span className="atlas-record-list-date">
                    {hasRecord
                        ? formatDate(record.achieved_at)
                        : t('records.notAchieved')
                    }
                </span>

            </div>


            <div className="atlas-record-list-metrics">

                <strong className="atlas-record-list-result">
                    {result}
                </strong>

                {hasRecord && (
                    <span className="atlas-record-list-pace">
                        {formatPace(
                            record.average_pace_seconds,
                        )}
                        {' /'}
                        {t('units.km')}
                    </span>
                )}

            </div>


            <div className="atlas-record-list-arrow">
                {hasRecord && <FiChevronRight />}
            </div>

        </button>
    );
}
