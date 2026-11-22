import { type ComponentType } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import PenIcon from '@/assets/icons/streamline-stickies-duo/Pen--Streamline-Stickies.svg';
import LibraryResearchIcon from '@/assets/icons/streamline-stickies-duo/Library-Research--Streamline-Stickies.svg';
import DrawerInboxIcon from '@/assets/icons/streamline-stickies-duo/Drawer-Inbox--Streamline-Stickies.svg';
import EducationDegreeIcon from '@/assets/icons/streamline-stickies-duo/Education-Degree--Streamline-Stickies.svg';
import { Glass } from '@/components/ui/Glass';
import { Text } from '@/components/ui/Text';
import { GuestCoachMark } from '@/components/onboarding/GuestCoachMark';
import { haptics } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useGuestWalkthroughStore } from '@/store/guestWalkthroughStore';
import { DASHBOARD_THEME } from './dashboardTokens';

interface CreateBottomSheetProps {
    visible: boolean;
    onClose: () => void;
}

const CREATE_ACTIONS: Array<{
    label: string;
    route: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}> = [
    { label: 'New notes', route: '/(drawer)/notes', icon: PenIcon },
    { label: 'Generate summary', route: '/(drawer)/summary', icon: LibraryResearchIcon },
    { label: 'Create flashcards', route: '/(drawer)/flashcards/create', icon: DrawerInboxIcon },
    { label: 'Create quiz', route: '/(drawer)/generate', icon: EducationDegreeIcon },
];

export function CreateBottomSheet({ visible, onClose }: CreateBottomSheetProps) {
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const isGuest = useAuthStore((s) => s.isGuest);
    const walkthroughStep = useGuestWalkthroughStore((s) => s.step);
    const advanceWalkthrough = useGuestWalkthroughStore((s) => s.advanceTo);
    const highlightNotes = isGuest && walkthroughStep === 'tap_notes';

    const handleAction = (route: string) => {
        void haptics.selectionAsync();
        onClose();
        if (highlightNotes && route === '/(drawer)/notes') {
            void advanceWalkthrough('write_note');
            setTimeout(() => router.push('/(drawer)/notes/new' as any), 150);
            return;
        }
        if (isGuest && walkthroughStep === 'trial_used' && route !== '/(drawer)/notes') {
            setTimeout(
                () => router.push('/(onboarding)/save-study-plan?reason=limit' as any),
                150,
            );
            return;
        }
        setTimeout(() => router.push(route as any), 150);
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={highlightNotes ? () => {} : onClose}
        >
            <View
                style={[
                    styles.modalOverlay,
                    highlightNotes && styles.modalOverlayWalkthrough,
                ]}
            >
                {highlightNotes ? (
                    <BlurView
                        intensity={22}
                        tint="dark"
                        style={StyleSheet.absoluteFill}
                    />
                ) : null}
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                        highlightNotes ? 'Tap New notes to continue' : 'Close create menu'
                    }
                    onPress={highlightNotes ? undefined : onClose}
                    style={StyleSheet.absoluteFill}
                />
                {highlightNotes ? (
                    <View
                        pointerEvents="none"
                        style={[
                            styles.coachMarkWrap,
                            { bottom: Math.max(insets.bottom, 12) + 338 },
                        ]}
                    >
                        <GuestCoachMark
                            message="Tap New notes"
                            direction="down"
                            align="center"
                        />
                    </View>
                ) : null}
                <Glass
                    glassEffectStyle="regular"
                    interactive
                    fallbackColor="rgba(255,255,255,0.96)"
                    style={[
                        styles.menuCard,
                        {
                            bottom: Math.max(insets.bottom, 12) + 74,
                        },
                    ]}
                >
                    {CREATE_ACTIONS.map(({ label, route, icon: ActionIcon }, index) => {
                        const isNotesGuideTarget =
                            highlightNotes && route === '/(drawer)/notes';
                        const isDimmedByWalkthrough =
                            highlightNotes && !isNotesGuideTarget;
                        return (
                            <View key={label}>
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={label}
                                    disabled={isDimmedByWalkthrough}
                                    onPress={() => handleAction(route)}
                                    style={[
                                        styles.menuItem,
                                        isDimmedByWalkthrough && styles.menuItemDimmed,
                                    ]}
                                >
                                    {({ pressed }) => (
                                        <View
                                            style={[
                                                styles.menuItemContent,
                                                isNotesGuideTarget && styles.menuItemHighlighted,
                                                pressed && styles.menuItemPressed,
                                            ]}
                                        >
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
                                                <ActionIcon width={30} height={30} />
                                            </Animated.View>
                                            <Text numberOfLines={1} style={styles.itemTitle}>
                                                {label}
                                            </Text>
                                        </View>
                                    )}
                                </Pressable>
                                {index < CREATE_ACTIONS.length - 1 ? (
                                    <View style={styles.separator} />
                                ) : null}
                            </View>
                        );
                    })}
                </Glass>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modalOverlay: {
        flex: 1,
        backgroundColor: 'rgba(16,27,84,0.18)',
    },
    modalOverlayWalkthrough: {
        backgroundColor: 'rgba(16,27,84,0.36)',
    },
    menuCard: {
        position: 'absolute',
        right: 20,
        width: 236,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: DASHBOARD_THEME.radii.popover,
        borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: 'rgba(255,255,255,0.72)',
        overflow: 'hidden',
    },
    menuItem: {
        width: '100%',
    },
    menuItemDimmed: {
        opacity: 0.3,
    },
    menuItemPressed: {
        backgroundColor: DASHBOARD_THEME.rowHighlight,
    },
    menuItemHighlighted: {
        backgroundColor: DASHBOARD_THEME.accentSubtle,
        borderWidth: 1.75,
        borderColor: DASHBOARD_THEME.primary,
    },
    coachMarkWrap: {
        position: 'absolute',
        right: 20,
        width: 236,
        alignItems: 'center',
        zIndex: 50,
    },
    menuItemContent: {
        width: '100%',
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 8,
        borderRadius: DASHBOARD_THEME.radii.control,
        borderCurve: 'continuous',
    },
    menuIcon: {
        width: 36,
        height: 36,
        backgroundColor: 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
    },
    itemTitle: {
        flexShrink: 1,
        marginLeft: 12,
        fontFamily: 'Allo-Bold',
        fontSize: 15,
        lineHeight: 19,
        color: DASHBOARD_THEME.ink,
        textAlign: 'left',
    },
    separator: {
        height: StyleSheet.hairlineWidth,
        backgroundColor: 'rgba(16,27,84,0.12)',
        marginHorizontal: 8,
        marginVertical: 4,
    },
});
