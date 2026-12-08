import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { FiFlag, FiCalendar } from 'react-icons/fi';

import '@/styles/starts-layout.css';

export default function StartsLayout() {
    const { t } = useTranslation();

    return (
        <section className="atlas-starts-layout">
            <nav
                className="atlas-starts-layout__navigation"
                aria-label={t('navigation.races')}
            >
                <NavLink
                    to="/races"
                    end
                    className={({ isActive }) =>
                        [
                            'atlas-starts-layout__tab',
                            isActive
                                ? 'atlas-starts-layout__tab--active'
                                : '',
                        ]
                            .filter(Boolean)
                            .join(' ')
                    }
                >
                    <FiFlag size={18} aria-hidden="true" />

                    <span>
                        {t('starts.myRaces')}
                    </span>
                </NavLink>

                <NavLink
                    to="/races/catalog"
                    className={({ isActive }) =>
                        [
                            'atlas-starts-layout__tab',
                            isActive
                                ? 'atlas-starts-layout__tab--active'
                                : '',
                        ]
                            .filter(Boolean)
                            .join(' ')
                    }
                >
                    <FiCalendar size={18} aria-hidden="true" />

                    <span>
                        {t('starts.catalog')}
                    </span>
                </NavLink>
            </nav>

            <div className="atlas-starts-layout__content">
                <Outlet />
            </div>
        </section>
    );
}