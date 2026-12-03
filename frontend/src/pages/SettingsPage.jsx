
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, Avatar, Button, Flex, Typography } from 'antd';
import { FiLogOut, FiUser } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/hooks/useAuth';
import GarminSettings from '@/components/GarminSettings';

const { Title, Text } = Typography;


export default function SettingsPage() {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { message } = App.useApp();

    const { user, logout } = useAuth();

    const [isLoggingOut, setIsLoggingOut] =
        useState(false);

    const fullName = [
        user?.first_name,
        user?.last_name,
    ].filter(Boolean).join(' ');


    const handleLogout = async () => {
        if (isLoggingOut) return;

        setIsLoggingOut(true);

        try {
            await logout();

            navigate('/login', {
                replace: true,
            });
        } catch {
            message.error(
                t('errors.generic'),
            );
        } finally {
            setIsLoggingOut(false);
        }
    };


    return (
        <main
            className="atlas-settings-page"
            style={{
                padding: 24,
                maxWidth: 720,
                margin: '0 auto',
            }}
        >
            <Title level={2}>
                {t('navigation.profile')}
            </Title>

            <Flex
                align="center"
                gap={16}
                style={{
                    padding: '24px 0',
                }}
            >
                <Avatar
                    size={64}
                    icon={<FiUser size={28} />}
                />

                <Flex vertical flex={1} gap={4}>
                    <Text strong>
                        {fullName || user?.username}
                    </Text>

                    <Text type="secondary">
                        @{user?.username}
                    </Text>
                </Flex>

                <Button
                    type="text"
                    danger
                    size="large"
                    icon={<FiLogOut size={22} />}
                    loading={isLoggingOut}
                    onClick={handleLogout}
                    aria-label={t('auth.logout')}
                    style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                    }}
                />
            </Flex>

            <GarminSettings />

        </main>
    );
}
