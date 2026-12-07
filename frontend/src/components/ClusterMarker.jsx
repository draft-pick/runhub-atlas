import '@/styles/photo-cluster.css';
import { Marker } from 'react-map-gl/maplibre';
import { motion, useReducedMotion } from 'motion/react';

export default function ClusterMarker({
    longitude,
    latitude,
    count,
    onClick,
}) {
    const reduceMotion = useReducedMotion();

    const size =
        count >= 100
            ? 76
            : count >= 10
                ? 64
                : 52;

    return (
        <Marker
            longitude={longitude}
            latitude={latitude}
            anchor="center"
        >
            <motion.button
                type="button"
                className="atlas-cluster-marker"
                style={{
                    '--cluster-size': `${size}px`,
                }}
                initial={{
                    opacity: 0,
                    scale: reduceMotion ? 1 : 0.8,
                }}
                animate={{
                    opacity: 1,
                    scale: 1,
                }}
                whileHover={
                    reduceMotion
                        ? undefined
                        : { scale: 1.1 }
                }
                whileTap={
                    reduceMotion
                        ? undefined
                        : { scale: 0.92 }
                }
                transition={
                    reduceMotion
                        ? { duration: 0 }
                        : {
                            type: 'spring',
                            stiffness: 350,
                            damping: 25,
                        }
                }
                onClick={(event) => {
                    event.stopPropagation();
                    onClick?.();
                }}
                aria-label={String(count)}
            >
                <span
                    className="atlas-cluster-marker__ring"
                    aria-hidden="true"
                />

                <span className="atlas-cluster-marker__body">
                    <span className="atlas-cluster-marker__count">
                        {count}
                    </span>
                </span>
            </motion.button>
        </Marker>
    );
}
