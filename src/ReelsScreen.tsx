import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { loadReelPage, type Reel } from './api';
import { useReelActions } from './useReelActions';
import ReelVideo from './ReelVideo';
import ReelUnitBrowser from './ReelUnitBrowser';
import type { PlaybackPreferences } from './playbackPreferences';
import { swipeTarget } from './reelSwipe';
import { useStudyTimer } from './Study';

const viewabilityConfig = { itemVisiblePercentThreshold: 70 };

export default function ReelsScreen({ category, onBack, preferences, preferencesReady }: { category: string; onBack: () => void; preferences: PlaybackPreferences; preferencesReady: boolean }) {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [nextUnit, setNextUnit] = useState<string | null>(null);
  const [height, setHeight] = useState(0);
  const [index, setIndex] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [requestedUnit, setRequestedUnit] = useState<string>();
  const [loadedUnit, setLoadedUnit] = useState<string>();
  const [unitBrowserOpen, setUnitBrowserOpen] = useState(false);
  const [pendingWord, setPendingWord] = useState<string>();
  const [unitNotice, setUnitNotice] = useState<string | null>(null);
  const previousUnit = useRef<string | undefined>(undefined);
  const currentUnit = reels[index]?.unit || loadedUnit;
  const { reactions, stats, toggle, refresh: refreshActions, ready: actionsReady } = useReelActions();
  const request = useRef<AbortController | null>(null);
  const busy = useRef(false);
  const list = useRef<FlatList<Reel>>(null);
  const scrollOffset = useRef(0);
  const gestureStart = useRef(0);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    if (viewableItems[0]?.index != null) setIndex(viewableItems[0].index);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    busy.current = true;
    loadReelPage(category, requestedUnit, controller.signal).then(page => {
      if (controller.signal.aborted) return;
      setReels(groupReels(page.reels)); setNextUnit(page.nextUnit); setLoadedUnit(page.unit);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Videolar yüklenemedi.');
    }).finally(() => {
      if (!controller.signal.aborted) { busy.current = false; setLoading(false); }
    });
    return () => controller.abort();
  }, [category, refresh, requestedUnit]);

  useEffect(() => {
    if (loading || !reels.length || !currentUnit) return;
    if (previousUnit.current && previousUnit.current !== currentUnit) setUnitNotice(currentUnit);
    previousUnit.current = currentUnit;
  }, [currentUnit, loading, reels.length]);

  useEffect(() => {
    if (!unitNotice) return;
    const timer = setTimeout(() => setUnitNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [unitNotice]);

  useEffect(() => {
    if (loading || !pendingWord || !reels.length || !height) return;
    const target = reels.findIndex(item => item.word.toLocaleLowerCase('tr-TR') === pendingWord.toLocaleLowerCase('tr-TR'));
    if (target < 0) return;
    const timer = setTimeout(() => {
      list.current?.scrollToOffset({ offset: target * height, animated: false });
      setIndex(target);
      setPendingWord(undefined);
    }, 0);
    return () => clearTimeout(timer);
  }, [height, loading, pendingWord, reels]);

  useEffect(() => {
    if (!actionsReady || !reels.length) return;
    void refreshActions(reels.flatMap(item => (item.variants?.length ? item.variants : [item]).map(candidate => reelActionKey(category, candidate)))).catch(() => {});
  }, [actionsReady, category, reels, refreshActions]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => subscription.remove();
  }, [onBack]);

  const loadNext = useCallback(async () => {
    if (!nextUnit || busy.current || request.current?.signal.aborted) return;
    busy.current = true; setLoadingMore(true); setError('');
    const signal = request.current?.signal;
    try {
      const page = await loadReelPage(category, nextUnit, signal);
      if (signal?.aborted) return;
      setReels(current => [...current, ...groupReels(page.reels)]);
      setNextUnit(page.nextUnit);
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : 'Sonraki ünite yüklenemedi.');
    } finally {
      if (!signal?.aborted) { busy.current = false; setLoadingMore(false); }
    }
  }, [category, nextUnit]);

  // Skip empty units while retaining a clear empty state if the category has no videos.
  useEffect(() => {
    if (!loading && !loadingMore && index >= reels.length - 2 && nextUnit && !error) void loadNext();
  }, [loading, loadingMore, reels.length, index, nextUnit, error, loadNext]);

  const retryFeed = () => {
    setReels([]); setIndex(0); setLoading(true); setError(''); setNextUnit(null);
    setRefresh(value => value + 1);
  };

  const selectUnit = (unit: string, word?: string) => {
    setUnitBrowserOpen(false);
    if (!loading && !error && unit === currentUnit && reels.length) {
      setPendingWord(word);
      return;
    }
    request.current?.abort();
    busy.current = false;
    scrollOffset.current = 0;
    setReels([]); setIndex(0); setLoading(true); setLoadingMore(false); setError(''); setNextUnit(null); setUnitNotice(null); setPendingWord(word);
    setRequestedUnit(unit);
    setRefresh(value => value + 1);
  };

  const selectWord = (unit: string, word: string) => selectUnit(unit, word);

  // PanResponder stores callbacks; their refs are only accessed during gesture events.
  // eslint-disable-next-line react-hooks/refs
  const panResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => height > 0 && reels.length > 0 && gesture.numberActiveTouches === 1 && Math.abs(gesture.dy) > 10 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.2,
    onPanResponderGrant: () => {
      gestureStart.current = Math.max(0, Math.min(reels.length - 1, Math.round(scrollOffset.current / height)));
      list.current?.scrollToOffset({ offset: gestureStart.current * height, animated: false });
    },
    onPanResponderMove: (_, gesture) => {
      const drag = Math.max(-height, Math.min(height, gesture.dy));
      const offset = Math.max(0, Math.min((reels.length - 1) * height, gestureStart.current * height - drag));
      list.current?.scrollToOffset({ offset, animated: false });
    },
    onPanResponderRelease: (_, gesture) => {
      const target = swipeTarget(gestureStart.current, reels.length, gesture.dy, gesture.vy);
      list.current?.scrollToOffset({ offset: target * height, animated: true });
    },
    onPanResponderTerminate: () => list.current?.scrollToOffset({ offset: gestureStart.current * height, animated: true }),
    onPanResponderTerminationRequest: () => false,
  }), [height, reels.length]);

  if (unitBrowserOpen) return <ReelUnitBrowser category={category} currentUnit={currentUnit} onBack={() => setUnitBrowserOpen(false)} onStartUnit={unit => selectUnit(unit)} onSelectWord={selectWord} />;

  return <View style={styles.screen}>
    <View style={styles.viewport} onLayout={event => {
      const nextHeight = event.nativeEvent.layout.height;
      if (nextHeight !== height) { scrollOffset.current = 0; setIndex(0); setHeight(nextHeight); }
    }} {...panResponder.panHandlers}>
      {loading || !preferencesReady || (loadingMore && !reels.length) ? <View style={styles.center}><ActivityIndicator size="large" color="#70D99A" /></View> : !reels.length ? <View style={styles.center}>
        <Ionicons name={error ? 'cloud-offline-outline' : 'videocam-off-outline'} size={40} color="white" />
        <Text style={styles.emptyTitle}>{error ? 'Videolar yüklenemedi' : 'Henüz video yok'}</Text>
        <Text style={styles.message}>{error || `${category.toUpperCase()} kategorisinde izlenebilir video bulunamadı.`}</Text>
        <Pressable onPress={retryFeed} accessibilityRole="button" style={styles.retry}><Text style={styles.retryText}>Tekrar dene</Text></Pressable>
      </View> : height > 0 ? <>
        <FlatList ref={list} key={height} data={reels} extraData={{ index, reactions, actionsReady, preferences }} keyExtractor={item => `${item.unit}:${item.word}:${item.id}`} scrollEnabled={false} showsVerticalScrollIndicator={false} onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={16} accessibilityActions={[{ name: 'increment', label: 'Sonraki reels' }, { name: 'decrement', label: 'Önceki reels' }]} onAccessibilityAction={event => {
          const action = event.nativeEvent.actionName;
          if (action !== 'increment' && action !== 'decrement') return;
          const target = swipeTarget(index, reels.length, action === 'increment' ? -24 : 24, 0);
          list.current?.scrollToOffset({ offset: target * height, animated: true });
        }} renderItem={({ item, index: itemIndex }) => {
           const reactionKey = (candidate: Reel) => reelActionKey(category, candidate);
           const actionStats = (candidate: Reel) => stats[reactionKey(candidate)] || { likeCount: candidate.likeCount || 0, saveCount: candidate.saveCount || 0 };
           return <ReelItem category={category} reel={item} active={index === itemIndex} height={height} preferences={preferences} liked={candidate => !!reactions[reactionKey(candidate)]?.liked} saved={candidate => !!reactions[reactionKey(candidate)]?.saved} likeCount={candidate => actionStats(candidate).likeCount} saveCount={candidate => actionStats(candidate).saveCount} actionsReady={actionsReady} onLike={candidate => { const counts = actionStats(candidate); toggle(reactionKey(candidate), 'liked', undefined, counts); }} onSave={candidate => { const counts = actionStats(candidate); toggle(reactionKey(candidate), 'saved', { id: candidate.id, word: candidate.word, turkish: candidate.turkish, type: candidate.type, category, unit: String(candidate.unit || '1'), examples: candidate.examples }, counts); }} />;
        }} getItemLayout={(_, itemIndex) => ({ length: height, offset: height * itemIndex, index: itemIndex })} onViewableItemsChanged={onViewableItemsChanged} viewabilityConfig={viewabilityConfig} windowSize={3} initialNumToRender={1} maxToRenderPerBatch={2} onEndReached={() => { if (!error) void loadNext(); }} onEndReachedThreshold={1} />
      </> : null}
    </View>
    <Pressable onPress={() => setUnitBrowserOpen(true)} style={({ pressed }) => [styles.unitButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`Üniteleri aç${currentUnit ? `, ${currentUnit}. ünitedesin` : ''}`} accessibilityState={{ expanded: unitBrowserOpen }}>
      <Ionicons name="library-outline" size={22} color="#70D99A" />
      <Text style={styles.unitButtonText}>{currentUnit ? `${currentUnit}. Ünite` : 'Üniteler'}</Text>
    </Pressable>
    {unitNotice && <View pointerEvents="none" style={styles.unitNotice} accessibilityLiveRegion="polite"><Ionicons name="checkmark-circle" size={20} color="#70D99A" /><Text style={styles.unitNoticeText}>{unitNotice}. üniteye geçtiniz</Text></View>}
  </View>;
}

