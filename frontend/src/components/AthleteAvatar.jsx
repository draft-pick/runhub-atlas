import { Avatar } from 'antd';
import { FiUser } from 'react-icons/fi';

export default function AthleteAvatar({
    athlete,
    size = 48,
    className,
}) {
    const avatarUrl = athlete?.avatar_url || undefined;

    return (
        <Avatar
            className={className}
            size={size}
            src={avatarUrl}
            icon={<FiUser aria-hidden="true" />}
            alt={athlete?.username || ''}
            style={{
                backgroundColor: 'var(--atlas-surface-hover)',
                color: 'var(--atlas-text-secondary)',
                border: '1px solid var(--atlas-border)',
                flexShrink: 0,
            }}
        />
    );
}