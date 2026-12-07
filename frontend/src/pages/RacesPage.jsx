import { useMemo, useState } from 'react';

import {
    Alert,
    App,
    Button,
    Empty,
    Input,
    Segmented,
} from 'antd';

import {
    FiPlus,
    FiSearch,
    FiFlag,
    FiCheckCircle,
    FiCalendar,
    FiHeart,
    FiRefreshCw,
} from 'react-icons/fi';

import { motion, useReducedMotion } from 'motion/react';

import { useTranslation } from 'react-i18next';

import AtlasLoader from '@/components/AtlasLoader';
import RaceParticipationCard from '@/components/RaceParticipationCard';
import RaceParticipationDrawer from '@/components/RaceParticipationDrawer';
import RaceDrawer from '@/components/RaceDrawer';

import { racesApi } from '@/api/races';

import { useRaceParticipations } from '@/hooks/useRaceParticipations';
import useMinimumLoading from '@/hooks/useMinimumLoading';

import '@/styles/races.css';
import '@/styles/race-participation-card.css';


// ============================================================
// CATEGORIES
// ============================================================

const CATEGORIES = {
    all: null,
    upcoming: ['planned'],
    past: ['finished', 'dns', 'dnf'],
    wishlist: ['wishlist'],
};


// ============================================================
// STAT CARD
// ============================================================

function StatCard({ icon: Icon, label, value, color }) {
    return (
        <div
            className="atlas-races-page__stat"
            style={{ '--stat-color': color }}
        >
            <div className="atlas-races-page__stat-icon">
                <Icon size={22} />
            </div>

            <div className="atlas-races-page__stat-info">
                <span className="atlas-races-page__stat-value">
                    {value}
                </span>

                <span className="atlas-races-page__stat-label">
                    {label}
                </span>
            </div>
        </div>
    );
}


// ============================================================
// RACES PAGE
// ============================================================

