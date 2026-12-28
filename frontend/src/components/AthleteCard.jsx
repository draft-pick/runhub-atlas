import CommonRaces from '@/components/CommonRaces';
import { FiChevronRight } from 'react-icons/fi';

import AthleteAvatar from '@/components/AthleteAvatar';

export default function AthleteCard({
    athlete,
    onClick,
}) {
    const fullName = [
        athlete.first_name,
        athlete.last_name,
    ].filter(Boolean).join(' ');

    return (
        <button
            type="button"
            className="atlas-athlete-card"
            onClick={() => onClick?.(athlete)}
        >
            <AthleteAvatar
                athlete={athlete}
                size={56}
            />

            <div className="atlas-athlete-card__identity">
                <span className="atlas-athlete-card__username">
                    @{athlete.username}
                </span>

                {fullName && (
                    <span className="atlas-athlete-card__name">
                        {fullName}
                    </span>
                )}
                <CommonRaces races={athlete.common_races} />
            </div>

            <FiChevronRight
                className="atlas-athlete-card__arrow"
                size={20}
                aria-hidden="true"
            />
        </button>
    );
}