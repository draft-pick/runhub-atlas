
import {
    Navigate,
    Outlet,
    useLocation,
} from 'react-router-dom';

import { Button, Flex, Result } from 'antd';
import { FiRefreshCw } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import AtlasLoader from '@/components/AtlasLoader';

import { useAuth } from '@/hooks/useAuth';
import useMinimumLoading from '@/hooks/useMinimumLoading';

export default function ProtectedRoute() {
    const { t } = useTranslation();
    const location = useLocation();

    const {
        isAuthenticated,
        isLoading,
        needsOnboarding,
        error,
        refreshUser,
    } = useAuth();

    const showLoader = useMinimumLoading(isLoading);

    if (isLoading || showLoader) {
        return (
            <AtlasLoader
                size="large"
                showBrand
                showText
                fullscreen
            />
        );
    }

    if (error) {
        return (
            <Flex
                align="center"
                justify="center"
                style={{
                    minHeight: '100dvh',
                    padding: 24,
                }}
            >
                <Result
                    status="error"
                    title={t('errors.generic')}
                    extra={
                        <Button
                            type="primary"
                            icon={<FiRefreshCw size={22} />}
                            aria-label={t('actions.retry')}
                            onClick={() =>
                                refreshUser().catch(() => {})
                            }
                            style={{
                                width: 56,
                                height: 56,
                                borderRadius: 16,
                            }}
                        />
                    }
                />
            </Flex>
        );
    }

    if (!isAuthenticated) {
        return (
            <Navigate
                to="/login"
                state={{ from: location }}
                replace
            />
        );
    }

    const isOnboardingPage =
        location.pathname.replace(/\/+$/, '') === '/onboarding';

    if (needsOnboarding && !isOnboardingPage) {
        return (
            <Navigate
                to="/onboarding"
                replace
            />
        );
    }

    if (!needsOnboarding && isOnboardingPage) {
        return (
            <Navigate
                to="/map"
                replace
            />
        );
    }

    return <Outlet />;
}
