import {
    FiMapPin,
    FiFlag,
    FiUsers,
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
        key: 'athletes',
        path: '/athletes',
        label: 'navigation.athletes',
        icon: FiUsers,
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