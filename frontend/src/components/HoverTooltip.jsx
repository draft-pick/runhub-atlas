import { useSyncExternalStore } from 'react';
import { Tooltip } from 'antd';

const HOVER_QUERY = '(hover: hover) and (pointer: fine)';

function subscribe(onChange) {
    const query = window.matchMedia(HOVER_QUERY);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
}

const getSnapshot = () => window.matchMedia(HOVER_QUERY).matches;
const getServerSnapshot = () => false;

export default function HoverTooltip({ children, ...props }) {
    const canHover = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

    // Do not attach tooltip hover/touch handlers on a touch-only device.
    return canHover ? <Tooltip {...props}>{children}</Tooltip> : children;
}