export default function RacesPage() {
    const { t } = useTranslation();

    const { message, modal } = App.useApp();

    const reduceMotion = useReducedMotion();

    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('all');

    // Participation drawer

    const [drawerOpen, setDrawerOpen] = useState(false);

    const [editingParticipation, setEditingParticipation] =
        useState(null);

    // Race creation drawer

    const [raceCreateOpen, setRaceCreateOpen] =
        useState(false);

    const [raceInitialName, setRaceInitialName] =
        useState('');

    const [isRaceSaving, setIsRaceSaving] =
        useState(false);

    const [createdRace, setCreatedRace] =
        useState(null);

    const {
        participations,
        isLoading,
        isSaving,
        error,
        loadParticipations,
        createParticipation,
        updateParticipation,
        updateParticipationGallery,
        deleteParticipation,
    } = useRaceParticipations();

    const showLoader = useMinimumLoading(isLoading);


    // ========================================================
    // PARTICIPATION ACTIONS
    // ========================================================

    const handleAdd = () => {
        setCreatedRace(null);
        setEditingParticipation(null);
        setDrawerOpen(true);
    };

    const handleEdit = (participation) => {
        setCreatedRace(null);
        setEditingParticipation(participation);
        setDrawerOpen(true);
    };

    const handleClose = () => {
        if (isSaving || raceCreateOpen) return;

        setDrawerOpen(false);
    };

    const handleSubmit = async (payload) => {
        const isEditing = Boolean(editingParticipation);

        try {
            if (isEditing) {
                await updateParticipation(
                    editingParticipation.id,
                    payload,
                );
            } else {
                await createParticipation(payload);
            }

            message.success(
                t(
                    isEditing
                        ? 'races.participationUpdated'
                        : 'races.participationCreated',
                ),
            );

            setDrawerOpen(false);
            setCategory('all');
            setSearch('');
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
        }
    };

    const handleDelete = (participation) => {
        modal.confirm({
            title: t('races.deleteConfirm'),
            content: participation.race_details?.name,
            okText: t('actions.delete'),
            cancelText: t('actions.cancel'),

            okButtonProps: {
                danger: true,
            },

            centered: true,

            onOk: async () => {
                try {
                    await deleteParticipation(
                        participation.id,
                    );

                    message.success(
                        t('races.participationDeleted'),
                    );
                } catch (error) {
                    message.error(
                        t('races.deleteError'),
                    );

                    throw error;
                }
            },
        });
    };


    // ========================================================
    // RACE CREATION ACTIONS
    // ========================================================

    const handleOpenRaceCreate = (name = '') => {
        setRaceInitialName(name);
        setRaceCreateOpen(true);
    };

    const handleCloseRaceCreate = () => {
        if (isRaceSaving) return;

        setRaceCreateOpen(false);
    };

    const handleCreateRace = async (payload) => {
        if (isRaceSaving) return;

        setIsRaceSaving(true);

        try {
            const race = await racesApi.createRace(payload);

            setCreatedRace(race);
            setRaceCreateOpen(false);

            message.success(
                t('races.raceCreated'),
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
    // STATISTICS
    // ========================================================

    const statistics = useMemo(() => {
        return participations.reduce(
            (result, participation) => {
                if (participation.status === 'finished') {
                    result.finished += 1;
                }

                if (participation.status === 'planned') {
                    result.planned += 1;
                }

                if (participation.status === 'wishlist') {
                    result.wishlist += 1;
                }

                return result;
            },
            {
                finished: 0,
                planned: 0,
                wishlist: 0,
            },
        );
    }, [participations]);


    // ========================================================
    // FILTERING
    // ========================================================

    const filteredParticipations = useMemo(() => {
        const query = search.trim().toLowerCase();

        const statuses = CATEGORIES[category];

        return participations.filter((participation) => {
            if (
                statuses &&
                !statuses.includes(participation.status)
            ) {
                return false;
            }

            if (!query) {
                return true;
            }

            const race = participation.race_details;

            const searchableText = [
                race?.name,
                race?.city,
                race?.country,
                participation.date,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            return searchableText.includes(query);
        });
    }, [participations, search, category]);


    // ========================================================
    // GROUPING
    // ========================================================

    const groupedParticipations = useMemo(() => {
        const groups = new Map();

        const sorted = [...filteredParticipations].sort(
            (a, b) =>
                (b.date || '').localeCompare(a.date || ''),
        );

        for (const participation of sorted) {
            const year = participation.date
                ? participation.date.slice(0, 4)
                : participation.edition_details?.year
                    ? String(participation.edition_details.year)
                    : 'undated';

            if (!groups.has(year)) {
                groups.set(year, []);
            }

            groups.get(year).push(participation);
        }

        return Array.from(groups.entries()).sort(
            ([yearA], [yearB]) => {
                if (yearA === yearB) return 0;
                if (yearA === 'undated') return 1;
                if (yearB === 'undated') return -1;

                return Number(yearB) - Number(yearA);
            },
        );
    }, [filteredParticipations]);

    const categoryOptions = [
        {
            label: t('races.all'),
            value: 'all',
        },
        {
            label: t('races.upcoming'),
            value: 'upcoming',
        },
        {
            label: t('races.past'),
            value: 'past',
        },
        {
            label: t('races.wishlist'),
            value: 'wishlist',
        },
    ];


    // ========================================================
    // RENDER
    // ========================================================

    return (
        <section className="atlas-races-page">

            {/* Header */}

            <header className="atlas-races-page__header">
                <div className="atlas-races-page__heading">
                    <h1>{t('races.title')}</h1>

                    <p>{t('races.subtitle')}</p>
                </div>

                <Button
                    type="primary"
                    size="large"
                    icon={<FiPlus size={24} />}
                    className="atlas-races-page__add"
                    aria-label={t('races.add')}
                    onClick={handleAdd}
                    disabled={
                        isLoading ||
                        isSaving ||
                        isRaceSaving
                    }
                />
            </header>


            {/* Loading */}

            {showLoader ? (
                <div className="atlas-races-page__state">
                    <AtlasLoader
                        size="medium"
                        showBrand
                        showText
                    />
                </div>
            ) : error ? (
                <div className="atlas-races-page__state">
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
                        onClick={loadParticipations}
                        aria-label={t('actions.retry')}
                    />
                </div>
            ) : (
                <>
                    {/* Statistics */}

                    <div className="atlas-races-page__statistics">
                        <StatCard
                            icon={FiCheckCircle}
                            label={t('races.finished')}
                            value={statistics.finished}
                            color="#22C55E"
                        />

                        <StatCard
                            icon={FiCalendar}
                            label={t('races.planned')}
                            value={statistics.planned}
                            color="#3B82F6"
                        />

                        <StatCard
                            icon={FiHeart}
                            label={t('races.wishlist')}
                            value={statistics.wishlist}
                            color="#F59E0B"
                        />
                    </div>


                    {/* Search and categories */}

                    <div className="atlas-races-page__toolbar">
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
                        />

                        <Segmented
                            options={categoryOptions}
                            value={category}
                            onChange={setCategory}
                            block
                        />
                    </div>


                    {/* Empty state */}

                    {!filteredParticipations.length ? (
                        <div className="atlas-races-page__state">
                            <Empty
                                image={
                                    <FiFlag size={56} />
                                }
                                description={
                                    <div className="atlas-races-page__empty">
                                        <h3>
                                            {t(
                                                participations.length
                                                    ? 'races.noResults'
                                                    : 'races.emptyTitle',
                                            )}
                                        </h3>

                                        {!participations.length && (
                                            <p>
                                                {t(
                                                    'races.emptyDescription',
                                                )}
                                            </p>
                                        )}
                                    </div>
                                }
                            />
                        </div>
                    ) : (
                        <div className="atlas-races-page__groups">
                            {groupedParticipations.map(
                                ([year, items]) => (
                                    <section
                                        key={year}
                                        className="atlas-races-page__group"
                                    >
                                        <div className="atlas-races-page__group-header">
                                            <h2>
                                                {year === 'undated'
                                                    ? t('races.noDate')
                                                    : year}
                                            </h2>

                                            <span>
                                                {items.length}
                                            </span>
                                        </div>

                                        <div className="atlas-races-page__grid">
                                            {items.map(
                                                (participation) => (
                                                    <motion.div
                                                        key={participation.id}
                                                        initial={{
                                                            opacity: 0,
                                                            y: reduceMotion
                                                                ? 0
                                                                : 10,
                                                        }}
                                                        animate={{
                                                            opacity: 1,
                                                            y: 0,
                                                        }}
                                                        transition={{
                                                            duration: reduceMotion
                                                                ? 0
                                                                : 0.25,
                                                        }}
                                                    >
                                                        <RaceParticipationCard
                                                            participation={participation}
                                                            editable
                                                            onChange={
                                                                updateParticipationGallery
                                                            }
                                                            onEdit={handleEdit}
                                                            onDelete={handleDelete}
                                                        />
                                                    </motion.div>
                                                ),
                                            )}
                                        </div>
                                    </section>
                                ),
                            )}
                        </div>
                    )}
                </>
            )}


            {/* Participation drawer */}

            <RaceParticipationDrawer
                open={drawerOpen}
                participation={editingParticipation}
                isSaving={isSaving}
                onClose={handleClose}
                onSubmit={handleSubmit}
                onCreateRace={handleOpenRaceCreate}
                createdRace={createdRace}
            />


            {/* Race creation drawer */}

            <RaceDrawer
                open={raceCreateOpen}
                initialName={raceInitialName}
                isSaving={isRaceSaving}
                onClose={handleCloseRaceCreate}
                onSubmit={handleCreateRace}
            />
        </section>
    );
}