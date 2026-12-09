import { useState } from 'react';
import { App, Collapse, Switch } from 'antd';
import { FiShield, FiLock } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import api from '@/api/client';

import '@/styles/privacy-settings.css';


const PRIVACY_FIELDS = [
    'is_public',
    'show_past_races',
    'show_future_races',
    'show_records',
    'show_statistics',
];


export default function PrivacySettings({
    user,
    onChange,
}) {
    const { t } = useTranslation();
    const { message } = App.useApp();

    const [operation, setOperation] = useState(null);

    const profile = user?.athlete_profile;

    const isPublic = Boolean(profile?.is_public);
    const isBusy = operation !== null;


    // ========================================================
    // UPDATE PRIVACY
    // ========================================================

    const handleChange = async (field, checked) => {
        if (isBusy || !profile) return;

        setOperation(field);

        try {
            await api.patch('accounts/profile/', {
                [field]: checked,
            });

            await onChange();

            message.success(
                t('privacy.saved'),
            );
        } catch {
            message.error(
                t('privacy.saveError'),
            );
        } finally {
            setOperation(null);
        }
    };


    // ========================================================
    // COLLAPSE CONTENT
    // ========================================================

    const items = [
        {
            key: 'privacy',

            label: (
                <div className="atlas-privacy-heading">

                    <div className="atlas-privacy-icon">
                        <FiShield />
                    </div>

                    <div className="atlas-privacy-heading-text">
                        <strong>
                            {t('privacy.title')}
                        </strong>

                        <span>
                            {t(
                                isPublic
                                    ? 'privacy.publicProfile'
                                    : 'privacy.privateProfile',
                            )}
                        </span>
                    </div>

                </div>
            ),

            children: (
                <div className="atlas-privacy-content">

                    {PRIVACY_FIELDS.map((field) => {
                        const isMainField =
                            field === 'is_public';

                        const disabled =
                            !profile ||
                            isBusy ||
                            (!isMainField && !isPublic);

                        return (
                            <div
                                key={field}
                                className={[
                                    'atlas-privacy-item',
                                    !isMainField && !isPublic
                                        ? 'is-disabled'
                                        : '',
                                ].join(' ')}
                            >
                                <div className="atlas-privacy-item-text">

                                    <strong>
                                        {t(`privacy.fields.${field}.title`)}
                                    </strong>

                                    <span>
                                        {t(
                                            `privacy.fields.${field}.description`,
                                        )}
                                    </span>

                                </div>

                                <Switch
                                    checked={Boolean(profile?.[field])}
                                    loading={operation === field}
                                    disabled={disabled}
                                    onChange={(checked) =>
                                        handleChange(field, checked)
                                    }
                                    aria-label={t(
                                        `privacy.fields.${field}.title`,
                                    )}
                                />
                            </div>
                        );
                    })}

                    <div className="atlas-privacy-notice">
                        <FiLock />

                        <span>
                            {t('privacy.notice')}
                        </span>
                    </div>

                </div>
            ),
        },
    ];


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <section className="atlas-privacy-settings">

            <Collapse
                className="atlas-privacy-collapse"
                bordered={false}
                expandIconPlacement="end"
                items={items}
            />

        </section>
    );
}