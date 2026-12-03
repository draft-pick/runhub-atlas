
import { useEffect, useState } from 'react';
import { Alert, App, Button, Empty, Input } from 'antd';
import {
    FiCalendar,
    FiPlus,
    FiSearch,
    FiRefreshCw,
    FiMapPin,
    FiEdit2,
    FiTrash2,
} from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import AtlasLoader from '@/components/AtlasLoader';
import RaceDrawer from '@/components/RaceDrawer';

import { racesApi } from '@/api/races';

import useMinimumLoading from '@/hooks/useMinimumLoading';

import '@/styles/race-catalog.css';

export default function RaceCatalogPage() {
    const { t } = useTranslation();
    const { message, modal } = App.useApp();

    // Catalog state

    const [races, setRaces] = useState([]);
    const [search, setSearch] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    // Race drawer state

    const [raceDrawerOpen, setRaceDrawerOpen] =
        useState(false);

    const [editingRace, setEditingRace] =
        useState(null);

    const [raceInitialName, setRaceInitialName] =
        useState('');

    const [isRaceSaving, setIsRaceSaving] =
        useState(false);

    const showLoader = useMinimumLoading(isLoading);

    // ========================================================
    // LOAD CATALOG
    // ========================================================

    useEffect(() => {
        let cancelled = false;

        const loadRaces = async () => {
            setIsLoading(true);
            setError(null);

            try {
                const data = await racesApi.getRaces({
                    search: search.trim(),
                });

                if (cancelled) return;

                setRaces(
                    Array.isArray(data)
                        ? data
                        : data.results ?? [],
                );
            } catch (error) {
                if (!cancelled) {
                    setError(error);
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };

        const timeout = setTimeout(
            loadRaces,
            search.trim() ? 350 : 0,
        );

        return () => {
            cancelled = true;
            clearTimeout(timeout);
        };
    }, [search, reloadKey]);

    // ========================================================
    // RACE DRAWER ACTIONS
    // ========================================================

    const handleOpenRaceCreate = () => {
        if (isRaceSaving) return;

        setEditingRace(null);
        setRaceInitialName(search.trim());
        setRaceDrawerOpen(true);
    };

    const handleOpenRaceEdit = (race) => {
        if (
            isRaceSaving ||
            race.can_edit !== true
        ) {
            return;
        }

        setEditingRace(race);
        setRaceInitialName('');
        setRaceDrawerOpen(true);
    };

    const handleCloseRaceDrawer = () => {
        if (isRaceSaving) return;

        setRaceDrawerOpen(false);
    };

    // ========================================================
    // SAVE RACE
    // ========================================================

    const handleSaveRace = async (payload) => {
        if (isRaceSaving) return;

        const isEditing = editingRace !== null;

        setIsRaceSaving(true);

        try {
            if (isEditing) {
                await racesApi.updateRace(
                    editingRace.id,
                    payload,
                );
            } else {
                await racesApi.createRace(payload);
            }

            setRaceDrawerOpen(false);

            if (!isEditing) {
                setSearch('');
            }

            setReloadKey((value) => value + 1);

            message.success(
                t(
                    isEditing
                        ? 'catalog.updated'
                        : 'races.raceCreated',
                ),
            );
        } catch (error) {
            const data = error.response?.data;

            const generalError =
                data?.non_field_errors
                ?? data?.detail;

            message.error(
                Array.isArray(generalError)
                    ? generalError.join(' ')
                    : typeof generalError === 'string'
                        ? generalError
                        : t('races.saveError'),
            );

            throw error;
        } finally {
            setIsRaceSaving(false);
        }
    };


    // ========================================================
    // DELETE RACE
    // ========================================================

    const handleDeleteRace = (race) => {
        if (
            isRaceSaving ||
            race.can_delete !== true
        ) {
            return;
        }

        modal.confirm({
            title: t('catalog.deleteConfirm'),
            content: race.name,
            icon: <FiTrash2 size={22} />,

            okText: t('catalog.delete'),
            cancelText: t('actions.cancel'),

            okButtonProps: {
                danger: true,
            },

            centered: true,
            maskClosable: false,

            onOk: async () => {
                try {
                    await racesApi.deleteRace(race.id);

                    setReloadKey((value) => value + 1);

                    message.success(
                        t('catalog.deleted'),
                    );
                } catch (error) {
                    const data = error.response?.data;

                    const generalError =
                        data?.non_field_errors
                        ?? data?.detail;

                    message.error(
                        Array.isArray(generalError)
                            ? generalError.join(' ')
                            : typeof generalError === 'string'
                                ? generalError
                                : t('races.deleteError'),
                    );

                    throw error;
                }
            },
        });
    };


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <section className="atlas-catalog-page">

            {/* Header */}

            <header className="atlas-catalog-page__header">
                <div className="atlas-catalog-page__heading">
                    <h1>{t('catalog.title')}</h1>
                </div>

                <Button
                    type="primary"
                    size="large"
                    icon={<FiPlus size={24} />}
                    className="atlas-catalog-page__add"
                    aria-label={t('catalog.create')}
                    onClick={handleOpenRaceCreate}
                    disabled={isRaceSaving}
                />
            </header>

            {/* Search */}

            <Input
                size="large"
                prefix={<FiSearch size={18} />}
                placeholder={t('races.search')}
                aria-label={t('races.search')}
                value={search}
                onChange={(event) =>
                    setSearch(event.target.value)
                }
                allowClear
                className="atlas-catalog-page__search"
            />

            {/* Content */}

            {showLoader ? (
                <div className="atlas-catalog-page__state">
                    <AtlasLoader
                        size="medium"
                        showBrand
                        showText
                    />
                </div>
            ) : error ? (
                <div className="atlas-catalog-page__state">
                    <Alert
                        type="error"
                        showIcon
                        title={t(
                            error.response
                                ? 'errors.generic'
                                : 'errors.network',
                        )}
                    />

                    <Button
                        icon={<FiRefreshCw size={18} />}
                        aria-label={t('actions.retry')}
                        onClick={() =>
                            setReloadKey((value) => value + 1)
                        }
                    />
                </div>
            ) : !races.length ? (
                <div className="atlas-catalog-page__state">
                    <Empty
                        image={<FiCalendar size={56} />}
                        description={t('catalog.empty')}
                    />
                </div>
            ) : (
                <>
                    {/* Summary */}

                    <div className="atlas-catalog-page__summary">
                        {t('catalog.total')}: {races.length}
                    </div>

                    {/* Race cards */}

                    <div className="atlas-catalog-page__grid">
                        {races.map((race) => (
                            <article
                                key={race.id}
                                className="atlas-catalog-page__card"
                            >
                                <div className="atlas-catalog-page__card-icon">
                                    <FiCalendar size={24} />
                                </div>

                                <div className="atlas-catalog-page__card-content">
                                    <h3>{race.name}</h3>

                                    <div className="atlas-catalog-page__card-location">
                                        <FiMapPin size={14} />

                                        <span>
                                            {[
                                                race.city,
                                                race.country,
                                            ]
                                                .filter(Boolean)
                                                .join(', ')}
                                        </span>
                                    </div>
                                </div>

                                {/* Race actions */}


                                {/* Race actions */}

                                {(race.can_edit === true ||
                                    race.can_delete === true) && (
                                        <div className="atlas-catalog-page__card-actions">
                                            {race.can_edit === true && (
                                                <Button
                                                    type="text"
                                                    icon={<FiEdit2 size={18} />}
                                                    aria-label={`${t('catalog.edit')}: ${race.name}`}
                                                    className="atlas-catalog-page__card-action"
                                                    onClick={() =>
                                                        handleOpenRaceEdit(race)
                                                    }
                                                    disabled={isRaceSaving}
                                                />
                                            )}

                                            {race.can_delete === true && (
                                                <Button
                                                    type="text"
                                                    icon={<FiTrash2 size={18} />}
                                                    aria-label={`${t('catalog.delete')}: ${race.name}`}
                                                    className="atlas-catalog-page__card-action atlas-catalog-page__card-action--delete"
                                                    onClick={() =>
                                                        handleDeleteRace(race)
                                                    }
                                                    disabled={isRaceSaving}
                                                />
                                            )}
                                        </div>
                                    )}

                            </article>
                        ))}
                    </div>
                </>
            )}

            {/* Universal race drawer */}

            <RaceDrawer
                open={raceDrawerOpen}
                race={editingRace}
                initialName={raceInitialName}
                isSaving={isRaceSaving}
                onClose={handleCloseRaceDrawer}
                onSubmit={handleSaveRace}
            />
        </section>
    );
}
