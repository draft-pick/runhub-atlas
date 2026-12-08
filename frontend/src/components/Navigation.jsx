import { useState, useEffect } from 'react';
import { NavLink, useLocation, matchPath } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, LayoutGroup } from 'motion/react';

import { useAuth } from '@/hooks/useAuth';
import { navigationItems } from '@/config/navigation';

import '@/styles/navigation.css';


const initialOrder = [
    'races',
    'athletes',
    'map',
    'records',
    'profile',
];


function moveToCenter(order, key) {
    const index = order.indexOf(key);

    if (index === -1 || index === 2) {
        return order;
    }

    const next = [...order];

    [next[index], next[2]] = [next[2], next[index]];

    return next;
}


export default function Navigation() {
    const { t } = useTranslation();
    const { pathname } = useLocation();
    const { user } = useAuth();

    const avatarUrl = user?.athlete_profile?.avatar_url;

    const [avatarError, setAvatarError] = useState(false);

    useEffect(() => {
        setAvatarError(false);
    }, [user]);

    const activeKey = navigationItems.find(({ path }) =>
        matchPath(
            { path, end: false },
            pathname
        )
    )?.key;

    const [order, setOrder] = useState(() =>
        moveToCenter(initialOrder, activeKey)
    );

    useEffect(() => {
        if (activeKey) {
            setOrder((previous) =>
                moveToCenter(previous, activeKey)
            );
        }
    }, [activeKey]);

    return (
        <LayoutGroup id="atlas-navigation">
            <nav
                className="atlas-navigation"
                aria-label={t('navigation.title')}
            >
                <svg
                    className="atlas-navigation__contour"
                    viewBox="0 0 100 32"
                    aria-hidden="true"
                >
                    <path
                        d="
                            M 0 32
                            C 12 32, 12 1, 50 1
                            C 88 1, 88 32, 100 32
                        "
                    />
                </svg>

                {navigationItems.map(
                    ({ key, path, label, icon: Icon }) => {
                        const position = order.indexOf(key);
                        const isCore = position === 2;

                        const showAvatar =
                            key === 'profile' &&
                            Boolean(avatarUrl) &&
                            !avatarError;

                        return (
                            <motion.div
                                key={key}
                                layout="position"
                                className="atlas-navigation__slot"
                                style={{
                                    '--navigation-position':
                                        position + 1,
                                }}
                                transition={{
                                    layout: {
                                        type: 'spring',
                                        stiffness: 350,
                                        damping: 30,
                                    },
                                }}
                            >
                                <NavLink
                                    to={path}
                                    aria-label={t(label)}
                                    className={({ isActive }) =>
                                        [
                                            'atlas-navigation__item',
                                            isCore
                                                ? 'atlas-navigation__item--core'
                                                : '',
                                            isActive
                                                ? 'atlas-navigation__item--active'
                                                : '',
                                        ]
                                            .filter(Boolean)
                                            .join(' ')
                                    }
                                >
                                    <motion.span
                                        className="atlas-navigation__icon"
                                        whileTap={{ scale: 0.88 }}
                                    >
                                        {showAvatar ? (
                                            <img
                                                src={avatarUrl}
                                                className="atlas-navigation__avatar"
                                                alt=""
                                                onError={() =>
                                                    setAvatarError(true)
                                                }
                                            />
                                        ) : (
                                            <Icon
                                                size={24}
                                                aria-hidden="true"
                                            />
                                        )}
                                    </motion.span>

                                    <span className="atlas-navigation__label">
                                        {t(label)}
                                    </span>
                                </NavLink>
                            </motion.div>
                        );
                    }
                )}
            </nav>
        </LayoutGroup>
    );
}