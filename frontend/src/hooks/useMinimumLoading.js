
import { useEffect, useRef, useState } from 'react';

export default function useMinimumLoading(
    isLoading,
    minimumDuration = 600,
) {
    const [visible, setVisible] = useState(isLoading);

    const startedAt = useRef(
        isLoading ? performance.now() : null
    );

    useEffect(() => {
        let timeoutId;

        if (isLoading) {
            if (startedAt.current === null) {
                startedAt.current = performance.now();
            }

            setVisible(true);
        } else if (startedAt.current !== null) {
            const elapsed =
                performance.now() - startedAt.current;

            const remaining = Math.max(
                0,
                minimumDuration - elapsed
            );

            timeoutId = setTimeout(() => {
                setVisible(false);
                startedAt.current = null;
            }, remaining);
        }

        return () => {
            clearTimeout(timeoutId);
        };
    }, [isLoading, minimumDuration]);

    return isLoading || visible;
}
