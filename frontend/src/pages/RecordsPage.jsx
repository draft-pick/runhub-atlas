import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, App, Button } from 'antd';
import { FiRefreshCw } from 'react-icons/fi';
import { LuTrophy } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';

import { useRecords } from '@/hooks/useRecords';
import useMinimumLoading from '@/hooks/useMinimumLoading';

import { useGarminSync } from '@/contexts/GarminSyncContext';

import AtlasLoader from '@/components/AtlasLoader';
import RunningStatistics from '@/components/RunningStatistics';
import RecordHeroSlider from '@/components/RecordHeroSlider';
import RecordListItem from '@/components/RecordListItem';
import GarminSyncProgress from '@/components/GarminSyncProgress';

import '@/styles/records.css';


export default function RecordsPage() {
    const { t, i18n } = useTranslation();
    const { message } = App.useApp();
    const navigate = useNavigate();

    const {
        items,
        statistics,
        achievedRecords,
        achievedCount,
        totalCount,
        isLoading,
        isEmpty,
        error,
        reload,
    } = useRecords();

    const {
        isLoading: isGarminLoading,
        isConnected,
        isSyncActive,
        canRequestSync,
        requestSync,
    } = useGarminSync();

    const showLoader = useMinimumLoading(isLoading);

    const [selectedDistance, setSelectedDistance] =
        useState('10km');

    const selectedIndex = achievedRecords.findIndex(
        (item) => item.id === selectedDistance,
    );

    const activeIndex = selectedIndex >= 0
        ? selectedIndex
        : 0;

    const activeDistance =
        achievedRecords[activeIndex]?.id ?? null;

    const isRefreshDisabled =
        isLoading ||
        showLoader ||
        isGarminLoading ||
        isSyncActive ||
        (isConnected && !canRequestSync);

    const refreshLabel = isConnected
        ? t('garmin.manualSync', {
            defaultValue:
                i18n.resolvedLanguage === 'ru'
                    ? 'Синхронизировать'
                    : 'Sync now',
        })
        : t('records.refresh');


    // ========================================================
    // REFRESH / MANUAL SYNC
    // ========================================================

    async function handleRefresh() {
        if (isRefreshDisabled) {
            return;
        }

        // Если Garmin не подключён,
        // обновляем данные из локальной базы.

        if (!isConnected) {
            reload();
            return;
        }

        // Если Garmin подключён,
        // отправляем запрос на ручную синхронизацию.

        try {
            await requestSync();
        } catch (error) {
            const data = error?.response?.data;

            const errorMessage = data?.code
                ? t(`garmin.errors.${data.code}`, {
                    defaultValue:
                        data.detail ||
                        t('garmin.errors.generic'),
                })
                : data?.detail ||
                    t('garmin.errors.generic');

            message.error(errorMessage);
        }
    }


    // ========================================================
    // RECORD SELECTION
    // ========================================================

    function handleSliderChange(index) {
        const item = achievedRecords[index];

        if (item) {
            setSelectedDistance(item.id);
        }
    }


    function handleRecordSelect(distanceId) {
        setSelectedDistance(distanceId);
    }


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <main className="atlas-records-page">

            <header className="atlas-records-header">

                <div className="atlas-records-heading">
                    <h1>
                        {t('records.title')}
                    </h1>

                    <p>
                        {t('records.subtitle')}
                    </p>
                </div>

                <Button
                    type="text"
                    className="atlas-records-refresh"
                    icon={
                        <FiRefreshCw
                            className={
                                isSyncActive
                                    ? 'is-spinning'
                                    : undefined
                            }
                        />
                    }
                    onClick={handleRefresh}
                    disabled={isRefreshDisabled}
                    aria-label={refreshLabel}
                />

            </header>


            <GarminSyncProgress variant="default" />


            {isLoading || showLoader ? (

                <div className="atlas-records-loading">
                    <AtlasLoader size="medium" />
                </div>

            ) : error ? (

                <div className="atlas-records-error">

                    <Alert
                        type="error"
                        showIcon
                        title={t('records.loadError')}
                    />

                    <Button
                        icon={<FiRefreshCw />}
                        onClick={reload}
                        aria-label={t('records.refresh')}
                    />

                </div>

            ) : (

                <div className="atlas-records-content">

                    <Button type="primary" size="large" onClick={() => navigate('/recap')} className="atlas-records-recap-link">{t('recap.open')}</Button>

                    <RunningStatistics statistics={statistics} />

                    {isEmpty ? (

                        <section className="atlas-records-empty">

                            <div className="atlas-records-empty-icon">
                                <LuTrophy />
                            </div>

                            <h2>
                                {t('records.emptyTitle')}
                            </h2>

                            <p>
                                {t('records.emptyDescription')}
                            </p>

                        </section>

                    ) : (

                        <RecordHeroSlider
                            items={achievedRecords}
                            activeIndex={activeIndex}
                            onChange={handleSliderChange}
                        />

                    )}


                    <section className="atlas-records-list-section">

                        <header className="atlas-records-list-header">

                            <h2>
                                {t('records.allRecords')}
                            </h2>

                            <span className="atlas-records-count">
                                {achievedCount}
                                <span> / </span>
                                {totalCount}
                            </span>

                        </header>


                        <div className="atlas-records-list">

                            {items.map((item) => (
                                <RecordListItem
                                    key={item.id}
                                    item={item}
                                    isActive={
                                        item.id === activeDistance
                                    }
                                    onSelect={handleRecordSelect}
                                />
                            ))}

                        </div>

                    </section>

                </div>

            )}

        </main>
    );
}