import {
    Routes,
    Route,
    Navigate,
} from 'react-router-dom';

import { Flex, Typography } from 'antd';
import { useTranslation } from 'react-i18next';

import PWAUpdate from '@/components/PWAUpdate';

import WelcomePage from '@/pages/WelcomePage';
import LoginPage from '@/pages/LoginPage';
import OnboardingPage from '@/pages/OnboardingPage';

import ProtectedRoute from '@/routes/ProtectedRoute';
import MainLayout from '@/layouts/MainLayout';

import MapPage from '@/pages/MapPage';
import RacesPage from '@/pages/RacesPage';
import RaceCatalogPage from '@/pages/RaceCatalogPage';
import SettingsPage from '@/pages/SettingsPage';
import RecordsPage from '@/pages/RecordsPage';

const { Title } = Typography;

function PlaceholderPage({ title }) {
    const { t } = useTranslation();

    return (
        <Flex
            align="center"
            justify="center"
            style={{
                minHeight: 'calc(100dvh - 80px)',
            }}
        >
            <Title level={2}>
                {t(title)}
            </Title>
        </Flex>
    );
}

export default function App() {
    return (
        <>
            <PWAUpdate />

            <Routes>
                {/* Public routes */}
                <Route path="/" element={<WelcomePage />} />
                <Route path="/login" element={<LoginPage />} />

                {/* Protected routes */}
                <Route element={<ProtectedRoute />}>

                    {/* Initial setup */}
                    <Route
                        path="/onboarding"
                        element={<OnboardingPage />}
                    />

                    {/* Main application */}
                    <Route element={<MainLayout />}>
                        <Route path="/map" element={<MapPage />} />

                        <Route path="/races" element={<RacesPage />} />

                        <Route path="/records" element={<RecordsPage />} />

                        <Route
                            path="/catalog"
                            element={<RaceCatalogPage />}
                        />

                        <Route
                            path="/profile"
                            element={<SettingsPage />}
                        />
                    </Route>
                </Route>

                {/* Fallback */}
                <Route
                    path="*"
                    element={<Navigate to="/" replace />}
                />
            </Routes>
        </>
    );
}