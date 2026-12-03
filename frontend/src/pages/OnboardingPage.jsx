import '@/styles/onboarding.css';
import { useState } from 'react';
import { Alert, Button, Form, Input } from 'antd';
import {
    FiWatch,
    FiKey,
    FiCheck,
    FiArrowRight,
    FiShield,
    FiExternalLink,
} from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import BrandLogo from '@/components/BrandLogo';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import LanguageSwitcher from '@/components/LanguageSwitcher';

import { useAuth } from '@/hooks/useAuth';
import { garminApi } from '@/api/garmin';

export default function OnboardingPage() {
    const { t } = useTranslation();
    const { completeOnboarding } = useAuth();

    const [form] = Form.useForm();

    const [isConnecting, setIsConnecting] =
        useState(false);

    const [isSkipping, setIsSkipping] =
        useState(false);

    const [error, setError] = useState(null);

    const isBusy = isConnecting || isSkipping;

    // ========================================================
    // CONNECT GARMIN
    // ========================================================

    const handleConnect = async (values) => {
        if (isBusy) return;

        setError(null);
        setIsConnecting(true);

        try {
            await garminApi.connect({
                api_key: values.api_key.trim(),
            });

            form.resetFields();

            await completeOnboarding();
        } catch (err) {
            const data = err.response?.data;

            const apiKeyError = data?.api_key;

            if (apiKeyError) {
                form.setFields([
                    {
                        name: 'api_key',
                        errors: Array.isArray(apiKeyError)
                            ? apiKeyError.map(String)
                            : [String(apiKeyError)],
                    },
                ]);
            } else {
                const detail =
                    data?.detail ?? data?.non_field_errors;

                setError(
                    Array.isArray(detail)
                        ? detail.join(' ')
                        : typeof detail === 'string'
                            ? detail
                            : t('onboarding.connectError'),
                );
            }
        } finally {
            setIsConnecting(false);
        }
    };

    // ========================================================
    // SKIP ONBOARDING
    // ========================================================

    const handleSkip = async () => {
        if (isBusy) return;

        setError(null);
        setIsSkipping(true);

        try {
            await completeOnboarding();
        } catch {
            setError(
                t('onboarding.completeError'),
            );
        } finally {
            setIsSkipping(false);
        }
    };

    // ========================================================
    // RENDER
    // ========================================================

    return (
        <main className="atlas-onboarding-page">

            {/* Content */}

            <div className="atlas-onboarding-page__content">
                <section className="atlas-onboarding-page__card">

                    {/* Introduction */}

                    <div className="atlas-onboarding-page__intro">
                        <div className="atlas-onboarding-page__icon">
                            <FiWatch size={36} />
                        </div>

                        <span className="atlas-onboarding-page__eyebrow">
                            {t('onboarding.setup')}
                        </span>

                        <h1>
                            {t('onboarding.title')}
                        </h1>

                        <p>
                            {t('onboarding.description')}
                        </p>
                    </div>

                    {/* Connection form */}

                    <Form
                        form={form}
                        layout="vertical"
                        requiredMark={false}
                        disabled={isBusy}
                        onFinish={handleConnect}
                        className="atlas-onboarding-page__form"
                    >
                        {error && (
                            <Alert
                                type="error"
                                showIcon
                                title={error}
                                closable
                                onClose={() => setError(null)}
                            />
                        )}

                        <Form.Item
                            name="api_key"
                            label={t('onboarding.apiKey')}
                            rules={[
                                {
                                    required: true,
                                    whitespace: true,
                                    message: t('errors.required'),
                                },
                                {
                                    max: 8192,
                                },
                                {
                                    validator: (_, value) => {
                                        if (
                                            !value ||
                                            !/\s/.test(value.trim())
                                        ) {
                                            return Promise.resolve();
                                        }

                                        return Promise.reject(
                                            new Error(
                                                t('onboarding.invalidApiKey'),
                                            ),
                                        );
                                    },
                                },
                            ]}
                        >
                            <Input.Password
                                size="large"
                                prefix={<FiKey size={18} />}
                                placeholder={t(
                                    'onboarding.apiKeyPlaceholder',
                                )}
                                autoComplete="off"
                                spellCheck={false}
                                maxLength={8192}
                            />
                        </Form.Item>

                        {/* Garmin documentation */}

                        <a
                            href="https://developer.garmin.com/gc-developer-program/personal/"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="atlas-onboarding-page__help"
                        >
                            <span>
                                {t('onboarding.getApiKey')}
                            </span>

                            <FiExternalLink size={14} />
                        </a>

                        {/* Actions */}

                        <div className="atlas-onboarding-page__actions">
                            <Button
                                type="primary"
                                size="large"
                                htmlType="submit"
                                icon={<FiCheck size={20} />}
                                loading={isConnecting}
                                disabled={isSkipping}
                                block
                            >
                                {t('onboarding.connect')}
                            </Button>

                            <Button
                                type="text"
                                size="large"
                                icon={<FiArrowRight size={18} />}
                                onClick={handleSkip}
                                loading={isSkipping}
                                disabled={isConnecting}
                                block
                            >
                                {t('onboarding.skip')}
                            </Button>
                        </div>
                    </Form>

                    {/* Security information */}

                    <div className="atlas-onboarding-page__security">
                        <FiShield size={18} />

                        <span>
                            {t('onboarding.security')}
                        </span>
                    </div>
                </section>
            </div>
        </main>
    );
}
