
import { Button, Flex, Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { FiLogIn } from 'react-icons/fi';

import BrandLogo from '@/components/BrandLogo';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import LanguageSwitcher from '@/components/LanguageSwitcher';

import { useAuth } from '@/hooks/useAuth';

export default function WelcomePage() {
    const { t } = useTranslation();
    const navigate = useNavigate();

    const { isAuthenticated, isLoading } = useAuth();

    const handleEnter = () => {
        navigate(isAuthenticated ? '/map' : '/login');
    };

    return (
        <main
            style={{
                minHeight: '100dvh',
                display: 'grid',
                placeItems: 'center',
                padding: 24,
            }}
        >
            <Flex
                vertical
                align="center"
                gap={32}
                style={{
                    width: '100%',
                    maxWidth: 420,
                    textAlign: 'center',
                }}
            >
                <BrandLogo size="large" />

                <Flex
                    align="center"
                    justify="center"
                    gap={16}
                    wrap="wrap"
                >
                    <ThemeSwitcher />
                    <LanguageSwitcher />
                </Flex>

                <Tooltip title={t('actions.login')}>
                    <Button
                        type="primary"
                        aria-label={t('actions.login')}
                        icon={<FiLogIn size={26} />}
                        loading={isLoading}
                        onClick={handleEnter}
                        style={{
                            width: 56,
                            height: 56,
                            borderRadius: 16,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    />
                </Tooltip>
            </Flex>
        </main>
    );
}
