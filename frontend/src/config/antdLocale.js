
import ruRU from 'antd/locale/ru_RU';
import enUS from 'antd/locale/en_US';

import dayjs from 'dayjs';
import 'dayjs/locale/ru';
import 'dayjs/locale/en';

const locales = {
    ru: ruRU,
    en: enUS,
};

export const getAntdLocale = (language = 'ru') => {
    const normalizedLanguage = language
        .toLowerCase()
        .split('-')[0];

    return locales[normalizedLanguage] || ruRU;
};

export const setDayjsLocale = (language = 'ru') => {
    const normalizedLanguage = language
        .toLowerCase()
        .split('-')[0];

    const locale = locales[normalizedLanguage]
        ? normalizedLanguage
        : 'ru';

    dayjs.locale(locale);
};
