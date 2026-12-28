import { lazy, Suspense } from 'react';
import {
    Routes,
    Route,
    Navigate,
} from 'react-router-dom';

import PWAUpdate from '@/components/PWAUpdate';

import WelcomePage from '@/pages/WelcomePage';
import LoginPage from '@/pages/LoginPage';
import OnboardingPage from '@/pages/OnboardingPage';

import ProtectedRoute from '@/routes/ProtectedRoute';

import MainLayout from '@/layouts/MainLayout';
import StartsLayout from '@/layouts/StartsLayout';

import MapPage from '@/pages/MapPage';
import RacesPage from '@/pages/RacesPage';
import RaceCatalogPage from '@/pages/RaceCatalogPage';
import SettingsPage from '@/pages/SettingsPage';
import RecordsPage from '@/pages/RecordsPage';
import AthletesPage from '@/pages/AthletesPage';
import AthleteProfilePage from '@/pages/AthleteProfilePage';


const RecapPage = lazy(() => import('@/pages/RecapPage'));

export default function App() {
    return (
        <>
            <PWAUpdate />

            <Routes>
                {/* Public routes */}

                <Route
                    path="/"
                    element={<WelcomePage />}
                />

                <Route
                    path="/login"
                    element={<LoginPage />}
                />


                {/* Protected routes */}

                <Route element={<ProtectedRoute />}>

                    {/* Initial setup */}

                    <Route
                        path="/onboarding"
                        element={<OnboardingPage />}
                    />


                    {/* Main application */}

                    <Route element={<MainLayout />}>

                        <Route
                            path="/map"
                            element={<MapPage />}
                        />


                        {/* Starts & Catalog */}

                        <Route
                            path="/races"
                            element={<StartsLayout />}
                        >
                            <Route
                                index
                                element={<RacesPage />}
                            />

                            <Route
                                path="catalog"
                                element={<RaceCatalogPage />}
                            />
                        </Route>


                        {/* Legacy catalog route */}

                        <Route
                            path="/catalog"
                            element={
                                <Navigate
                                    to="/races/catalog"
                                    replace
                                />
                            }
                        />


                        {/* Records */}

                        <Route
                            path="/records"
                            element={<RecordsPage />}
                        />


                        <Route path="/recap" element={<Suspense fallback={null}><RecapPage /></Suspense>} />

                        {/* Athletes */}

                        <Route
                            path="/athletes"
                            element={<AthletesPage />}
                        />

                        <Route
                            path="/athletes/:username"
                            element={<AthleteProfilePage />}
                        />


                        {/* Profile */}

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