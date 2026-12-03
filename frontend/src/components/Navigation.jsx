
import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { navigationItems } from '@/config/navigation';

import '@/styles/navigation.css';

export default function Navigation() {
    const { t } = useTranslation();

    return (
        <nav
            className="atlas-navigation"
            aria-label={t('navigation.title')}
        >
            {navigationItems.map(
                ({ key, path, label, icon: Icon }) => (
                    <NavLink
                        key={key}
                        to={path}
                        aria-label={t(label)}
                        className={({ isActive }) =>
                            [
                                'atlas-navigation__item',
                                isActive
                                    ? 'atlas-navigation__item--active'
                                    : '',
                            ]
                                .filter(Boolean)
                                .join(' ')
                        }
                    >
                        <span className="atlas-navigation__icon">
                            <Icon size={24} aria-hidden="true" />
                        </span>

                        <span className="atlas-navigation__label">
                            {t(label)}
                        </span>
                    </NavLink>
                )
            )}
        </nav>
    );
}
