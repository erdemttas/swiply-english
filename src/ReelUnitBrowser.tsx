import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { loadReelPage, loadReelUnits, type Reel } from './api';

type UnitWord = { word: string; turkish: string; type: string };

export default function ReelUnitBrowser({ category, currentUnit, onBack, onStartUnit, onSelectWord }: {
  category: string;
  currentUnit?: string;
  onBack: () => void;
  onStartUnit: (unit: string) => void;
  onSelectWord: (unit: string, word: string) => void;
}) {
  const [units, setUnits] = useState<string[]>([]);
  const [selectedUnit, setSelectedUnit] = useState(currentUnit || '');
  const [reels, setReels] = useState<Reel[]>([]);
  const [loadingUnits, setLoadingUnits] = useState(true);
  const [loadingWords, setLoadingWords] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    loadReelUnits(category, controller.signal).then(items => {
      if (controller.signal.aborted) return;
      setUnits(items);
      setSelectedUnit(currentUnit && items.includes(currentUnit) ? currentUnit : items[0] || '');
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Üniteler yüklenemedi.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingUnits(false);
    });
    return () => controller.abort();
  }, [category, currentUnit]);

  useEffect(() => {
    if (!selectedUnit) return;
    const controller = new AbortController();
    loadReelPage(category, selectedUnit, controller.signal).then(page => {
      if (!controller.signal.aborted) setReels(page.reels);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Ünite kelimeleri yüklenemedi.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoadingWords(false);
    });
    return () => controller.abort();
  }, [category, selectedUnit]);

  const chooseUnit = (unit: string) => {
    setError('');
    setLoadingWords(true);
    setSelectedUnit(unit);
  };

  const words = useMemo<UnitWord[]>(() => {
    const seen = new Set<string>();
    return reels.flatMap(reel => {
      const word = reel.word.trim();
      const key = word.toLocaleLowerCase('tr-TR');
      if (!word || seen.has(key)) return [];
      seen.add(key);
      return [{ word, turkish: reel.turkish || 'Türkçe anlam eklenmedi', type: reel.type || '' }];
    });
  }, [reels]);

  return <SafeAreaView style={styles.screen} edges={['top', 'right', 'bottom', 'left']}>
    <View style={styles.header}>
      <Pressable onPress={onBack} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Videolara dön">
        <Ionicons name="arrow-back" size={24} color="white" />
      </Pressable>
      <View style={styles.headerCopy}>
        <Text style={styles.eyebrow}>{category.toUpperCase()} · KELİME KÜTÜPHANESİ</Text>
        <Text style={styles.title}>Üniteler</Text>
      </View>
      <View style={styles.categoryBadge} accessibilityLabel={category + ' seviyesi'}>
        <Ionicons name="library-outline" size={20} color="#70D99A" />
      </View>
    </View>

    {loadingUnits ? <View style={styles.center}><ActivityIndicator size="large" color="#70D99A" /><Text style={styles.muted}>Üniteler hazırlanıyor…</Text></View> : error && !units.length ? <View style={styles.center}><Text style={styles.error}>{error}</Text><Pressable onPress={onBack} style={styles.secondaryButton}><Text style={styles.secondaryText}>Videolara dön</Text></Pressable></View> : <FlatList
      data={words}
      keyExtractor={item => item.word}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={<>
        <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>Bir ünite seç</Text><Text style={styles.muted}>{units.length} ünite mevcut</Text></View><Ionicons name="swap-vertical-outline" size={22} color="#9DAAC4" /></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.unitRow}>
          {units.map(unit => <Pressable key={unit} onPress={() => chooseUnit(unit)} style={({ pressed }) => [styles.unitChip, selectedUnit === unit && styles.unitChipSelected, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={unit + '. üniteyi göster'} accessibilityState={{ selected: selectedUnit === unit }}><Text style={[styles.unitChipText, selectedUnit === unit && styles.unitChipTextSelected]}>{unit}</Text></Pressable>)}
        </ScrollView>
        <View style={styles.selectedCard}>
          <View style={styles.selectedIcon}><Ionicons name="albums-outline" size={28} color="#70D99A" /></View>
          <View style={styles.selectedCopy}><Text style={styles.selectedTitle}>{selectedUnit ? selectedUnit + '. Ünite' : 'Ünite seç'}</Text><Text style={styles.muted}>{loadingWords ? 'Kelimeler yükleniyor…' : words.length + ' kelime · videolu pratik'}</Text></View>
          <Pressable disabled={!selectedUnit || loadingWords} onPress={() => onStartUnit(selectedUnit)} style={({ pressed }) => [styles.startButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={selectedUnit + '. üniteye başla'}><Ionicons name="play" size={17} color="#102C1C" /><Text style={styles.startText}>Başla</Text></Pressable>
        </View>
        <View style={styles.wordsHeading}><Text style={styles.sectionTitle}>Kelimeler</Text><Text style={styles.muted}>Bir kelimeye dokunup direkt git</Text></View>
      </>}
      ListEmptyComponent={loadingWords ? <View style={styles.centerSmall}><ActivityIndicator color="#70D99A" /></View> : <Text style={styles.error}>{error || 'Bu ünitede kelime bulunamadı.'}</Text>}
      renderItem={({ item, index }) => <Pressable onPress={() => onSelectWord(selectedUnit, item.word)} style={({ pressed }) => [styles.wordRow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={item.word + ', ' + item.turkish}>
        <Text style={styles.wordIndex}>{String(index + 1).padStart(2, '0')}</Text>
        <View style={styles.wordCopy}><Text style={styles.word}>{item.word}</Text><Text style={styles.translation}>{item.turkish}{item.type ? ' · ' + item.type : ''}</Text></View>
        <Ionicons name="chevron-forward" size={21} color="#9DAAC4" />
      </Pressable>}
    />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#0B1020' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 20, gap: 12 },
  backButton: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C2235' },
  headerCopy: { flex: 1 },
  eyebrow: { color: '#70D99A', fontSize: 11, fontWeight: '800', letterSpacing: 1.1, marginBottom: 4 },
  title: { color: 'white', fontSize: 30, fontWeight: '900' },
  categoryBadge: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A342B', borderWidth: 1, borderColor: '#2E6A4B' },
  content: { paddingHorizontal: 16, paddingBottom: 32 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4, marginBottom: 12 },
  sectionTitle: { color: 'white', fontSize: 20, fontWeight: '800' },
  muted: { color: '#9DAAC4', fontSize: 13, lineHeight: 19 },
  unitRow: { gap: 8, paddingBottom: 16 },
  unitChip: { minWidth: 58, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1C2235', borderWidth: 1, borderColor: '#30374B' },
  unitChipSelected: { backgroundColor: '#70D99A', borderColor: '#70D99A' },
  unitChipText: { color: '#D5D5DE', fontSize: 15, fontWeight: '800' },
  unitChipTextSelected: { color: '#102C1C' },
  selectedCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 20, backgroundColor: '#151D31', borderWidth: 1, borderColor: '#2B3854', marginBottom: 24 },
  selectedIcon: { width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#1A342B' },
  selectedCopy: { flex: 1 },
  selectedTitle: { color: 'white', fontSize: 19, fontWeight: '800', marginBottom: 4 },
  startButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, borderRadius: 22, backgroundColor: '#70D99A' },
  startText: { color: '#102C1C', fontSize: 14, fontWeight: '900' },
  wordsHeading: { marginBottom: 10 },
  wordRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, marginBottom: 8, borderRadius: 16, backgroundColor: '#151D31', borderWidth: 1, borderColor: '#242F49' },
  wordIndex: { width: 28, color: '#70D99A', fontSize: 12, fontWeight: '800' },
  wordCopy: { flex: 1 },
  word: { color: 'white', fontSize: 17, fontWeight: '800', marginBottom: 3 },
  translation: { color: '#B2BACD', fontSize: 13 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  centerSmall: { padding: 24, alignItems: 'center' },
  error: { color: '#D5D5DE', fontSize: 15, lineHeight: 22, textAlign: 'center', padding: 16 },
  secondaryButton: { minHeight: 48, paddingHorizontal: 20, borderRadius: 24, justifyContent: 'center', backgroundColor: '#1C2235' },
  secondaryText: { color: 'white', fontWeight: '800' },
  pressed: { opacity: 0.65 },
});
