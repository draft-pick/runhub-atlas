import '@/styles/loader.css';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslation } from 'react-i18next';

const SIZES = {
    small: 40,
    medium: 72,
    large: 120,
};

const ROUTE =
    'M18 72 L36 48 L56 61 L78 18 L102 34 L85 72 L18 72';

export default function AtlasLoader({
    size = 'medium',
    showBrand = false,
    showText = false,
    fullscreen = false,
}) {
    const { t } = useTranslation();
    const reduceMotion = useReducedMotion();

    const loaderSize = SIZES[size] || SIZES.medium;

    return (
        <div
            className={[
                'atlas-loader',
                fullscreen
                    ? 'atlas-loader--fullscreen'
                    : '',
            ]
                .filter(Boolean)
                .join(' ')}
            role="status"
            aria-label={t('status.loading')}
        >
            <motion.svg
                width={loaderSize}
                height={loaderSize * 0.75}
                viewBox="0 0 120 90"
                className="atlas-loader__route"
                aria-hidden="true"
            >
                <path
                    d={ROUTE}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.15}
                />

                <motion.path
                    d={ROUTE}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={{
                        pathLength: reduceMotion ? 1 : 0,
                        opacity: 1,
                    }}
                    animate={
                        reduceMotion
                            ? {
                                pathLength: 1,
                                opacity: 1,
                            }
                            : {
                                pathLength: [0, 1, 1],
                                opacity: [1, 1, 0],
                            }
                    }
                    transition={{
                        duration: reduceMotion ? 0 : 2.4,
                        times: [0, 0.8, 1],
                        repeat: reduceMotion ? 0 : Infinity,
                        ease: 'easeInOut',
                    }}
                />

                <motion.circle
                    r={4}
                    fill="currentColor"
                    style={{
                        offsetPath: `path('${ROUTE}')`,
                        offsetRotate: '0deg',
                    }}
                    initial={{
                        offsetDistance: '0%',
                    }}
                    animate={{
                        offsetDistance: reduceMotion
                            ? '0%'
                            : '100%',
                    }}
                    transition={{
                        duration: reduceMotion ? 0 : 2.4,
                        repeat: reduceMotion ? 0 : Infinity,
                        ease: 'linear',
                    }}
                />
            </motion.svg>

            {showBrand && (
                <span className="atlas-loader__brand">
                    ATLAS
                </span>
            )}

            {showText && (
                <span className="atlas-loader__text">
                    {t('status.loading')}
                </span>
            )}
        </div>
    );
}