function reelActionKey(category: string, reel: Reel) {
  return `${category}:${reel.unit || '1'}:${reel.word}:${reel.id}`;
}

function groupReels(items: Reel[]) {
  const grouped: Reel[] = [];
  for (const item of items) {
    const previous = grouped[grouped.length - 1];
    if (previous?.word === item.word && previous.unit === item.unit && previous.videoUrl && item.videoUrl) {
      const variants = previous.variants || [previous];
      grouped[grouped.length - 1] = { ...previous, variants: [...variants, item] };
    } else {
      grouped.push(item);
    }
  }
  return grouped;
}

function ReelItem({ category, reel, active, height, preferences, liked, saved, likeCount, saveCount, actionsReady, onLike, onSave }: { category:string; reel: Reel; active: boolean; height: number; preferences: PlaybackPreferences; liked: (candidate: Reel) => boolean; saved: (candidate: Reel) => boolean; likeCount: (candidate: Reel) => number; saveCount: (candidate: Reel) => number; actionsReady: boolean; onLike: (candidate: Reel) => void; onSave: (candidate: Reel) => void }) {
  const [flipped, setFlipped] = useState(false);
  const [width, setWidth] = useState(0);
  const variants = useMemo(() => {
    return reel.variants?.length ? reel.variants : [reel];
  }, [reel]);
  const [variantIndex, setVariantIndex] = useState(0);
  const list = useRef<FlatList<Reel>>(null);
  const scrollOffset = useRef(0);
  const gestureStart = useRef(0);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: { index?: number | null }[] }) => {
    if (viewableItems[0]?.index != null) setVariantIndex(viewableItems[0].index);
  }, []);

  // As with the vertical pager, refs are read only inside gesture callbacks.
  // eslint-disable-next-line react-hooks/refs
  const horizontalResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) =>
      width > 0 && variants.length > 1 && gesture.numberActiveTouches === 1 &&
      Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.2,
    onPanResponderGrant: () => {
      gestureStart.current = Math.max(0, Math.min(variants.length - 1, Math.round(scrollOffset.current / width)));
      list.current?.scrollToOffset({ offset: gestureStart.current * width, animated: false });
    },
    onPanResponderMove: (_, gesture) => {
      const drag = Math.max(-width, Math.min(width, gesture.dx));
      const offset = Math.max(0, Math.min((variants.length - 1) * width, gestureStart.current * width - drag));
      list.current?.scrollToOffset({ offset, animated: false });
    },
    onPanResponderRelease: (_, gesture) => {
      const target = swipeTarget(gestureStart.current, variants.length, gesture.dx, gesture.vx);
      if (target !== gestureStart.current) setFlipped(false);
      list.current?.scrollToOffset({ offset: target * width, animated: true });
    },
    onPanResponderTerminate: () => list.current?.scrollToOffset({ offset: gestureStart.current * width, animated: true }),
    onPanResponderTerminationRequest: () => false,
  }), [width, variants.length]);
  const touch = useStudyTimer({ category, unit: String(reel.unit || '1'), word: reel.word, mode: 'reading', enabled: active && flipped });

  return <View style={[styles.item, { height }]} onLayout={event => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth !== width) {
      scrollOffset.current = 0;
      setVariantIndex(0);
      setWidth(nextWidth);
    }
  }} onTouchStart={touch} {...horizontalResponder.panHandlers}>
    {width > 0 && <FlatList
      ref={list}
      key={width}
      horizontal
      data={variants}
      extraData={{ active, variantIndex, flipped, preferences, liked, saved, actionsReady }}
      keyExtractor={(item, itemIndex) => `${item.id}:${itemIndex}`}
      scrollEnabled={false}
      showsHorizontalScrollIndicator={false}
      onScroll={event => { scrollOffset.current = event.nativeEvent.contentOffset.x; }}
      scrollEventThrottle={16}
      getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
      onViewableItemsChanged={onViewableItemsChanged}
      viewabilityConfig={viewabilityConfig}
      windowSize={3}
      initialNumToRender={2}
      maxToRenderPerBatch={3}
      removeClippedSubviews={false}
      accessibilityActions={[{ name: 'increment', label: 'Kelimenin sonraki videosu' }, { name: 'decrement', label: 'Kelimenin önceki videosu' }]}
      onAccessibilityAction={event => {
        const action = event.nativeEvent.actionName;
        if (action !== 'increment' && action !== 'decrement') return;
        const target = swipeTarget(variantIndex, variants.length, action === 'increment' ? -24 : 24, 0);
        if (target !== variantIndex) setFlipped(false);
        list.current?.scrollToOffset({ offset: target * width, animated: true });
      }}
      renderItem={({ item, index: itemIndex }) => <View style={[styles.item, { width, height }]}>
        <ReelFrame category={category} reel={item} active={active && Math.abs(itemIndex - variantIndex) <= 1} playing={active && itemIndex === variantIndex} flipped={flipped && itemIndex === variantIndex} preferences={preferences} />
    <View pointerEvents="box-none" style={styles.socialActions}>
      {variants.length > 1 && <View style={styles.variantIndicator} accessibilityLabel={`Video ${itemIndex + 1} / ${variants.length}`}><Ionicons name="layers-outline" size={17} color="white" /><Text style={styles.variantCount}>{itemIndex + 1}/{variants.length}</Text></View>}
      <Pressable onPress={() => onLike(item)} disabled={!actionsReady} style={({ pressed }) => [styles.socialButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${liked(item) ? 'Beğeniyi kaldır' : 'Beğen'}, ${likeCount(item)} kişi`} accessibilityState={{ selected: liked(item), disabled: !actionsReady }}><Ionicons name={liked(item) ? 'heart' : 'heart-outline'} size={30} color={liked(item) ? '#FF607E' : 'white'} /><Text style={styles.actionCount}>{likeCount(item)} kişi</Text></Pressable>
      <Pressable onPress={() => onSave(item)} disabled={!actionsReady} style={({ pressed }) => [styles.socialButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${saved(item) ? 'Kaydı kaldır' : 'Kaydet'}, ${saveCount(item)} kişi`} accessibilityState={{ selected: saved(item), disabled: !actionsReady }}><Ionicons name={saved(item) ? 'bookmark' : 'bookmark-outline'} size={28} color={saved(item) ? '#70D99A' : 'white'} /><Text style={styles.actionCount}>{saveCount(item)} kişi</Text></Pressable>
      <Pressable onPress={() => setFlipped(value => !value)} style={({ pressed }) => [styles.socialButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={flipped ? 'Videoya dön' : 'Türkçe anlam ve örnekleri göster'} accessibilityState={{ expanded: flipped }}><Ionicons name={flipped ? 'play-circle-outline' : 'sync-outline'} size={30} color="white" /><Text style={styles.actionLabel}>{flipped ? 'Ön yüz' : 'Arka yüz'}</Text></Pressable>
    </View>
      </View>}
    />}
  </View>;
}

function ReelFrame({ category, reel, active, playing, flipped, preferences }: { category: string; reel: Reel; active: boolean; playing: boolean; flipped: boolean; preferences: PlaybackPreferences }) {
  return <>
    {active && reel.videoUrl && <ReelVideo category={category} reel={reel} suspended={flipped || !playing} preferences={preferences} />}
    {flipped ? <ScrollView style={styles.back} contentContainerStyle={styles.backContent} nestedScrollEnabled>
      <Text style={styles.backLabel}>KELİMENİN ANLAMI</Text>
      <Text style={styles.word}>{reel.word}</Text><Text style={styles.meaning}>{reel.turkish || 'Türkçe anlam henüz eklenmedi.'}</Text>
      {!!reel.type && <Text style={styles.type}>{reel.type}</Text>}
      <Text style={styles.examplesLabel}>ÖRNEK CÜMLELER</Text>
      {reel.examples?.length ? reel.examples.slice(0, 2).map((example, exampleIndex) => <View key={exampleIndex} style={styles.exampleBlock}>
        <Text style={styles.exampleNumber}>0{exampleIndex + 1}</Text><Text style={styles.example}>{example.en}</Text><Text style={styles.translation}>{example.tr}</Text>
      </View>) : <Text style={styles.message}>Örnek cümle henüz eklenmedi.</Text>}
    </ScrollView> : <>
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.85)']} style={styles.gradient} />
      {!reel.videoUrl && <View style={styles.noVideo}><Ionicons name="videocam-off-outline" size={22} color="#D5D5DE" /><Text style={styles.noVideoText}>Bu kelime için henüz video yok.</Text></View>}
      <View pointerEvents="none" style={styles.caption}><Text style={styles.word}>{reel.word}</Text></View>
    </>}
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
  unitButton: { position: 'absolute', top: 8, right: 8, zIndex: 30, elevation: 30, minHeight: 48, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 24, backgroundColor: 'rgba(18,22,38,0.9)' },
  unitButtonText: { color: 'white', fontSize: 14, fontWeight: '700' },
  unitNotice: { position: 'absolute', top: 68, left: 20, right: 20, maxWidth: 400, alignSelf: 'center', zIndex: 31, elevation: 31, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, borderRadius: 16, backgroundColor: '#1A342B' },
  unitNoticeText: { flexShrink: 1, color: 'white', fontSize: 14, fontWeight: '600' },
  viewport: { flex: 1 }, item: { backgroundColor: '#000000', overflow: 'hidden' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 16 },
  centerOverlay: { ...StyleSheet.absoluteFill, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 16 },
  emptyTitle: { color: 'white', fontSize: 23, fontWeight: '800', textAlign: 'center' },
  message: { color: '#D5D5DE', textAlign: 'center', fontSize: 15, lineHeight: 22 },
  retry: { minHeight: 48, backgroundColor: '#70D99A', paddingHorizontal: 24, borderRadius: 24, justifyContent: 'center' },
  retryText: { color: '#102C1C', fontWeight: '800' },
  settingsButton: { position: 'absolute', zIndex: 5, top: 8, right: 8, width: 48, height: 48, justifyContent: 'center', alignItems: 'center' },
  sound: { position: 'absolute', right: 16, top: 16, width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  gradient: { position: 'absolute', zIndex: 2, elevation: 2, left: 0, right: 0, bottom: 0, height: '45%' },
  caption: { position: 'absolute', zIndex: 4, elevation: 4, left: 20, right: 76, bottom: 32 },
  word: { color: 'white', fontSize: 38, fontWeight: '900' }, meaning: { color: '#70D99A', fontSize: 22, fontWeight: '700', marginTop: 4 },
  type: { color: '#D1D1DC', marginTop: 8, fontSize: 14 }, example: { color: 'white', marginTop: 16, fontSize: 17, lineHeight: 24 },
  translation: { color: '#D1D1DC', marginTop: 4, fontSize: 15, lineHeight: 22 }, source: { color: '#C8C8D3', marginTop: 16, fontSize: 12 },
  socialActions: { position: 'absolute', zIndex: 20, elevation: 20, right: 8, top: 0, bottom: 0, justifyContent: 'center', gap: 20 },
  variantIndicator: { minWidth: 52, minHeight: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  variantCount: { color: 'white', fontSize: 12, fontWeight: '800' },
  socialButton: { minWidth: 60, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4 },
  actionLabel: { color: 'white', fontSize: 12, fontWeight: '600' }, actionCount: { color: 'rgba(255,255,255,0.82)', fontSize: 10, fontWeight: '600', textAlign: 'center' }, pressed: { opacity: 0.65 },
  back: { ...StyleSheet.absoluteFill, backgroundColor: '#121626' },
  backContent: { flexGrow: 1, justifyContent: 'center', paddingVertical: 28, paddingLeft: 24, paddingRight: 86, paddingBottom: 80 },
  backLabel: { color: '#B2BACD', fontSize: 12, letterSpacing: 1.5, marginBottom: 16 },
  examplesLabel: { color: '#70D99A', fontSize: 12, letterSpacing: 1.3, marginTop: 32 },
  exampleBlock: { marginTop: 20, borderTopWidth: 1, borderTopColor: '#30374B', paddingTop: 16 },
  exampleNumber: { color: '#9DAAC4', fontSize: 12 },
  noVideo: { position: 'absolute', left: 24, right: 86, top: '38%', alignItems: 'center', gap: 12 },
  noVideoText: { color: '#C6C6D4', textAlign: 'center', fontSize: 14 },
  moreLoading: { position: 'absolute', bottom: 12, alignSelf: 'center' },
  notice: { position: 'absolute', top: 8, left: 12, right: 12, padding: 14, borderRadius: 16, backgroundColor: '#302020' },
});
