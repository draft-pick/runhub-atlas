
import { theme } from 'antd';

import {
    lightColors,
    darkColors,
    typography,
    radius,
    motion,
} from './tokens';

export const getAntdTheme = (mode = 'light') => {
    const isDark = mode === 'dark';
    const colors = isDark ? darkColors : lightColors;

    return {
        algorithm: isDark
            ? theme.darkAlgorithm
            : theme.defaultAlgorithm,

        token: {
            // Primary
            colorPrimary: colors.primary,
            colorPrimaryHover: colors.primaryHover,
            colorPrimaryActive: colors.primaryActive,
            colorTextLightSolid: isDark ? '#101418' : '#FFFFFF',

            // Background
            colorBgBase: colors.background,
            colorBgLayout: colors.background,
            colorBgContainer: colors.surface,
            colorBgElevated: colors.surface,

            // Text
            colorText: colors.text,
            colorTextSecondary: colors.textSecondary,
            colorTextDisabled: colors.textDisabled,

            // Border
            colorBorder: colors.border,
            colorBorderSecondary: colors.border,

            // Status
            colorSuccess: colors.success,
            colorWarning: colors.warning,
            colorError: colors.error,
            colorInfo: colors.info,

            // Typography
            fontFamily: typography.fontFamily,
            fontSize: typography.fontSize,
            fontSizeSM: typography.fontSizeSmall,
            fontSizeLG: typography.fontSizeLarge,
            fontWeightStrong: typography.fontWeightBold,

            // Radius
            borderRadius: radius.medium,
            borderRadiusSM: radius.small,
            borderRadiusLG: radius.large,

            // Controls
            controlHeight: 40,
            controlHeightSM: 32,
            controlHeightLG: 48,

            // Motion
            motionDurationFast: motion.fast,
            motionDurationMid: motion.normal,
            motionDurationSlow: motion.slow,
        },

        components: {
            Button: {
                primaryShadow: 'none',
                defaultShadow: 'none',
                dangerShadow: 'none',
                primaryColor: isDark ? '#101418' : '#FFFFFF',
                fontWeight: typography.fontWeightSemiBold,
            },

            Card: {
                paddingLG: 20,
                headerFontSize: 16,
            },

            Input: {
                activeBorderColor: colors.primary,
                hoverBorderColor: colors.primaryHover,
            },

            Select: {
                optionSelectedFontWeight: 600,
                optionActiveBg: colors.surfaceHover,
            },

            Modal: {
                contentBg: colors.surface,
                headerBg: colors.surface,
            },

            Drawer: {
                colorBgElevated: colors.surface,
            },

            Layout: {
                bodyBg: colors.background,
                headerBg: colors.surface,
                siderBg: colors.surface,
                footerBg: colors.background,
            },

            Menu: {
                itemBg: 'transparent',
                itemColor: colors.textSecondary,
                itemHoverColor: colors.text,
                itemHoverBg: colors.surfaceHover,
                itemSelectedColor: colors.primary,
                itemSelectedBg: isDark
                    ? 'rgba(189, 245, 80, 0.10)'
                    : 'rgba(100, 143, 25, 0.10)',
                itemBorderRadius: radius.medium,
            },

            Table: {
                headerBg: colors.surfaceHover,
                headerColor: colors.text,
                rowHoverBg: colors.surfaceHover,
                borderColor: colors.border,
            },

            Tabs: {
                itemColor: colors.textSecondary,
                itemSelectedColor: colors.primary,
                itemHoverColor: colors.primaryHover,
                inkBarColor: colors.primary,
            },

            Tooltip: {
                colorBgSpotlight: isDark
                    ? '#303A45'
                    : '#101418',
                colorTextLightSolid: '#FFFFFF',
            },
        },
    };
};
