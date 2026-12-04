import { Text } from '@/components/ui/Text';
import { View, TouchableOpacity, SectionList, RefreshControl, Platform, StyleSheet, Alert } from 'react-native';
import { useColorScheme } from '@/hooks/use-color-scheme';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useState, useCallback, useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { haptics } from '@/lib/haptics';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import AltArrowRight from '@/assets/icons/pikaicons/arrow-right.svg';
import TrashBinTrash from '@/assets/icons/pikaicons/delete-dustbin-01.svg';
import DocumentText from '@/assets/icons/pikaicons/file-default.svg';
import Book from '@/assets/icons/pikaicons/file-02-default.svg';
import Copy from '@/assets/icons/pikaicons/copy-default.svg';
import { AnimatedIcon } from '@/components/ui/AnimatedIcon';
import BookmarkDefault from '@/assets/icons/pikaicons/bookmark-default.svg';

import { deleteSavedDeck, deleteSavedQuiz, getSavedDecks, getSavedQuizzes } from '@/lib/offlineSaved';
import { deleteSummary, getStoredSummaries } from '@/lib/summaryService';
import { isProUser } from '@/lib/plan';
import { useAuthStore } from '@/store/authStore';


type TabKey = 'summaries' | 'quizzes' | 'flashcards';

export default function SavedOfflineDashboard() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('quizzes');

  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';
  const C = Colors[isDark ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();

  const {
    data: savedQuizzes = [],
    refetch: refetchSavedQuizzes,
    isLoading: loadingQuizzes,
  } = useQuery({
    queryKey: ['offline-saved-quizzes'],
    queryFn: getSavedQuizzes,
    staleTime: 1000 * 30,
  });

  // Local storage makes saved material available without a connection, but the
  // Saved Materials library itself remains part of the paid plan.
  const isGuest = useAuthStore((state) => state.isGuest);
  useEffect(() => {
    if (user && !isProUser(user, isGuest)) router.replace('/paywall');
  }, [user, isGuest]);

  const {
    data: savedDecks = [],
    refetch: refetchSavedDecks,
    isLoading: loadingDecks,
  } = useQuery({
    queryKey: ['offline-saved-decks'],
    queryFn: getSavedDecks,
    staleTime: 1000 * 30,
  });

  const {
    data: savedSummaries = [],
    refetch: refetchSavedSummaries,
    isLoading: loadingSummaries,
  } = useQuery({
    queryKey: ['offline-saved-summaries'],
    queryFn: getStoredSummaries,
    staleTime: 1000 * 30,
  });

  useFocusEffect(
    useCallback(() => {
      queryClient.invalidateQueries({ queryKey: ['offline-saved-summaries'] });
      queryClient.invalidateQueries({ queryKey: ['offline-saved-quizzes'] });
      queryClient.invalidateQueries({ queryKey: ['offline-saved-decks'] });
    }, [queryClient])
  );

  const onRefresh = useCallback(async () => {
    haptics.impactAsync();
    setRefreshing(true);
    try {
      await Promise.all([refetchSavedSummaries(), refetchSavedQuizzes(), refetchSavedDecks()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchSavedSummaries, refetchSavedQuizzes, refetchSavedDecks]);

  const deleteMutation = useMutation({
    mutationFn: async ({ id, type }: { id: string; type: 'summary' | 'quiz' | 'flashcard' }) => {
      if (type === 'summary') return deleteSummary(id);
      return type === 'quiz' ? deleteSavedQuiz(id) : deleteSavedDeck(id);
    },
    onSuccess: (_, variables) => {
      haptics.notificationAsync('success' as any);
      if (variables.type === 'summary') queryClient.invalidateQueries({ queryKey: ['offline-saved-summaries'] });
      else if (variables.type === 'quiz') queryClient.invalidateQueries({ queryKey: ['offline-saved-quizzes'] });
      else queryClient.invalidateQueries({ queryKey: ['offline-saved-decks'] });
    },
    onError: (err: any) => {
      Alert.alert('Delete Failed', err?.message || 'Could not delete saved item.');
    },
  });

  const handleDelete = (id: string, title: string, type: 'summary' | 'quiz' | 'flashcard') => {
    haptics.impactAsync();
    Alert.alert(
      'Delete Saved Item',
      `Delete "${title}" from saved items?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => deleteMutation.mutate({ id, type }) },
      ]
    );
  };

  const summaries = savedSummaries;
  const quizzes = savedQuizzes;
  const decks = savedDecks;

  const isLoading =
    activeTab === 'summaries'
      ? loadingSummaries
      : activeTab === 'quizzes'
        ? loadingQuizzes
        : loadingDecks;

  const listItems =
    activeTab === 'summaries'
      ? summaries.map((s) => ({
          id: s.id,
          type: 'summary' as const,
          title: s.title || 'Study summary',
          subtitle: `${Array.isArray(s.keyPoints) ? s.keyPoints.length : 0} key points • ${new Date(s.createdAt || Date.now()).toLocaleDateString()}`,
          payload: s,
        }))
      : activeTab === 'quizzes'
        ? quizzes.map((q) => ({ id: q.id, type: 'quiz' as const, title: q.topic, subtitle: `${Math.round(q.percentage)}% • ${new Date(q.saved_at).toLocaleDateString()}`, payload: q }))
        : decks.map((d) => ({ id: d.id, type: 'flashcard' as const, title: d.title, subtitle: `${d.cards.length} cards • ${new Date(d.saved_at).toLocaleDateString()}`, payload: d }));

  const keyExtractor = (item: any, index: number) => item.id + '_' + index.toString();

  useEffect(() => {
    if (activeTab === 'quizzes' && quizzes.length === 0 && !loadingQuizzes) {
      // noop
    }
  }, [activeTab, quizzes.length, loadingQuizzes]);

  return (
    <View style={{ flex: 1, backgroundColor: 'transparent' }}>
      <Animated.View entering={FadeInUp.duration(500)} style={[s.header, { paddingTop: Math.max(insets.top, 16) }]}>
        <Text style={[s.headerTitle, { color: C.text }] }>Saved (Offline)</Text>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(80).duration(400)} style={s.tabContainer}>
        <View style={[s.segmentContainer, isDark ? s.segmentContainerDark : s.segmentContainerLight]}>
          {(['summaries', 'quizzes', 'flashcards'] as const).map(tab => {
            const isActive = activeTab === tab;
            const Icon = tab === 'summaries' ? DocumentText : tab === 'quizzes' ? Book : Copy;
            return (
              <TouchableOpacity
                key={tab}
                onPress={() => {
                  haptics.impactAsync();
                  setActiveTab(tab);
                }}
                activeOpacity={0.9}
                style={[
                  s.segmentPill,
                    isActive && (isDark ? s.segmentPillActiveDark : s.segmentPillActiveLight),
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Icon width={14} height={14} color={isActive ? (isDark ? '#FFF' : '#000') : C.textTertiary} />
                  <Text
                    style={[
                      s.segmentText,
                      isActive ? { color: C.text, fontWeight: '700' } : { color: C.textTertiary, fontWeight: '500' },
                    ]}
                  >
                    {tab === 'summaries' ? 'Summaries' : tab === 'quizzes' ? 'Quizzes' : 'Flashcards'}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(160).duration(400)} style={{ flex: 1, paddingHorizontal: 20 }}>
        <SectionList
          sections={[
            {
              title: 'Saved',
              data: listItems,
            },
          ]}
          keyExtractor={keyExtractor}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary}/>}
          showsVerticalScrollIndicator={false}
          renderSectionHeader={({ section }) => (
            <Text style={[s.sectionHeader, { color: C.textSecondary }] }>
              {section.title.toUpperCase()}
            </Text>
          )}
          renderItem={({ item }) => {
            const type = item.type;
            const rightActions = (
              <View style={{ width: 90 }}>
                <TouchableOpacity
                  activeOpacity={0.7}
                  style={{
                    backgroundColor: '#FF3B30',
                    flexDirection: 'row',
                    justifyContent: 'flex-end',
                    alignItems: 'center',
                    width: 200,
                    height: '100%',
                    position: 'absolute',
                    right: 0,
                  }}
                  onPress={() => handleDelete(item.id, item.title, type)}
                >
                  <View style={{ width: 90, height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                    <TrashBinTrash width={22} height={22} color="white" />
                  </View>
                </TouchableOpacity>
              </View>
            );

            const openRoute =
              type === 'summary'
                ? `/(drawer)/summary?summaryId=${encodeURIComponent(item.id)}`
                : type === 'quiz'
                  ? `/(drawer)/(tabs)/history/saved/quiz/${item.id}`
                  : `/(drawer)/(tabs)/history/saved/flashcards/${item.id}`;

            return (
              <Swipeable renderRightActions={() => rightActions} overshootRight={false} containerStyle={{ marginBottom: 12 }}>
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() => {
                    haptics.impactAsync();
                    router.push(openRoute as any);
                  }}
                  style={[
                    s.card,
                    isDark ? s.cardDark : s.cardLight,
                  ]}
                >
                  <View style={s.cardBody}>
                    <View style={[s.iconWrapper, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.03)' }]}>
                      {type === 'quiz' ? <DocumentText width={20} height={20} color={C.primary} /> : <DocumentText width={20} height={20} color={C.primary} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.cardTitle, { color: C.text }]} numberOfLines={1}>{item.title}</Text>
                      <Text style={[s.cardSub, { color: C.textSecondary }]} numberOfLines={1}>{item.subtitle}</Text>
                    </View>
                    <AltArrowRight width={18} height={18} color={C.textTertiary} />
                  </View>
                </TouchableOpacity>
              </Swipeable>
            );
          }}
          ListEmptyComponent={() => {
            if (isLoading) return null;
            return (
              <View style={s.emptyContainer}>
                <View style={[s.emptyIconBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9' }]}>
                  <AnimatedIcon size={48} animationType="pop">
                      <BookmarkDefault width={40} height={40} color={C.textTertiary} />
                  </AnimatedIcon>
                </View>
                <Text style={[s.emptyTitle, { color: C.text }] }>No saved items yet</Text>
                <Text style={[s.emptySub, { color: C.textSecondary }]}>
                  Use "Save for offline" after finishing a quiz or deck.
                </Text>
              </View>
            );
          }}
          contentContainerStyle={{ paddingBottom: 120 }}
        />
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  header: { paddingHorizontal: 24, paddingBottom: 24 },
  headerTitle: { fontSize: 34, fontWeight: '800', letterSpacing: -1 },

  tabContainer: { paddingHorizontal: 20, marginBottom: 16 },
  segmentContainer: { flexDirection: 'row', borderRadius: 999, padding: 4 },
  segmentContainerLight: { backgroundColor: 'rgba(255,255,255,0.6)', borderWidth: 1, borderColor: '#FFFFFF' },
  segmentContainerDark: { backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  segmentPill: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, borderRadius: 999 },
  segmentPillActiveLight: { backgroundColor: '#FFFFFF', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 2 },
  segmentPillActiveDark: { backgroundColor: 'rgba(255,255,255,0.1)', shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 8 },
  segmentText: { fontSize: 14, letterSpacing: -0.2 },

  sectionHeader: { fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginTop: 16, marginBottom: 16, paddingLeft: 4 },

  card: { borderRadius: 18, padding: 16, borderWidth: StyleSheet.hairlineWidth },
  cardLight: { backgroundColor: '#FFFFFF', borderColor: '#E5E5EA' },
  cardDark: { backgroundColor: '#1C1C1E', borderColor: 'rgba(255,255,255,0.1)' },

  cardBody: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconWrapper: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  cardSub: { fontSize: 13, fontWeight: '500' },

  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 40 },
  emptyIconBox: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  emptyTitle: { fontSize: 19, fontWeight: '700', marginBottom: 8 },
  emptySub: { fontSize: 15, textAlign: 'center', lineHeight: 22 },
});
