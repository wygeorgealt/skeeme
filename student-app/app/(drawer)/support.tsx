import React, { useRef, useState, type ComponentType } from 'react';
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
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { ArrowLeft } from 'lucide-react-native';
import BugIcon from '@/assets/icons/streamline-stickies-duo/Bug--Streamline-Stickies.svg';
import MoneyCoinIcon from '@/assets/icons/streamline-stickies-duo/Money-Coin-2--Streamline-Stickies.svg';
import MailIcon from '@/assets/icons/streamline-stickies-duo/Mail--Streamline-Stickies.svg';
import PictureIcon from '@/assets/icons/streamline-stickies-duo/Picture--Streamline-Stickies.svg';
import CancelIcon from '@/assets/icons/streamline-stickies-duo/Cancel-2--Streamline-Stickies.svg';
import { FloatingSaveCapsule } from '@/components/dashboard/FloatingSaveCapsule';
import { DASHBOARD_THEME } from '@/components/dashboard/dashboardTokens';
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
            router.replace('/(drawer)/settings' as any);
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
        <View style={[styles.root, { backgroundColor: DASHBOARD_THEME.surface }]}>
            <StatusBar style="dark" />

            {/* Top Header matching Settings & Notes */}
            <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
                <TouchableOpacity
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                    onPress={handleGoBack}
                    style={styles.backButton}
                >
                    <ArrowLeft size={20} color={DASHBOARD_THEME.ink} strokeWidth={2.5} />
                </TouchableOpacity>
                <Text style={styles.headerTitle}>Support</Text>
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                style={styles.flex1}
            >
                <ScrollView
                    style={styles.flex1}
                    contentContainerStyle={[
                        styles.scrollContent,
                        { paddingBottom: Math.max(insets.bottom, 24) + 110 },
                    ]}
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
                            placeholderTextColor={DASHBOARD_THEME.textMuted}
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
            </KeyboardAvoidingView>

            {/* Appearing 3D Gold/Cobalt Floating Capsule */}
            <FloatingSaveCapsule
                visible={hasMessage}
                label="Send"
                loadingTitle="Sending to support..."
                onSave={handleSubmit}
                onSuccess={handleSendSuccess}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
    },
    flex1: {
        flex: 1,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingBottom: 16,
        gap: 12,
    },
    backButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.card,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        ...DASHBOARD_THEME.cardShadow,
    },
    headerTitle: {
        flex: 1,
        fontFamily: 'Allo-Bold',
        fontSize: 23,
        lineHeight: 28,
        color: DASHBOARD_THEME.ink,
        letterSpacing: -0.4,
    },
    scrollContent: {
        paddingHorizontal: 20,
        paddingTop: 4,
    },
    sectionHeader: {
        fontFamily: 'Allo-Bold',
        fontSize: 12,
        letterSpacing: 0.6,
        color: DASHBOARD_THEME.textMuted,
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
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.tile,
        borderCurve: 'continuous',
        padding: 12,
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.borderLight,
        gap: 10,
        ...DASHBOARD_THEME.cardShadow,
    },
    topicTileSelected: {
        borderColor: DASHBOARD_THEME.primary,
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
        borderColor: DASHBOARD_THEME.border,
        alignItems: 'center',
        justifyContent: 'center',
    },
    radioOuterSelected: {
        borderColor: '#FFC21C',
        backgroundColor: '#FFE28A',
    },
    radioInner: {
        width: 7,
        height: 7,
        borderRadius: 3.5,
        backgroundColor: DASHBOARD_THEME.ink,
    },
    topicLabel: {
        fontFamily: 'Allo-Bold',
        fontSize: 13.5,
        lineHeight: 17,
        color: DASHBOARD_THEME.textSecondary,
    },
    topicLabelSelected: {
        color: DASHBOARD_THEME.ink,
    },
    messageCard: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.card,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.borderLight,
        paddingHorizontal: 18,
        paddingVertical: 16,
        minHeight: 184,
        marginBottom: 22,
        ...DASHBOARD_THEME.cardShadow,
    },
    messageInput: {
        flex: 1,
        minHeight: 152,
        fontFamily: 'Allo-Medium',
        fontSize: 16,
        lineHeight: 23,
        color: DASHBOARD_THEME.ink,
        paddingTop: 0,
        paddingBottom: 0,
        paddingHorizontal: 0,
    },
    attachCard: {
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.card,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.borderLight,
        ...DASHBOARD_THEME.cardShadow,
    },
    attachCardPressed: {
        backgroundColor: DASHBOARD_THEME.rowHighlight,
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
        color: DASHBOARD_THEME.ink,
    },
    optionalPill: {
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: DASHBOARD_THEME.radii.pill,
        borderCurve: 'continuous',
        backgroundColor: DASHBOARD_THEME.surface,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
    },
    optionalPillText: {
        fontFamily: 'Allo-Bold',
        fontSize: 11.5,
        color: DASHBOARD_THEME.textSecondary,
    },
    screenshotCard: {
        position: 'relative',
        backgroundColor: DASHBOARD_THEME.card,
        borderRadius: DASHBOARD_THEME.radii.card,
        borderCurve: 'continuous',
        borderWidth: 1.5,
        borderColor: DASHBOARD_THEME.borderLight,
        overflow: 'hidden',
        ...DASHBOARD_THEME.cardShadow,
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
        backgroundColor: DASHBOARD_THEME.card,
        borderWidth: 1,
        borderColor: DASHBOARD_THEME.borderLight,
        alignItems: 'center',
        justifyContent: 'center',
        ...DASHBOARD_THEME.cardShadow,
    },
});
