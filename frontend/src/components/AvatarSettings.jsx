import { useRef, useState } from 'react';
import { App, Button, Flex } from 'antd';
import { FiCamera, FiTrash2 } from 'react-icons/fi';
import { useTranslation } from 'react-i18next';

import AthleteAvatar from '@/components/AthleteAvatar';
import { athletesApi } from '@/api/athletes';


export default function AvatarSettings({
    user,
    onChange,
}) {
    const { t } = useTranslation();
    const { message, modal } = App.useApp();

    const inputRef = useRef(null);

    const [operation, setOperation] = useState(null);

    const avatarUrl = user?.athlete_profile?.avatar_url;

    const athlete = {
        username: user?.username,
        avatar_url: avatarUrl || null,
    };

    const busy = operation !== null;


    const handleUpload = async (event) => {
        const file = event.target.files?.[0];

        event.target.value = '';

        if (!file || busy) return;

        if (file.size > 10 * 1024 * 1024) {
            message.error(
                t('athletes.avatar.tooLarge'),
            );

            return;
        }

        setOperation('upload');

        try {
            const profile = await athletesApi.uploadAvatar(file);

            await onChange(profile);

            message.success(
                t('athletes.avatar.uploadSuccess'),
            );
        } catch {
            message.error(
                t('athletes.avatar.uploadError'),
            );
        } finally {
            setOperation(null);
        }
    };


    const handleDelete = () => {
        if (busy || !avatarUrl) return;

        modal.confirm({
            title: t('athletes.avatar.deleteTitle'),
            content: t('athletes.avatar.deleteConfirm'),
            okText: t('athletes.avatar.delete'),
            cancelText: t('athletes.avatar.cancel'),

            okButtonProps: {
                danger: true,
            },

            onOk: async () => {
                setOperation('delete');

                try {
                    const profile = await athletesApi.deleteAvatar();

                    await onChange(profile);

                    message.success(
                        t('athletes.avatar.deleteSuccess'),
                    );
                } catch (error) {
                    message.error(
                        t('athletes.avatar.deleteError'),
                    );

                    throw error;
                } finally {
                    setOperation(null);
                }
            },
        });
    };


    return (
        <Flex
            vertical
            align="center"
            gap={8}
        >
            <AthleteAvatar
                athlete={athlete}
                size={80}
            />

            <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleUpload}
                disabled={busy}
                hidden
            />

            <Flex gap={4}>
                <Button
                    type="text"
                    icon={<FiCamera size={18} />}
                    loading={operation === 'upload'}
                    disabled={busy}
                    onClick={() => inputRef.current?.click()}
                    aria-label={t('athletes.avatar.upload')}
                />

                {avatarUrl && (
                    <Button
                        type="text"
                        danger
                        icon={<FiTrash2 size={18} />}
                        loading={operation === 'delete'}
                        disabled={busy}
                        onClick={handleDelete}
                        aria-label={t('athletes.avatar.delete')}
                    />
                )}
            </Flex>
        </Flex>
    );
}