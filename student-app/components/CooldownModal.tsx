import React, { useMemo } from 'react';
import {
    Dimensions,
    Modal,
    Platform,
    Pressable,
    StyleSheet,
    TouchableOpacity,
    View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
    Easing,
    FadeIn,
    FadeOut,
    SlideInDown,
    SlideOutDown,
} from 'react-native-reanimated';
import { Text } from '@/components/ui/Text';
import { AnimatedIcon } from '@/components/ui/AnimatedIcon';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';

const { width } = Dimensions.get('window');

interface CooldownModalProps {
    visible: boolean;
    onDismiss: () => void;
}

export default function CooldownModal({ visible, onDismiss }: CooldownModalProps) {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);

    if (!visible) return null;

    return (
        <Modal
            transparent
            visible={visible}
            animationType="none"
            onRequestClose={onDismiss}
        >
            <View style={styles.container}>
                <Animated.View
                    entering={FadeIn.duration(180)}
                    exiting={FadeOut.duration(150)}
                    style={StyleSheet.absoluteFill}
                >
                    <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss}>
                        <BlurView
                            intensity={18}
                            style={StyleSheet.absoluteFill}
                            tint={T.blurTint}
                        />
                        <View
                            style={[
                                StyleSheet.absoluteFill,
                                { backgroundColor: T.modalScrim },
                            ]}
                        />
                    </Pressable>
                </Animated.View>

                <Animated.View
                    entering={SlideInDown.duration(220).easing(Easing.out(Easing.cubic))}
                    exiting={SlideOutDown.duration(180).easing(Easing.in(Easing.cubic))}
                    style={styles.sheetWrap}
                >
                    <View style={styles.sheet}>
                        <View style={styles.handle} />

                        <View style={styles.content}>
                            <View style={styles.iconWrapper}>
                                <AnimatedIcon
                                    source={require('@/assets/3dicons/3dicons-clock-front-color.png')}
                                    size={44}
                                    animationType="spin"
                                />
                            </View>

                            <Text style={styles.title}>Take a quick breather</Text>

                            <Text style={styles.message}>
                                Skeemy is catching up with your requests. Give it a few
                                seconds and try again.
                            </Text>

                            <TouchableOpacity
                                onPress={onDismiss}
                                activeOpacity={0.85}
                                style={styles.primaryBtn}
                            >
                                <Text style={styles.primaryBtnText}>Got it</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        container: {
            flex: 1,
            justifyContent: 'flex-end',
        },
        sheetWrap: {
            width,
        },
        sheet: {
            width: '100%',
            backgroundColor: T.cardElevated,
            borderTopLeftRadius: 32,
            borderTopRightRadius: 32,
            borderTopWidth: 1,
            borderColor: T.borderLight,
            paddingTop: 12,
            paddingBottom: Platform.OS === 'ios' ? 40 : 28,
        },
        handle: {
            width: 38,
            height: 4,
            borderRadius: 2,
            backgroundColor: T.border,
            alignSelf: 'center',
            marginBottom: 20,
        },
        content: {
            paddingHorizontal: 26,
            alignItems: 'center',
        },
        iconWrapper: {
            width: 72,
            height: 72,
            borderRadius: 24,
            borderCurve: 'continuous',
            backgroundColor: T.accentSubtle,
            borderWidth: 1,
            borderColor: T.accentBorder,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
        },
        title: {
            fontFamily: 'Allo-Black',
            fontSize: 22,
            lineHeight: 27,
            color: T.ink,
            textAlign: 'center',
            marginBottom: 8,
            letterSpacing: -0.4,
        },
        message: {
            fontFamily: 'Allo-Medium',
            color: T.textSecondary,
            fontSize: 15,
            textAlign: 'center',
            lineHeight: 22,
            marginBottom: 24,
        },
        primaryBtn: {
            backgroundColor: T.primarySolid,
            width: '100%',
            height: 54,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            alignItems: 'center',
            justifyContent: 'center',
        },
        primaryBtnText: {
            fontFamily: 'Allo-Bold',
            color: '#FFFFFF',
            fontSize: 16,
        },
    });
