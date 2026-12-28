import CommonRaces from '@/components/CommonRaces';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Flex, Spin } from 'antd';
import { FiArrowLeft } from 'react-icons/fi';

import AthleteAvatar from '@/components/AthleteAvatar';
import useAthlete from '@/hooks/useAthlete';

import '@/styles/athletes.css';


export default function AthleteProfilePage() {
    const { t } = useTranslation();
    const { username } = useParams();
    const navigate = useNavigate();

    const {
        athlete,
        loading,
        error,
        notFound,
    } = useAthlete(username);

    const fullName = [
        athlete?.first_name,
        athlete?.last_name,
    ].filter(Boolean).join(' ');

    return (
        <section className="atlas-athlete-profile">

            <header className="atlas-athlete-profile__header">
                <Button
                    type="text"
                    size="large"
                    icon={<FiArrowLeft size={22} />}
                    onClick={() => navigate('/athletes')}
                    aria-label={t('athletes.profile.back')}
                />

                <h1>{t('athletes.profile.title')}</h1>
            </header>

            {loading ? (
                <div className="atlas-athletes-page__loading">
                    <Spin size="large" />
                </div>
            ) : error ? (
                <Alert
                    type={notFound ? 'warning' : 'error'}
                    title={t(
                        notFound
                            ? 'athletes.profile.notFound'
                            : 'athletes.profile.loadError'
                    )}
                    showIcon
                />
            ) : athlete && (
                <div className="atlas-athlete-profile__content">

                    <div className="atlas-athlete-profile__hero">
                        <Flex align="center" gap={20}>
                            <AthleteAvatar
                                athlete={athlete}
                                size={96}
                            />

                            <div className="atlas-athlete-profile__identity">
                                <h2>{fullName || athlete.username}</h2>

                                <span className="atlas-athlete-profile__username">
                                    @{athlete.username}
                                </span>
                            </div>
                        </Flex>

                        <CommonRaces races={athlete.common_races} />

                        {athlete.bio && (
                            <p className="atlas-athlete-profile__bio">
                                {athlete.bio}
                            </p>
                        )}
                    </div>

                </div>
            )}

        </section>
    );
}