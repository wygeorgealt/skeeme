import { useColorScheme } from '@/hooks/use-color-scheme';

const SHARED_RADII = {
    sheet: 32,
    popover: 28,
    card: 24,
    tile: 20,
    control: 16,
    chip: 10,
    pill: 999,
} as const;

export const LIGHT_DASHBOARD_THEME = {
    isDark: false as boolean,
    statusBarStyle: 'dark' as 'dark' | 'light',
    blurTint: 'light' as 'light' | 'dark',
    primary: '#0755B5',
    primarySolid: '#0755B5',
    primaryDepth: '#04397E',
    primarySoft: '#EEF4FF',
    accent: '#FFD500',
    accentSoft: '#FFE28A',
    accentSubtle: '#FFF4CF',
    accentBorder: '#FFE28A',
    accentInk: '#101B54',
    goldCtaBg: '#FFE28A',
    goldCtaText: '#101B54',
    ink: '#101B54',
    surface: '#F7F9FC',
    surfaceSubtle: '#F1F5FA',
    card: '#FFFFFF',
    cardElevated: '#FFFFFF',
    text: '#101B54',
    textSecondary: '#52607A',
    textMuted: '#8492A6',
    border: '#D5DFEC',
    borderLight: '#E6ECF5',
    rowHighlight: 'rgba(16, 27, 84, 0.04)',
    destructive: '#DC2626',
    destructiveBg: '#FEF2F2',
    success: '#16A34A',
    successBg: '#ECFDF5',
    glassFallback: 'rgba(255, 255, 255, 0.92)',
    glassBorder: 'rgba(255, 255, 255, 0.56)',
    glassBorderScrolled: 'rgba(255, 255, 255, 0.78)',
    glassTabFallback: 'rgba(255, 255, 255, 0.14)',
    glassTabScrolledFallback: 'rgba(255, 255, 255, 0.24)',
    modalScrim: 'rgba(16, 27, 84, 0.42)',
    lockScrim: 'rgba(247, 249, 252, 0.34)',
    radii: SHARED_RADII,
    cardShadow: {
        shadowColor: '#101B54',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 2,
    },
    cardShadowHover: {
        shadowColor: '#0755B5',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.08,
        shadowRadius: 12,
        elevation: 3,
    },
};

export const DARK_DASHBOARD_THEME: typeof LIGHT_DASHBOARD_THEME = {
    isDark: true,
    statusBarStyle: 'light',
    blurTint: 'dark',
    primary: '#3B8CFF',
    primarySolid: '#0A66D6',
    primaryDepth: '#064494',
    primarySoft: 'rgba(59, 140, 255, 0.16)',
    accent: '#FFD500',
    accentSoft: '#332908',
    accentSubtle: '#241D06',
    accentBorder: '#5C480F',
    accentInk: '#FFE47A',
    goldCtaBg: '#FFD500',
    goldCtaText: '#101B54',
    ink: '#FFFFFF',
    surface: '#000000',
    surfaceSubtle: '#1C1C1E',
    card: '#121214',
    cardElevated: '#1C1C1E',
    text: '#FFFFFF',
    textSecondary: '#A1A1AA',
    textMuted: '#71717A',
    border: '#2C2C2E',
    borderLight: '#222225',
    rowHighlight: 'rgba(255, 255, 255, 0.06)',
    destructive: '#F87171',
    destructiveBg: 'rgba(239, 68, 68, 0.16)',
    success: '#4ADE80',
    successBg: 'rgba(34, 197, 94, 0.14)',
    glassFallback: 'rgba(20, 20, 22, 0.92)',
    glassBorder: 'rgba(255, 255, 255, 0.14)',
    glassBorderScrolled: 'rgba(255, 255, 255, 0.22)',
    glassTabFallback: 'rgba(18, 18, 20, 0.80)',
    glassTabScrolledFallback: 'rgba(24, 24, 27, 0.92)',
    modalScrim: 'rgba(0, 0, 0, 0.74)',
    lockScrim: 'rgba(0, 0, 0, 0.54)',
    radii: SHARED_RADII,
    cardShadow: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.34,
        shadowRadius: 10,
        elevation: 4,
    },
    cardShadowHover: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.42,
        shadowRadius: 14,
        elevation: 5,
    },
};

export type DashboardTheme = typeof LIGHT_DASHBOARD_THEME;

/** Static light-mode reference kept for backward compatibility with unmigrated call sites. */
export const DASHBOARD_THEME = LIGHT_DASHBOARD_THEME;

export function getDashboardTheme(scheme: 'light' | 'dark'): DashboardTheme {
    return scheme === 'dark' ? DARK_DASHBOARD_THEME : LIGHT_DASHBOARD_THEME;
}

/** Reactive Skeeme workspace theme hook honoring Light, Dark, and System settings. */
export function useDashboardTheme(): DashboardTheme {
    const scheme = useColorScheme();
    return scheme === 'dark' ? DARK_DASHBOARD_THEME : LIGHT_DASHBOARD_THEME;
}
