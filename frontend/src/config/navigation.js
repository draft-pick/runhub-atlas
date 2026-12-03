
import {
    FiMapPin,
    FiFlag,
    FiCalendar,
    FiUser,
} from 'react-icons/fi';

import { LuTrophy } from 'react-icons/lu';

export const navigationItems = [
    {
        key: 'map',
        path: '/map',
        label: 'navigation.map',
        icon: FiMapPin,
    },
    {
        key: 'races',
        path: '/races',
        label: 'navigation.races',
        icon: FiFlag,
    },
    {
        key: 'catalog',
        path: '/catalog',
        label: 'navigation.catalog',
        icon: FiCalendar,
    },
    {
        key: 'records',
        path: '/records',
        label: 'navigation.records',
        icon: LuTrophy,
    },
    {
        key: 'profile',
        path: '/profile',
        label: 'navigation.profile',
        icon: FiUser,
    },
];
