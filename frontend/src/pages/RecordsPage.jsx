import { useState } from 'react';
import { Alert, Button } from 'antd';
import { FiRefreshCw } from 'react-icons/fi';
import { LuTrophy } from 'react-icons/lu';
import { useTranslation } from 'react-i18next';

import { useRecords } from '@/hooks/useRecords';
import useMinimumLoading from '@/hooks/useMinimumLoading';

import AtlasLoader from '@/components/AtlasLoader';
import RecordHeroSlider from '@/components/RecordHeroSlider';
import RecordListItem from '@/components/RecordListItem';
import GarminSyncProgress from '@/components/GarminSyncProgress';

import '@/styles/records.css';


export default function RecordsPage() {
    const { t } = useTranslation();

    const {
        items,
        achievedRecords,
        achievedCount,
        totalCount,
        isLoading,
        isEmpty,
        error,
        reload,
    } = useRecords();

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


    function handleSliderChange(index) {
        const item = achievedRecords[index];

        if (item) {
            setSelectedDistance(item.id);
        }
    }


    function handleRecordSelect(distanceId) {
        setSelectedDistance(distanceId);
    }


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
                    icon={<FiRefreshCw />}
                    onClick={reload}
                    disabled={isLoading || showLoader}
                    aria-label={t('records.refresh')}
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