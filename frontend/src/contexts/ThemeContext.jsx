
import {
    createContext,
    useState,
    useEffect,
    useMemo,
    useCallback,
} from 'react';

import { ConfigProvider, App as AntdApp } from 'antd';
import { useTranslation } from 'react-i18next';

import { getAntdTheme } from '../theme/antdTheme';
import { lightColors, darkColors } from '../theme/tokens';

import {
    getAntdLocale,
    setDayjsLocale,
} from '../config/antdLocale';

const STORAGE_KEY = 'atlas-theme';
const SYSTEM_QUERY = '(prefers-color-scheme: dark)';
const VALID_MODES = ['system', 'light', 'dark'];

export const ThemeContext = createContext(null);

const getInitialMode = () => {
    const savedMode = localStorage.getItem(STORAGE_KEY);

    return VALID_MODES.includes(savedMode)
        ? savedMode
        : 'system';
};

const getSystemTheme = () =>
    window.matchMedia(SYSTEM_QUERY).matches
        ? 'dark'
        : 'light';

export const ThemeProvider = ({ children }) => {
    const { i18n } = useTranslation();

    const [mode, setMode] = useState(getInitialMode);

    const [systemTheme, setSystemTheme] =
        useState(getSystemTheme);

    const resolvedTheme =
        mode === 'system' ? systemTheme : mode;

    const isDark = resolvedTheme === 'dark';

    const colors = isDark ? darkColors : lightColors;

    const language =
        i18n.resolvedLanguage || i18n.language || 'ru';

    // System theme
    useEffect(() => {
        const mediaQuery = window.matchMedia(SYSTEM_QUERY);

        const handleChange = (event) => {
            setSystemTheme(event.matches ? 'dark' : 'light');
        };

        mediaQuery.addEventListener('change', handleChange);

        return () => {
            mediaQuery.removeEventListener(
                'change',
                handleChange
            );
        };
    }, []);

    // Save selected theme
    useEffect(() => {
        localStorage.setItem(STORAGE_KEY, mode);
    }, [mode]);

    // Apply CSS variables
    useEffect(() => {
        const root = document.documentElement;

        root.dataset.theme = resolvedTheme;
        root.style.colorScheme = resolvedTheme;

        Object.entries(colors).forEach(([key, value]) => {
            const cssKey = key.replace(
                /[A-Z]/g,
                (letter) => `-${letter.toLowerCase()}`
            );

            root.style.setProperty(
                `--atlas-${cssKey}`,
                value
            );
        });
    }, [resolvedTheme, colors]);

    // Synchronize application language
    useEffect(() => {
        document.documentElement.lang = language;

        setDayjsLocale(language);
    }, [language]);

    const setThemeMode = useCallback((nextMode) => {
        if (VALID_MODES.includes(nextMode)) {
            setMode(nextMode);
        }
    }, []);

    const toggleTheme = useCallback(() => {
        setMode(
            resolvedTheme === 'dark' ? 'light' : 'dark'
        );
    }, [resolvedTheme]);

    const antdTheme = useMemo(
        () => getAntdTheme(resolvedTheme),
        [resolvedTheme]
    );

    const antdLocale = useMemo(
        () => getAntdLocale(language),
        [language]
    );

    const contextValue = useMemo(
        () => ({
            mode,
            resolvedTheme,
            isDark,
            colors,
            setThemeMode,
            toggleTheme,
        }),
        [
            mode,
            resolvedTheme,
            isDark,
            colors,
            setThemeMode,
            toggleTheme,
        ]
    );

    return (
        <ThemeContext.Provider value={contextValue}>
            <ConfigProvider
                theme={antdTheme}
                locale={antdLocale}
            >
                <AntdApp>
                    {children}
                </AntdApp>
            </ConfigProvider>
        </ThemeContext.Provider>
    );
};
