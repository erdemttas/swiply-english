import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { loadReelUnits } from './api';

export default function ReelUnitPicker({ category, currentUnit, onSelect, onClose }: {
  category: string;
  currentUnit?: string;
  onSelect: (unit: string) => void;
  onClose: () => void;
}) {
  const [units, setUnits] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadReelUnits(category, controller.signal).then(items => {
      if (!controller.signal.aborted) setUnits(items);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Üniteler yüklenemedi.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [category, attempt]);

  return <Modal transparent visible animationType="none" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
    <SafeAreaView style={styles.container}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityRole="button" accessibilityLabel="Ünite listesini kapat" />
      <View style={styles.sheet} accessibilityViewIsModal>
        <View style={styles.header}>
          <View style={styles.heading}>
            <Text accessibilityRole="header" style={styles.title}>Üniteler</Text>
            <Text style={styles.subtitle}>{category.toUpperCase()} · İstediğin üniteye geç</Text>
          </View>
          <Pressable onPress={onClose} style={({ pressed }) => [styles.close, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Kapat">
            <Ionicons name="close" size={24} color="white" />
          </Pressable>
        </View>
        {loading ? <View style={styles.status}><ActivityIndicator color="#70D99A" /><Text style={styles.subtitle}>Üniteler yükleniyor…</Text></View> : error ? <View style={styles.status}>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={() => { setLoading(true); setError(''); setAttempt(value => value + 1); }} style={({ pressed }) => [styles.retry, pressed && styles.pressed]} accessibilityRole="button"><Text style={styles.retryText}>Tekrar dene</Text></Pressable>
        </View> : <FlatList
          data={units}
          extraData={currentUnit}
          keyExtractor={unit => unit}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator
          ListEmptyComponent={<Text style={styles.error}>Bu kategoride henüz ünite yok.</Text>}
          renderItem={({ item }) => {
            const selected = item === currentUnit;
            return <Pressable onPress={() => onSelect(item)} accessibilityRole="button" accessibilityLabel={`${item}. ünite${selected ? ', şu an izliyorsun' : ''}`} accessibilityState={{ selected }} style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed]}>
              <View style={styles.unitIcon}><Ionicons name="albums-outline" size={22} color={selected ? '#70D99A' : 'white'} /></View>
              <View style={styles.heading}><Text style={styles.unitTitle}>{item}. Ünite</Text><Text style={styles.subtitle}>{selected ? 'Şu an izliyorsun' : 'Bu üniteye geç'}</Text></View>
              <Ionicons name={selected ? 'checkmark-circle' : 'chevron-forward'} size={24} color={selected ? '#70D99A' : '#B2BACD'} />
            </Pressable>;
          }}
        />}
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: { width: '100%', maxWidth: 560, maxHeight: '85%', alignSelf: 'center', backgroundColor: '#121626', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 24, paddingRight: 12, paddingBottom: 16 },
  heading: { flex: 1 },
  title: { color: 'white', fontSize: 24, fontWeight: '800', marginBottom: 4 },
  subtitle: { color: '#B2BACD', fontSize: 14, lineHeight: 21 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  status: { alignItems: 'center', padding: 24, gap: 16 },
  error: { color: '#D5D5DE', fontSize: 16, textAlign: 'center', padding: 16 },
  retry: { minHeight: 48, paddingHorizontal: 24, borderRadius: 24, backgroundColor: '#70D99A', justifyContent: 'center' },
  retryText: { color: '#102C1C', fontSize: 16, fontWeight: '700' },
  list: { flexGrow: 0, flexShrink: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 24, gap: 8 },
  row: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: '#30374B', backgroundColor: '#1C2235' },
  selected: { borderColor: '#70D99A', backgroundColor: '#1A342B' },
  unitIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' },
  unitTitle: { color: 'white', fontSize: 17, fontWeight: '700', marginBottom: 4 },
  pressed: { opacity: 0.65 },
});
