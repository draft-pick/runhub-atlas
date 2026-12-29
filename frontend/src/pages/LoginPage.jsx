
import { useState } from 'react';

import {
    Alert,
    Button,
    Flex,
    Form,
    Input,
} from 'antd';

import {
    Navigate,
    useLocation,
    useNavigate,
} from 'react-router-dom';

import { useTranslation } from 'react-i18next';

import {
    FiArrowLeft,
    FiUser,
    FiLock,
    FiLogIn,
} from 'react-icons/fi';

import HoverTooltip from '@/components/HoverTooltip';
import BrandLogo from '@/components/BrandLogo';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import LanguageSwitcher from '@/components/LanguageSwitcher';

import { useAuth } from '@/hooks/useAuth';

export default function LoginPage() {
    const { t } = useTranslation();

    const navigate = useNavigate();
    const location = useLocation();

    const {
        login,
        isAuthenticated,
        isLoading,
    } = useAuth();

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [loginError, setLoginError] = useState(null);

    const from = location.state?.from;

    const redirectTo =
        from?.pathname &&
            from.pathname.startsWith('/') &&
            !from.pathname.startsWith('//') &&
            from.pathname !== '/login'
            ? `${from.pathname}${from.search || ''}${from.hash || ''}`
            : '/map';

    const handleLogin = async (values) => {
        setLoginError(null);
        setIsSubmitting(true);

        try {
            await login({
                username: values.username.trim(),
                password: values.password,
            });

            navigate(redirectTo, { replace: true });
        } catch (error) {
            const status = error.response?.status;

            if (status === 401) {
                setLoginError('auth.invalidCredentials');
            } else if (status === 403) {
                setLoginError('auth.accessDenied');
            } else if (status === 429) {
                setLoginError('auth.tooManyAttempts');
            } else if (!error.response) {
                setLoginError('errors.network');
            } else {
                setLoginError('errors.generic');
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    if (!isLoading && isAuthenticated) {
        return <Navigate to={redirectTo} replace />;
    }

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
                    maxWidth: 360,
                }}
            >
                <BrandLogo
                    size="medium"
                    showDescription={false}
                />

                <Form
                    layout="vertical"
                    requiredMark={false}
                    onFinish={handleLogin}
                    disabled={isSubmitting || isLoading}
                    style={{ width: '100%' }}
                >
                    <Form.Item
                        name="username"
                        rules={[
                            {
                                required: true,
                                whitespace: true,
                                message: t('errors.required'),
                            },
                        ]}
                    >
                        <Input
                            size="large"
                            prefix={<FiUser />}
                            placeholder={t('auth.username')}
                            aria-label={t('auth.username')}
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                        />
                    </Form.Item>

                    <Form.Item
                        name="password"
                        rules={[
                            {
                                required: true,
                                message: t('errors.required'),
                            },
                        ]}
                    >
                        <Input.Password
                            size="large"
                            prefix={<FiLock />}
                            placeholder={t('auth.password')}
                            aria-label={t('auth.password')}
                            autoComplete="current-password"
                        />
                    </Form.Item>

                    {loginError && (
                        <Alert
                            type="error"
                            showIcon
                            message={t(loginError)}
                            style={{ marginBottom: 24 }}
                        />
                    )}

                    <Flex justify="center" gap={12}>
                        <HoverTooltip title={t('actions.back')}>
                            <Button
                                aria-label={t('actions.back')}
                                icon={<FiArrowLeft size={22} />}
                                onClick={() => navigate('/')}
                                style={{
                                    width: 56,
                                    height: 56,
                                    borderRadius: 16,
                                }}
                            />
                        </HoverTooltip>

                        <HoverTooltip title={t('actions.login')}>
                            <Button
                                type="primary"
                                htmlType="submit"
                                aria-label={t('actions.login')}
                                icon={<FiLogIn size={26} />}
                                loading={isSubmitting}
                                style={{
                                    width: 56,
                                    height: 56,
                                    borderRadius: 16,
                                }}
                            />
                        </HoverTooltip>
                    </Flex>
                </Form>

                <Flex
                    align="center"
                    justify="center"
                    gap={16}
                    wrap="wrap"
                >
                    <ThemeSwitcher />
                    <LanguageSwitcher />
                </Flex>
            </Flex>
        </main>
    );
}
