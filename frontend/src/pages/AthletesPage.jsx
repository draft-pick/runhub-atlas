import { useTranslation } from 'react-i18next';
import { Alert, Empty, Spin } from 'antd';
import { FiUsers, FiRefreshCw } from 'react-icons/fi';

import AthleteCard from '@/components/AthleteCard';
import useAthletes from '@/hooks/useAthletes';
import { useNavigate } from 'react-router-dom';

import '@/styles/athletes.css';

export default function AthletesPage() {
    const { t } = useTranslation();

    const navigate = useNavigate();

    const {
        athletes,
        loading,
        error,
        refresh,
    } = useAthletes();

    return (
        <section className="atlas-athletes-page">
            <header className="atlas-athletes-page__header">
                <div className="atlas-athletes-page__heading">
                    <FiUsers size={24} aria-hidden="true" />

                    <h1>{t('athletes.title')}</h1>
                </div>

                <button
                    type="button"
                    className="atlas-athletes-page__refresh"
                    onClick={refresh}
                    disabled={loading}
                    aria-label={t('athletes.refresh')}
                >
                    <FiRefreshCw size={20} />
                </button>
            </header>

            <div className="atlas-athletes-page__content">
                {loading ? (
                    <div className="atlas-athletes-page__loading">
                        <Spin size="large" />
                    </div>
                ) : error ? (
                    <Alert
                        type="error"
                        title={t('athletes.loadError')}
                        showIcon
                    />
                ) : athletes.length === 0 ? (
                    <Empty
                        description={t('athletes.empty')}
                    />
                ) : (
                    <div className="atlas-athletes-page__grid">
                        {athletes.map((athlete) => (
                            <AthleteCard
                                key={athlete.username}
                                athlete={athlete}
                                onClick={() => navigate(
                                    `/athletes/${encodeURIComponent(athlete.username)}`
                                )}
                            />
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}