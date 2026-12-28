import { useState } from 'react';

import {
    Alert,
    App,
    Button,
    Collapse,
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
    FiHelpCircle,
} from 'react-icons/fi';

import { useTranslation } from 'react-i18next';

import garminApi from '@/api/garmin';

import { useGarminSync } from '@/contexts/GarminSyncContext';

import AtlasLoader from '@/components/AtlasLoader';
import GarminKeyTutorial from '@/components/GarminKeyTutorial';
import GarminSyncProgress from '@/components/GarminSyncProgress';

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

    const {
        status: state,
        isLoading,
        isSyncing,
        isWaiting,
        isSyncActive,

        isRequestingSync,
        canRequestSync,
        requestSync,

        error,
        refreshStatus,
    } = useGarminSync();

    const [operation, setOperation] = useState(null);
    const [isReplacing, setIsReplacing] = useState(false);
    const [isTutorialOpen, setIsTutorialOpen] = useState(false);

    const isBusy =
        operation !== null ||
        isSyncing ||
        isRequestingSync;

    const isConnected = Boolean(state?.is_connected);

    const showKeyForm = !isConnected || isReplacing;

    const keyStatus = state?.key_expired
        ? 'invalid'
        : state?.key_status || 'unknown';

    const manualSyncLabel = t('garmin.manualSync', {
        defaultValue:
            i18n.resolvedLanguage === 'ru'
                ? 'Синхронизировать'
                : 'Sync now',
    });


    // ========================================================
    // HELPERS
    // ========================================================

    function formatDate(value) {
        if (!value) {
            return '—';
        }

        return new Intl.DateTimeFormat(
            i18n.resolvedLanguage === 'ru'
                ? 'ru-RU'
                : 'en-GB',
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
                defaultValue:
                    data.detail || t('garmin.errors.generic'),
            });
        }

        return data?.detail || t('garmin.errors.generic');
    }


    // ========================================================
    // MANUAL SYNC
    // ========================================================

    async function handleManualSync() {
        if (
            isBusy ||
            isReplacing ||
            !canRequestSync
        ) {
            return;
        }

        try {
            await requestSync();
        } catch (error) {
            message.error(getErrorMessage(error));
        }
    }


    // ========================================================
    // CONNECT
    // ========================================================

    async function handleConnect(values) {
        if (isBusy) {
            return;
        }

        setOperation('connect');

        try {
            await garminApi.connect({
                api_key: values.api_key.trim(),
            });

            refreshStatus();

            setIsReplacing(false);

            form.resetFields();

            message.success(t('garmin.connectedSuccess'));
        } catch (error) {
            message.error(getErrorMessage(error));
        } finally {
            setOperation(null);
        }
    }


    // ========================================================
    // VERIFY
    // ========================================================

    async function handleVerify() {
        if (isBusy) {
            return;
        }

        setOperation('verify');

        try {
            const data = await garminApi.verify();

            refreshStatus();

            if (
                data.key_status === 'valid' &&
                !data.key_expired
            ) {
                message.success(t('garmin.verifySuccess'));
            } else if (
                data.key_status === 'invalid' ||
                data.key_expired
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


    // ========================================================
    // DISCONNECT
    // ========================================================

    async function handleDisconnect() {
        if (isBusy) {
            return;
        }

        setOperation('disconnect');

        try {
            await garminApi.disconnect();

            refreshStatus();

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


    // ========================================================
    // SYNC SETTINGS
    // ========================================================

    async function handleSyncChange(enabled) {
        if (isBusy) {
            return;
        }

        setOperation('settings');

        try {
            await garminApi.updateSettings({
                sync_enabled: enabled,
            });

            refreshStatus();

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


    // ========================================================
    // CONNECTION MANAGEMENT
    // ========================================================

    const connectionItems = [
        {
            key: 'connection',

            label: (
                <div className="atlas-garmin-collapse-label">
                    <FiKey />

                    <span>
                        {t('garmin.manageConnection', {
                            defaultValue:
                                i18n.resolvedLanguage === 'ru'
                                    ? 'Управление подключением'
                                    : 'Manage connection',
                        })}
                    </span>
                </div>
            ),

            children: (
                <div className="atlas-garmin-collapse-content">

                    {isConnected && (
                        <>
                            {/* API KEY */}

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
                                            {formatDate(
                                                state?.key_checked_at,
                                            )}
                                        </strong>
                                    </div>

                                    <div className="atlas-garmin-detail">
                                        <span>
                                            {t('garmin.keyExpiration')}
                                        </span>

                                        <strong>
                                            {state?.key_expires_at
                                                ? formatDate(
                                                    state.key_expires_at,
                                                )
                                                : t(
                                                    'garmin.expirationUnknown',
                                                )}
                                        </strong>
                                    </div>

                                </div>
                            </div>


                            {/* KEY WARNINGS */}

                            {keyStatus === 'invalid' && (
                                <Alert
                                    type="error"
                                    showIcon
                                    title={t('garmin.invalidKeyTitle')}
                                    description={
                                        t('garmin.invalidKeyDescription')
                                    }
                                />
                            )}

                            {keyStatus === 'unavailable' && (
                                <Alert
                                    type="warning"
                                    showIcon
                                    title={t('garmin.verifyUnavailable')}
                                />
                            )}


                            {/* KEY ACTIONS */}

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


                    {/* CONNECTION FORM */}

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
                                                new Error(
                                                    t('garmin.invalidApiKey'),
                                                ),
                                            );
                                        },
                                    },
                                ]}
                            >
                                <Input.Password
                                    prefix={<FiKey />}
                                    placeholder={
                                        t('garmin.apiKeyPlaceholder')
                                    }
                                    autoComplete="off"
                                    spellCheck={false}
                                    maxLength={8192}
                                />
                            </Form.Item>

                            <Button
                                type="link"
                                htmlType="button"
                                className="atlas-garmin-help"
                                disabled={isBusy}
                                onClick={() => setIsTutorialOpen(true)}
                            >
                                {t('garminTutorial.trigger')}
                                <FiHelpCircle />
                            </Button>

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

                </div>
            ),
        },
    ];


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <section className="atlas-garmin-settings">

            {/* HEADER */}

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

                {!isLoading && isConnected && (
                    <Button
                        type="default"
                        icon={
                            <FiRefreshCw
                                className={
                                    isSyncActive
                                        ? 'is-spinning'
                                        : undefined
                                }
                            />
                        }
                        disabled={
                            isBusy ||
                            isReplacing ||
                            !canRequestSync
                        }
                        onClick={handleManualSync}
                        aria-label={manualSyncLabel}
                    />
                )}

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

            ) : error && !state ? (

                <div className="atlas-garmin-error">
                    <Alert
                        type="error"
                        showIcon
                        title={t('garmin.errors.load')}
                    />

                    <Button
                        icon={<FiRefreshCw />}
                        onClick={refreshStatus}
                        aria-label={t('garmin.retry')}
                    />
                </div>

            ) : state && (

                <>

                    {/* CONNECTION STATUS */}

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


                    {/* SYNC PROGRESS */}

                    {isConnected && isSyncActive && (
                        <GarminSyncProgress variant="detailed" />
                    )}


                    {/* AUTOMATIC SYNC SETTINGS */}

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
                                        (
                                            !state.sync_enabled &&
                                            keyStatus === 'invalid'
                                        )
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
                                            state.last_sync_finished_at,
                                        )}
                                    </strong>
                                </div>

                                <div className="atlas-garmin-detail">
                                    <span>{t('garmin.lastSuccessfulSync')}</span>
                                    <strong>{formatDate(state.last_successful_sync_at)}</strong>
                                </div>

                                <div className="atlas-garmin-detail">
                                    <span>
                                        {t('garmin.syncStatus')}
                                    </span>

                                    <strong>
                                        {isWaiting
                                            ? t('garminSync.stages.waiting')
                                            : t(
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


                    {isConnected && state.status === 'error' && state.errors_count > 0 && (
                        <Alert
                            type="warning"
                            showIcon
                            title={t('garmin.syncErrors', { count: state.errors_count })}
                        />
                    )}

                    {/* CONNECTION WARNING */}

                    {isConnected && keyStatus === 'invalid' && (
                        <Alert
                            type="error"
                            showIcon
                            title={t('garmin.invalidKeyTitle')}
                        />
                    )}


                    {/* CONNECTION MANAGEMENT */}

                    <Collapse
                        className="atlas-garmin-collapse"
                        bordered={false}
                        expandIconPlacement="end"
                        items={connectionItems}
                    />

                </>
            )}

            <GarminKeyTutorial
                open={isTutorialOpen}
                onClose={() => setIsTutorialOpen(false)}
            />

        </section>
    );
}