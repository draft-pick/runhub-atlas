import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
    plugins: [
        react(),

        VitePWA({
            registerType: 'prompt',

            injectRegister: null,

            includeAssets: [
                'favicon.ico',
                'apple-touch-icon.png',
            ],

            manifest: {
                id: '/',

                name: 'RUNHUB Atlas',
                short_name: 'Atlas',

                description: 'Your running journey on the map',

                lang: 'ru',

                start_url: '/',
                scope: '/',

                display: 'standalone',
                orientation: 'any',

                theme_color: '#101418',
                background_color: '#101418',

                categories: [
                    'sports',
                    'health',
                    'lifestyle',
                ],

                icons: [
                    {
                        src: '/pwa-192x192.png',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'any',
                    },
                    {
                        src: '/pwa-512x512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'any',
                    },
                    {
                        src: '/pwa-maskable-512x512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable',
                    },
                ],
            },

            workbox: {
                maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
                cleanupOutdatedCaches: true,

                clientsClaim: true,
                skipWaiting: false,

                globPatterns: [
                    '**/*.{js,css,html,ico,png,svg,webp,woff,woff2,wasm}',
                ],

                navigateFallback: '/index.html',

                navigateFallbackDenylist: [
                    /^\/api(?:\/|$)/,
                    /^\/admin(?:\/|$)/,
                    /^\/static(?:\/|$)/,
                    /^\/media(?:\/|$)/,
                    /^\/private-media(?:\/|$)/,
                ],

                globIgnores: ['recap-vision/**', 'recap-models/**'],
                runtimeCaching: [{
                    urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/recap-(?:vision|models)\//.test(url.pathname),
                    handler: 'CacheFirst',
                    options: {
                        cacheName: 'atlas-route-dna-models-v1',
                        cacheableResponse: { statuses: [200] },
                        expiration: { maxEntries: 8, maxAgeSeconds: 365 * 24 * 60 * 60 },
                    },
                }],
            },

            devOptions: {
                enabled: false,
            },
        }),
    ],

    resolve: {
        alias: {
            '@': fileURLToPath(
                new URL('./src', import.meta.url)
            ),
        },
    },

    server: {
        port: 5173,

        proxy: {
            '/api': {
                target: 'http://127.0.0.1:8000',
                changeOrigin: true,
            },
        },
    },
});