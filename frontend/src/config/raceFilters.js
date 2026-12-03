
import {
    FiHeart,
    FiCalendar,
    FiCheckCircle,
    FiMinusCircle,
    FiXCircle,
} from 'react-icons/fi';

import { raceStatusColors } from '@/theme/tokens';

export const RACE_STATUS_OPTIONS = [
    {
        value: 'wishlist',
        label: 'raceStatus.wishlist',
        color: raceStatusColors.wishlist,
        icon: FiHeart,
    },
    {
        value: 'planned',
        label: 'raceStatus.planned',
        color: raceStatusColors.planned,
        icon: FiCalendar,
    },
    {
        value: 'finished',
        label: 'raceStatus.finished',
        color: raceStatusColors.finished,
        icon: FiCheckCircle,
    },
    {
        value: 'dns',
        label: 'raceStatus.dns',
        color: raceStatusColors.dns,
        icon: FiMinusCircle,
    },
    {
        value: 'dnf',
        label: 'raceStatus.dnf',
        color: raceStatusColors.dnf,
        icon: FiXCircle,
    },
];

export const DEFAULT_RACE_FILTERS = {
    athletes: [],
    year: null,
    statuses: [],
};
