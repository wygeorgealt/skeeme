import React, { useMemo, useRef, useState, type ComponentType } from 'react';
import {
    Alert,
    Image,
    Keyboard,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    type TextInput as RNTextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Animated, { Easing, SlideInDown } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { X } from 'lucide-react-native';
import BugIcon from '@/assets/icons/streamline-stickies-duo/Bug--Streamline-Stickies.svg';
import MoneyCoinIcon from '@/assets/icons/streamline-stickies-duo/Money-Coin-2--Streamline-Stickies.svg';
import MailIcon from '@/assets/icons/streamline-stickies-duo/Mail--Streamline-Stickies.svg';
import PictureIcon from '@/assets/icons/streamline-stickies-duo/Picture--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import {
    useDashboardTheme,
    type DashboardTheme,
} from '@/components/dashboard/dashboardTokens';
import { Text } from '@/components/ui/Text';
import { TextInput } from '@/components/ui/TextInput';
import { api } from '@/lib/api';
import { haptics } from '@/lib/haptics';

type SupportCategory = 'bug' | 'billing' | 'feedback';

const SUPPORT_TOPICS: Array<{
    id: SupportCategory;
    label: string;
    icon: ComponentType<{ width?: number; height?: number }>;
}> = [
    { id: 'bug', label: 'Bug', icon: BugIcon },
    { id: 'billing', label: 'Billing', icon: MoneyCoinIcon },
    { id: 'feedback', label: 'Feedback', icon: MailIcon },
];

