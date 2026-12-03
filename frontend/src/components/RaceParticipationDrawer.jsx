
import { Drawer, Grid } from 'antd';
import { FiX } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import RaceParticipationForm from '@/components/RaceParticipationForm';

import '@/styles/race-participation-form.css';

const { useBreakpoint } = Grid;

export default function RaceParticipationDrawer({
    open,
    participation = null,
    isSaving = false,
    onClose,
    onSubmit,
    onCreateRace,
    createdRace = null,
}) {
    const { t } = useTranslation();
    const screens = useBreakpoint();

    const isMobile = !screens.md;
    const isEditing = Boolean(participation);

    const handleClose = () => {
        if (!isSaving) {
            onClose?.();
        }
    };

    return (
        <Drawer
            open={open}
            title={t(
                isEditing
                    ? 'races.edit'
                    : 'races.add',
            )}
            placement={isMobile ? 'bottom' : 'right'}
            size={isMobile ? '92dvh' : 440}
            onClose={handleClose}
            closable={!isSaving}
            closeIcon={<FiX size={20} />}
            keyboard={!isSaving}
            maskClosable={!isSaving}
            destroyOnHidden
            styles={{
                wrapper: {
                    borderRadius: isMobile
                        ? '20px 20px 0 0'
                        : '20px 0 0 20px',
                    overflow: 'hidden',
                },
                header: {
                    padding: '16px 20px',
                    borderBottom:
                        '1px solid var(--atlas-border)',
                },
                title: {
                    fontSize: 16,
                    fontWeight: 700,
                },
                body: {
                    padding: isMobile
                        ? '16px 16px calc(16px + env(safe-area-inset-bottom, 0px))'
                        : 20,
                    overscrollBehavior: 'contain',
                },
            }}
        >
            <RaceParticipationForm
                participation={participation}
                isSaving={isSaving}
                onSubmit={onSubmit}
                onCancel={handleClose}
                onCreateRace={onCreateRace}
                createdRace={createdRace}
            />
        </Drawer>
    );
}
