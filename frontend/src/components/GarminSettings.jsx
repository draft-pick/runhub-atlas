
import { useEffect, useState } from 'react';
import {
    Alert,
    App,
    Button,
    Form,
    Input,
    Switch,
} from 'antd';

import {
    FiWatch,
    FiKey,
    FiShield,
    FiCheck,
    FiX,
    FiRefreshCw,
    FiLink,
    FiExternalLink,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import garminApi from '@/api/garmin';
import AtlasLoader from '@/components/AtlasLoader';

import '@/styles/garmin-settings.css';


const KEY_STATUS_COLORS = {
    unknown: 'neutral',
    valid: 'success',
    invalid: 'danger',
    unavailable: 'warning',
};


export default function GarminSettings() {
    const { t, i18n } = useTranslation();
    const { message, modal } = App.useApp();

    const [form] = Form.useForm();

    const [state, setState] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [operation, setOperation] = useState(null);
    const [isReplacing, setIsReplacing] = useState(false);
    const [error, setError] = useState(null);

    const isBusy = operation !== null;

    const isConnected = Boolean(state?.is_connected);

    const showKeyForm = !isConnected || isReplacing;

    const keyStatus = state?.key_expired
        ? 'invalid'
        : state?.key_status || 'unknown';


    function formatDate(value) {
        if (!value) {
            return '—';
        }

        return new Intl.DateTimeFormat(
            i18n.resolvedLanguage === 'ru' ? 'ru-RU' : 'en-GB',
            {
                dateStyle: 'medium',
                timeStyle: 'short',
            },
        ).format(new Date(value));
    }


    function getErrorMessage(error) {
        const data = error?.response?.data;

        if (Array.isArray(data?.api_key)) {
            return data.api_key[0];
        }

        if (data?.code) {
            return t(`garmin.errors.${data.code}`, {
                defaultValue: data.detail || t('garmin.errors.generic'),
            });
        }

        return data?.detail || t('garmin.errors.generic');
    }


    useEffect(() => {
        let cancelled = false;

        async function loadStatus() {
            try {
                const data = await garminApi.getStatus();

                if (!cancelled) {
                    setState(data);
                }
            } catch {
                if (!cancelled) {
                    setError('garmin.errors.load');
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        }

        loadStatus();

        return () => {
            cancelled = true;
        };
    }, []);


    async function handleReload() {
        setIsLoading(true);
        setError(null);

        try {
            setState(await garminApi.getStatus());
        } catch {
            setError('garmin.errors.load');
        } finally {
            setIsLoading(false);
        }
    }


    async function handleConnect(values) {
        if (isBusy) {
            return;
        }

        setOperation('connect');

        try {
            const data = await garminApi.connect({
                api_key: values.api_key.trim(),
            });

            setState(data);
            setIsReplacing(false);

            form.resetFields();

            message.success(t('garmin.connectedSuccess'));
        } catch (error) {
            message.error(getErrorMessage(error));
        } finally {
            setOperation(null);
        }
    }


    async function handleVerify() {
        if (isBusy) {
            return;
        }

        setOperation('verify');

        try {
            const data = await garminApi.verify();

            setState(data);

            if (data.key_status === 'valid' && !data.key_expired) {
                message.success(t('garmin.verifySuccess'));
            } else if (
                data.key_status === 'invalid' || data.key_expired
            ) {
                message.error(t('garmin.verifyInvalid'));
            } else {
                message.warning(t('garmin.verifyUnavailable'));
            }
        } catch (error) {
            message.error(getErrorMessage(error));
        } finally {
            setOperation(null);
        }
    }


    async function handleDisconnect() {
        if (isBusy) {
            return;
        }

        setOperation('disconnect');

        try {
            const data = await garminApi.disconnect();

            setState(data);
            setIsReplacing(false);

            form.resetFields();

            message.success(t('garmin.disconnectedSuccess'));
        } catch (error) {
            message.error(getErrorMessage(error));
        } finally {
            setOperation(null);
        }
    }


    function confirmDisconnect() {
        modal.confirm({
            title: t('garmin.disconnect'),
            content: t('garmin.disconnectConfirm'),
            okText: t('garmin.disconnect'),
            cancelText: t('actions.cancel'),
            okButtonProps: {
                danger: true,
            },
            onOk: handleDisconnect,
        });
    }


    async function handleSyncChange(enabled) {
        if (isBusy) {
            return;
        }

        setOperation('settings');

        try {
            const data = await garminApi.updateSettings({
                sync_enabled: enabled,
            });

            setState(data);

            message.success(t('garmin.settingsSaved'));
        } catch (error) {
            message.error(getErrorMessage(error));
        } finally {
            setOperation(null);
        }
    }


    function handleCancelReplace() {
        form.resetFields();
        setIsReplacing(false);
    }


    return (
        <section className="atlas-garmin-settings">

            <div className="atlas-garmin-header">
                <div className="atlas-garmin-icon">
                    <FiWatch />
                </div>

                <div className="atlas-garmin-heading">
                    <h2>Garmin Connect</h2>

                    <span>
                        {t('garmin.description')}
                    </span>
                </div>

                {!isLoading && state && (
                    <span
                        className={[
                            'atlas-garmin-connection-indicator',
                            isConnected ? 'is-connected' : '',
                        ].join(' ')}
                    />
                )}
            </div>


            {isLoading ? (

                <div className="atlas-garmin-loading">
                    <AtlasLoader size="small" />
                </div>

            ) : error ? (

                <div className="atlas-garmin-error">
                    <Alert
                        type="error"
                        showIcon
                        title={t(error)}
                    />

                    <Button
                        icon={<FiRefreshCw />}
                        onClick={handleReload}
                        aria-label={t('garmin.retry')}
                    />
                </div>

            ) : state && (

                <>
                    <div className="atlas-garmin-connection">
                        <span>
                            {t('garmin.connection')}
                        </span>

                        <strong
                            className={
                                isConnected ? 'is-connected' : ''
                            }
                        >
                            {t(
                                isConnected
                                    ? 'garmin.connected'
                                    : 'garmin.notConnected',
                            )}
                        </strong>
                    </div>


                    {isConnected && (
                        <>
                            <div className="atlas-garmin-key">

                                <div className="atlas-garmin-key-header">
                                    <FiKey />

                                    <span>API Key</span>

                                    <span
                                        className={[
                                            'atlas-garmin-key-status',
                                            `is-${KEY_STATUS_COLORS[keyStatus]}`,
                                        ].join(' ')}
                                    >
                                        {t(`garmin.keyStatus.${keyStatus}`)}
                                    </span>
                                </div>

                                <div className="atlas-garmin-key-value">
                                    ••••••••••••••••••••
                                </div>

                                <div className="atlas-garmin-details">

                                    <div className="atlas-garmin-detail">
                                        <span>
                                            {t('garmin.lastKeyCheck')}
                                        </span>

                                        <strong>
                                            {formatDate(state.key_checked_at)}
                                        </strong>
                                    </div>

                                    <div className="atlas-garmin-detail">
                                        <span>
                                            {t('garmin.keyExpiration')}
                                        </span>

                                        <strong>
                                            {state.key_expires_at
                                                ? formatDate(state.key_expires_at)
                                                : t('garmin.expirationUnknown')}
                                        </strong>
                                    </div>

                                </div>
                            </div>


                            {keyStatus === 'invalid' && (
                                <Alert
                                    type="error"
                                    showIcon
                                    title={t('garmin.invalidKeyTitle')}
                                    description={t('garmin.invalidKeyDescription')}
                                />
                            )}

                            {keyStatus === 'unavailable' && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    title={t('garmin.verifyUnavailable')}
                                />
                            )}


                            {!isReplacing && (
                                <div className="atlas-garmin-actions">

                                    <button
                                        type="button"
                                        className="atlas-garmin-action"
                                        disabled={isBusy}
                                        onClick={handleVerify}
                                        aria-label={t('garmin.verify')}
                                    >
                                        {operation === 'verify' ? (
                                            <FiRefreshCw className="is-spinning" />
                                        ) : (
                                            <FiShield />
                                        )}

                                        <span>
                                            {t('garmin.verify')}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        className="atlas-garmin-action"
                                        disabled={isBusy}
                                        onClick={() => setIsReplacing(true)}
                                        aria-label={t('garmin.replace')}
                                    >
                                        <FiKey />

                                        <span>
                                            {t('garmin.replace')}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        className="atlas-garmin-action is-danger"
                                        disabled={isBusy}
                                        onClick={confirmDisconnect}
                                        aria-label={t('garmin.disconnect')}
                                    >
                                        <FiLink />

                                        <span>
                                            {t('garmin.disconnect')}
                                        </span>
                                    </button>

                                </div>
                            )}
                        </>
                    )}


                    {showKeyForm && (
                        <Form
                            form={form}
                            layout="vertical"
                            disabled={isBusy}
                            onFinish={handleConnect}
                            className="atlas-garmin-form"
                        >
                            <Form.Item
                                name="api_key"
                                label={
                                    t(
                                        isReplacing
                                            ? 'garmin.newApiKey'
                                            : 'garmin.apiKey',
                                    )
                                }
                                rules={[
                                    {
                                        required: true,
                                        whitespace: true,
                                        message: t('garmin.invalidApiKey'),
                                    },
                                    {
                                        max: 8192,
                                        message: t('garmin.invalidApiKey'),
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
                                                new Error(t('garmin.invalidApiKey')),
                                            );
                                        },
                                    },
                                ]}
                            >
                                <Input.Password
                                    prefix={<FiKey />}
                                    placeholder={t('garmin.apiKeyPlaceholder')}
                                    autoComplete="off"
                                    spellCheck={false}
                                />
                            </Form.Item>

                            <a
                                className="atlas-garmin-help"
                                href="https://developer.garmin.com/gc-developer-program/personal/"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {t('garmin.getApiKey')}
                                <FiExternalLink />
                            </a>

                            <div className="atlas-garmin-form-actions">

                                {isReplacing && (
                                    <Button
                                        icon={<FiX />}
                                        onClick={handleCancelReplace}
                                        aria-label={t('actions.cancel')}
                                    />
                                )}

                                <Button
                                    type="primary"
                                    htmlType="submit"
                                    icon={<FiCheck />}
                                    loading={operation === 'connect'}
                                    aria-label={
                                        t(
                                            isReplacing
                                                ? 'garmin.replace'
                                                : 'garmin.connect',
                                        )
                                    }
                                />

                            </div>
                        </Form>
                    )}


                    {isConnected && (
                        <div className="atlas-garmin-sync">

                            <div className="atlas-garmin-sync-header">
                                <div>
                                    <strong>
                                        {t('garmin.autoSync')}
                                    </strong>

                                    <span>
                                        {t('garmin.autoSyncDescription')}
                                    </span>
                                </div>

                                <Switch
                                    checked={state.sync_enabled}
                                    loading={operation === 'settings'}
                                    disabled={
                                        isBusy ||
                                        isReplacing ||
                                        (!state.sync_enabled && keyStatus === 'invalid')
                                    }
                                    onChange={handleSyncChange}
                                    aria-label={t('garmin.autoSync')}
                                />
                            </div>

                            <div className="atlas-garmin-details">

                                <div className="atlas-garmin-detail">
                                    <span>
                                        {t('garmin.lastSync')}
                                    </span>

                                    <strong>
                                        {formatDate(
                                            state.last_successful_sync_at,
                                        )}
                                    </strong>
                                </div>

                                <div className="atlas-garmin-detail">
                                    <span>
                                        {t('garmin.syncStatus')}
                                    </span>

                                    <strong>
                                        {t(
                                            `garmin.syncStatuses.${state.status}`,
                                        )}
                                    </strong>
                                </div>

                                <div className="atlas-garmin-detail">
                                    <span>
                                        {t('garmin.processedActivities')}
                                    </span>

                                    <strong>
                                        {state.processed_activities_count ?? 0}
                                    </strong>
                                </div>

                            </div>
                        </div>
                    )}

                </>
            )}

        </section>
    );
}
