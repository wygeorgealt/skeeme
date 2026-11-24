import { useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { EllipsisVertical } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AndroidSettingIcon from '@/assets/icons/streamline-stickies-duo/Android-Setting--Streamline-Stickies.svg';
import HelpIcon from '@/assets/icons/streamline-stickies-duo/Help--Streamline-Stickies.svg';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { haptics } from '@/lib/haptics';
import { useDashboardTheme, type DashboardTheme } from './dashboardTokens';

export function LearningPlanOverview() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const [menuVisible, setMenuVisible] = useState(false);

    const openDestination = (route: '/(drawer)/settings' | '/(drawer)/support') => {
        void haptics.selectionAsync();
        setMenuVisible(false);
        setTimeout(() => router.push(route), 150);
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Open settings and support"
                    accessibilityHint="Shows Settings and Support"
                    onPress={() => {
                        void haptics.selectionAsync();
                        setMenuVisible(true);
                    }}
                    style={styles.profileButton}
                >
                    <EllipsisVertical size={24} color={T.ink} strokeWidth={2.4} />
                </Pressable>
            </View>

            <Modal
                visible={menuVisible}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={() => setMenuVisible(false)}
            >
                <View style={styles.modalOverlay}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close menu"
                        onPress={() => setMenuVisible(false)}
                        style={StyleSheet.absoluteFill}
                    />
                    <Glass
                        glassEffectStyle="regular"
                        interactive
                        fallbackColor={T.glassFallback}
                        style={[styles.menuCard, { top: insets.top + 58 }]}
                    >
                        <MenuItem
                            label="Settings"
                            styles={styles}
                            onPress={() => openDestination('/(drawer)/settings')}
                            icon={<AndroidSettingIcon width={30} height={30} />}
                        />
                        <View style={styles.separator} />
                        <MenuItem
                            label="Support"
                            styles={styles}
                            onPress={() => openDestination('/(drawer)/support')}
                            icon={<HelpIcon width={30} height={30} />}
                        />
                    </Glass>
                </View>
            </Modal>
        </View>
    );
}

function MenuItem({
    label,
    icon,
    onPress,
    styles,
}: {
    label: string;
    icon: ReactNode;
    onPress: () => void;
    styles: ReturnType<typeof createStyles>;
}) {
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onPress}
            style={styles.menuItem}
        >
            {({ pressed }) => (
                <View style={[styles.menuItemContent, pressed && styles.menuItemPressed]}>
                    <Animated.View
                        style={[
                            styles.menuIcon,
                            {
                                transform: [{ scale: pressed ? 0.92 : 1 }],
                                transitionProperty: 'transform',
                                transitionDuration: '120ms',
                                transitionTimingFunction: 'ease-out',
                            },
                        ]}
                    >
                        {icon}
                    </Animated.View>
                    <Text style={styles.itemTitle}>{label}</Text>
                </View>
            )}
        </Pressable>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        container: { paddingHorizontal: 20 },
        header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', minHeight: 48 },
        profileButton: {
            width: 48,
            height: 48,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: T.isDark ? 1 : 0,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
        modalOverlay: { flex: 1, backgroundColor: T.isDark ? 'rgba(0,0,0,0.56)' : 'rgba(16,27,84,0.18)' },
        menuCard: {
            position: 'absolute',
            right: 20,
            width: 220,
            paddingHorizontal: 12,
            paddingVertical: 8,
            borderRadius: T.radii.popover,
            borderCurve: 'continuous',
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: T.glassBorderScrolled,
            overflow: 'hidden',
        },
        menuItem: { width: '100%' },
        menuItemPressed: { backgroundColor: T.rowHighlight },
        menuItemContent: {
            width: '100%',
            minHeight: 56,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 8,
            borderRadius: T.radii.control,
            borderCurve: 'continuous',
        },
        menuIcon: { width: 36, height: 36, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
        itemTitle: { marginLeft: 12, fontFamily: 'Allo-Bold', fontSize: 15, lineHeight: 19, color: T.ink, textAlign: 'left' },
        separator: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: T.borderLight,
            marginHorizontal: 8,
            marginVertical: 4,
        },
    });
