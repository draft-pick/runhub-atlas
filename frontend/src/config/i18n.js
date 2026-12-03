
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

import ru from '../locales/ru/common.json';
import en from '../locales/en/common.json';

export const SUPPORTED_LANGUAGES = ['ru', 'en'];

export const DEFAULT_LANGUAGE = 'ru';

export const LANGUAGE_STORAGE_KEY = 'atlas-language';

i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: {
            ru: {
                common: ru,
            },
            en: {
                common: en,
            },
        },

        supportedLngs: SUPPORTED_LANGUAGES,

        fallbackLng: DEFAULT_LANGUAGE,

        load: 'languageOnly',

        ns: ['common'],

        defaultNS: 'common',

        detection: {
            order: [
                'localStorage',
                'navigator',
            ],

            lookupLocalStorage: LANGUAGE_STORAGE_KEY,

            caches: ['localStorage'],
        },

        interpolation: {
            escapeValue: false,
        },

        react: {
            useSuspense: false,
        },

        debug: false,
    });

export default i18n;
