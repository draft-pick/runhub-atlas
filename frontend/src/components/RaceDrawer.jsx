
import { Drawer, Grid } from 'antd';
import { FiX } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import RaceForm from '@/components/RaceForm';

import '@/styles/race-create-form.css';

const { useBreakpoint } = Grid;

export default function RaceDrawer({
    open,
    race = null,
    initialName = '',
    isSaving = false,
    onClose,
    onSubmit,
}) {
    const { t } = useTranslation();
    const screens = useBreakpoint();

    const isMobile = !screens.md;
    const isEditing = race !== null;

    const handleClose = () => {
        if (!isSaving) {
            onClose?.();
        }
    };

    return (
        <Drawer
            open={open}
            title={
                isEditing
                    ? t('catalog.edit')
                    : t('races.createRace')
            }
            placement={isMobile ? 'bottom' : 'right'}
            size={isMobile ? '92dvh' : 440}
            onClose={handleClose}
            closable={!isSaving}
            closeIcon={<FiX size={20} />}
            keyboard={!isSaving}
            maskClosable={!isSaving}
            destroyOnHidden
            push={false}
            zIndex={1100}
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
            <RaceForm
                race={race}
                initialName={initialName}
                isSaving={isSaving}
                onSubmit={onSubmit}
                onCancel={handleClose}
            />
        </Drawer>
    );
}