export default function SupportScreen() {
    const T = useDashboardTheme();
    const styles = useMemo(() => createStyles(T), [T]);
    const router = useRouter();
    const insets = useSafeAreaInsets();
    const inputRef = useRef<React.ComponentRef<typeof RNTextInput>>(null);

    const [category, setCategory] = useState<SupportCategory>('bug');
    const [message, setMessage] = useState('');
    const [screenshot, setScreenshot] = useState<string | null>(null);

    const hasMessage = message.trim().length > 0;

    const handleGoBack = () => {
        if (router.canGoBack()) {
            router.back();
        } else {
            router.replace('/(drawer)/(tabs)' as any);
        }
    };

    const pickImage = async () => {
        void haptics.selectionAsync();
        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            quality: 0.7,
        });

        if (!result.canceled && result.assets[0]) {
            setScreenshot(result.assets[0].uri);
        }
    };

    const removeScreenshot = () => {
        void haptics.selectionAsync();
        setScreenshot(null);
    };

    const handleSubmit = async (): Promise<void> => {
        const trimmed = message.trim();
        if (!trimmed) {
            Alert.alert('Required', 'Please describe what happened so we can help.');
            return;
        }

        if (trimmed.length < 10) {
            Alert.alert(
                'Add a little more detail',
                'Please write at least 10 characters so our team can assist you.',
            );
            return;
        }

        Keyboard.dismiss();

        const topicLabel =
            SUPPORT_TOPICS.find((t) => t.id === category)?.label ?? 'Support';
        const formData = new FormData();
        formData.append('message', `[${topicLabel}] ${trimmed}`);

        if (screenshot) {
            const filename = screenshot.split('/').pop() || 'screenshot.jpg';
            const match = /\.(\w+)$/.exec(filename);
            const type = match ? `image/${match[1]}` : 'image/jpeg';

            formData.append('screenshot', {
                uri: screenshot,
                name: filename,
                type,
            } as any);
        }

        await api.post('support/contact', formData, {
            headers: {
                'Content-Type': 'multipart/form-data',
            },
        });
    };

    const handleSendSuccess = () => {
        setMessage('');
        setScreenshot(null);
        handleGoBack();
    };

    return (
        <View style={styles.sheetRoot}>
            <StatusBar style="light" />

            {/* Blurred & Dimmed Superwall-style Backdrop */}
            <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={styles.backdropScrim} />
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close support"
                onPress={handleGoBack}
                style={StyleSheet.absoluteFill}
            />

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.keyboardWrap}
                pointerEvents="box-none"
            >
                <Animated.View
                    entering={SlideInDown.duration(260).easing(Easing.out(Easing.cubic))}
                    style={{ width: '100%', maxHeight: '84%' }}
                >
                    <View
                        style={[
                            styles.sheetCard,
                            { marginBottom: Math.max(insets.bottom, 10) },
                        ]}
                    >
                        <View style={styles.grabberRow}>
                            <View style={styles.grabberPill} />
                        </View>

                        {/* Top Sheet Header */}
                        <View style={styles.header}>
                            <Text style={styles.headerTitle}>Support</Text>
                            <TouchableOpacity
                                activeOpacity={0.78}
                                accessibilityRole="button"
                                accessibilityLabel="Close support"
                                onPress={handleGoBack}
                                style={styles.closeButton}
                            >
                                <X size={17} color={T.textSecondary} strokeWidth={2.5} />
                            </TouchableOpacity>
                        </View>

                        <ScrollView
                            contentContainerStyle={styles.scrollContent}
                            keyboardShouldPersistTaps="handled"
                            showsVerticalScrollIndicator={false}
                        >
                    {/* 3-Column Tactile Topic Tiles */}
                    <Text style={styles.sectionHeader}>TOPIC</Text>
                    <View style={styles.topicRow}>
                        {SUPPORT_TOPICS.map(({ id, label, icon: TopicIcon }) => {
                            const isSelected = category === id;
                            return (
                                <Pressable
                                    key={id}
                                    accessibilityRole="radio"
                                    accessibilityState={{ checked: isSelected }}
                                    accessibilityLabel={label}
                                    onPress={() => {
                                        void haptics.selectionAsync();
                                        setCategory(id);
                                    }}
                                    style={[
                                        styles.topicTile,
                                        isSelected && styles.topicTileSelected,
                                    ]}
                                >
                                    <View style={styles.topicTopRow}>
                                        <TopicIcon width={26} height={26} />
                                        <View
                                            style={[
                                                styles.radioOuter,
                                                isSelected && styles.radioOuterSelected,
                                            ]}
                                        >
                                            {isSelected ? (
                                                <View style={styles.radioInner} />
                                            ) : null}
                                        </View>
                                    </View>
                                    <Text
                                        style={[
                                            styles.topicLabel,
                                            isSelected && styles.topicLabelSelected,
                                        ]}
                                    >
                                        {label}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </View>

                    {/* Direct Writing Surface Card */}
                    <Text style={styles.sectionHeader}>MESSAGE</Text>
                    <Pressable
                        onPress={() => inputRef.current?.focus()}
                        style={styles.messageCard}
                    >
                        <TextInput
                            ref={inputRef}
                            value={message}
                            onChangeText={setMessage}
                            placeholder="Tell us what happened or what we can improve..."
                            placeholderTextColor={T.textMuted}
                            multiline
                            textAlignVertical="top"
                            style={styles.messageInput}
                        />
                    </Pressable>

                    {/* Screenshot Attachment */}
                    <Text style={styles.sectionHeader}>ATTACHMENT</Text>
                    {screenshot ? (
                        <View style={styles.screenshotCard}>
                            <Image
                                source={{ uri: screenshot }}
                                style={styles.screenshotImage}
                                resizeMode="cover"
                            />
                            <TouchableOpacity
                                activeOpacity={0.82}
                                accessibilityRole="button"
                                accessibilityLabel="Remove screenshot"
                                onPress={removeScreenshot}
                                style={styles.removeScreenshotBtn}
                            >
                                <CancelIcon width={22} height={22} />
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Add screenshot"
                            onPress={pickImage}
                            style={({ pressed }) => [
                                styles.attachCard,
                                pressed && styles.attachCardPressed,
                            ]}
                        >
                            <View style={styles.attachRow}>
                                <PictureIcon width={28} height={28} />
                                <Text style={styles.attachTitle}>Add a screenshot</Text>
                                <View style={styles.optionalPill}>
                                    <Text style={styles.optionalPillText}>Optional</Text>
                                </View>
                            </View>
                        </Pressable>
                    )}
                        </ScrollView>

                        {/* Appearing 3D Gold/Cobalt Floating Capsule */}
                        <FloatingSaveCapsule
                            visible={hasMessage}
                            label="Send"
                            loadingTitle="Sending to support..."
                            onSave={handleSubmit}
                            onSuccess={handleSendSuccess}
                        />
                    </View>
                </Animated.View>
            </KeyboardAvoidingView>
        </View>
    );
}

const createStyles = (T: DashboardTheme) =>
    StyleSheet.create({
        sheetRoot: {
            flex: 1,
            justifyContent: 'flex-end',
        },
        backdropScrim: {
            ...StyleSheet.absoluteFill,
            backgroundColor: T.isDark ? 'rgba(0, 0, 0, 0.56)' : 'rgba(16, 27, 84, 0.26)',
        },
        keyboardWrap: {
            width: '100%',
            justifyContent: 'flex-end',
        },
        sheetCard: {
            position: 'relative',
            marginHorizontal: 8,
            backgroundColor: T.surface,
            borderRadius: 34,
            borderCurve: 'continuous',
            borderWidth: 1,
            borderColor: T.borderLight,
            overflow: 'hidden',
            paddingBottom: 8,
            ...T.cardShadow,
        },
        grabberRow: {
            alignItems: 'center',
            paddingTop: 10,
            paddingBottom: 2,
        },
        grabberPill: {
            width: 38,
            height: 4.5,
            borderRadius: 3,
            backgroundColor: T.border,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingTop: 6,
            paddingBottom: 12,
        },
        closeButton: {
            width: 34,
            height: 34,
            borderRadius: 17,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        headerTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 21,
            lineHeight: 26,
            color: T.ink,
            letterSpacing: -0.4,
        },
        scrollContent: {
            paddingHorizontal: 20,
            paddingTop: 4,
            paddingBottom: 92,
        },
        sectionHeader: {
            fontFamily: 'Allo-Bold',
            fontSize: 12,
            letterSpacing: 0.6,
            color: T.textMuted,
            marginBottom: 8,
            marginLeft: 4,
        },
        topicRow: {
            flexDirection: 'row',
            gap: 10,
            marginBottom: 22,
        },
        topicTile: {
            flex: 1,
            backgroundColor: T.card,
            borderRadius: T.radii.tile,
            borderCurve: 'continuous',
            padding: 12,
            borderWidth: 1.5,
            borderColor: T.borderLight,
            gap: 10,
            ...T.cardShadow,
        },
        topicTileSelected: {
            borderColor: T.primary,
        },
        topicTopRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        radioOuter: {
            width: 18,
            height: 18,
            borderRadius: 9,
            borderWidth: 1.5,
            borderColor: T.border,
            alignItems: 'center',
            justifyContent: 'center',
        },
        radioOuterSelected: {
            borderColor: T.isDark ? T.accentBorder : '#FFC21C',
            backgroundColor: T.accentSoft,
        },
        radioInner: {
            width: 7,
            height: 7,
            borderRadius: 3.5,
            backgroundColor: T.accentInk,
        },
        topicLabel: {
            fontFamily: 'Allo-Bold',
            fontSize: 13.5,
            lineHeight: 17,
            color: T.textSecondary,
        },
        topicLabelSelected: {
            color: T.ink,
        },
        messageCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            paddingHorizontal: 18,
            paddingVertical: 16,
            minHeight: 184,
            marginBottom: 22,
            ...T.cardShadow,
        },
        messageInput: {
            flex: 1,
            minHeight: 152,
            fontFamily: 'Allo-Medium',
            fontSize: 16,
            lineHeight: 23,
            color: T.ink,
            paddingTop: 0,
            paddingBottom: 0,
            paddingHorizontal: 0,
        },
        attachCard: {
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            ...T.cardShadow,
        },
        attachCardPressed: {
            backgroundColor: T.rowHighlight,
        },
        attachRow: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 15,
            gap: 12,
        },
        attachTitle: {
            flex: 1,
            fontFamily: 'Allo-Bold',
            fontSize: 15.5,
            color: T.ink,
        },
        optionalPill: {
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: T.radii.pill,
            borderCurve: 'continuous',
            backgroundColor: T.surface,
            borderWidth: 1,
            borderColor: T.borderLight,
        },
        optionalPillText: {
            fontFamily: 'Allo-Bold',
            fontSize: 11.5,
            color: T.textSecondary,
        },
        screenshotCard: {
            position: 'relative',
            backgroundColor: T.card,
            borderRadius: T.radii.card,
            borderCurve: 'continuous',
            borderWidth: 1.5,
            borderColor: T.borderLight,
            overflow: 'hidden',
            ...T.cardShadow,
        },
        screenshotImage: {
            width: '100%',
            height: 210,
        },
        removeScreenshotBtn: {
            position: 'absolute',
            top: 12,
            right: 12,
            width: 36,
            height: 36,
            borderRadius: 18,
            borderCurve: 'continuous',
            backgroundColor: T.card,
            borderWidth: 1,
            borderColor: T.borderLight,
            alignItems: 'center',
            justifyContent: 'center',
            ...T.cardShadow,
        },
    });
