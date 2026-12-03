
import { Outlet } from 'react-router-dom';
import { FiMap } from 'react-icons/fi';

import Navigation from '@/components/Navigation';

import '@/styles/layout.css';

export default function MainLayout() {
    return (
        <div className="atlas-layout">
            <aside className="atlas-layout__sidebar">
                <div className="atlas-layout__brand">
                    <FiMap
                        size={28}
                        aria-hidden="true"
                    />

                    <span className="atlas-layout__brand-title">
                        ATLAS
                    </span>
                </div>

                <Navigation />
            </aside>

            <main className="atlas-layout__content">
                <Outlet />
            </main>
        </div>
    );
}
