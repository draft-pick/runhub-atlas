import '@/styles/pwa.css';
import { useEffect } from 'react';
import { App } from 'antd';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

export default function PWAUpdate() {
    const { notification } = App.useApp();
    const { t } = useTranslation();

    const {
        offlineReady: [offlineReady, setOfflineReady],
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        onRegisteredSW(swUrl, registration) {
            if (registration) {
                registration.update().catch(console.error);
            }
        },

        onRegisterError(error) {
            console.error('Atlas Service Worker:', error);
        },
    });

    useEffect(() => {
        if (!offlineReady) {
            return;
        }

        notification.success({
            key: 'atlas-pwa-ready',
            title: t('pwa.offlineReady', {
                defaultValue: 'Atlas готов к работе',
            }),
            description: t('pwa.offlineReadyDescription', {
                defaultValue: 'Ресурсы интерфейса сохранены на устройстве.',
            }),
            placement: 'top',
            duration: 4,
        });

        setOfflineReady(false);
    }, [
        offlineReady,
        notification,
        setOfflineReady,
        t,
    ]);

    useEffect(() => {
        if (!needRefresh) {
            return;
        }

        notification.info({
            key: 'atlas-pwa-update',

            title: t('pwa.updateAvailable', {
                defaultValue: 'Доступна новая версия Atlas',
            }),

            description: t('pwa.updateDescription', {
                defaultValue: 'Обновите приложение, чтобы получить последние изменения.',
            }),

            placement: 'top',
            duration: 0,

            actions: (
                <button
                    type="button"
                    className="atlas-pwa-update-button"
                    onClick={() => updateServiceWorker(true)}
                >
                    {t('pwa.update', {
                        defaultValue: 'Обновить',
                    })}
                </button>
            ),

            onClose: () => setNeedRefresh(false),
        });
    }, [
        needRefresh,
        notification,
        setNeedRefresh,
        updateServiceWorker,
        t,
    ]);

    return null;
}