import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NavigationBar } from 'expo-navigation-bar';
import type { PlaybackPreferences } from './playbackPreferences';

export default function PlaybackSettings({ visible, preferences, onChange, onClose, saveError }: { visible: boolean; preferences: PlaybackPreferences; onChange: (patch: Partial<PlaybackPreferences>) => void; onClose: () => void; saveError: boolean }) {
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => NavigationBar.setStyle('light'), 0);
    return () => clearTimeout(timer);
  }, [visible]);
  return <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent={false}>
    <View style={styles.overlay}>
      <NavigationBar style="light" hidden={false} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Ayarları kapat" />
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.sheet}>
        <View style={styles.heading}><Text style={styles.title}>İzleme ayarları</Text><Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Ayarları kapat"><Ionicons name="close" size={26} color="white" /></Pressable></View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <Text style={styles.section}>ALTYAZI DİLİ</Text>
          {([
            ['en', 'Sadece İngilizce'], ['tr', 'Sadece Türkçe'], ['both', 'İngilizce + Türkçe'],
          ] as const).map(([value, label]) => <Option key={value} label={label} selected={preferences.subtitles === value} onPress={() => onChange({ subtitles: value })} />)}
          <Text style={styles.section}>VİDEO GÖRÜNÜMÜ</Text>
          <Option label="Tam doldurma · 9:16" detail="Yatay video yanlardan kırpılır; görüntü oranı korunarak dikey alanı doldurur." selected={preferences.layout === 'fill'} onPress={() => onChange({ layout: 'fill' })} />
          <Option label="Ortalı video · bulanık arka plan" detail="Video kesilmez. Aynı videonun bulanık kopyası üst ve alt boşlukları doldurur." selected={preferences.layout === 'blur'} onPress={() => onChange({ layout: 'blur' })} />
          {saveError && <Text style={styles.error}>Tercihler cihazda saklanamadı. Bu oturumda seçimin uygulanır.</Text>}
          <Pressable onPress={onClose} style={styles.done} accessibilityRole="button"><Text style={styles.doneText}>Tamam</Text></Pressable>
        </ScrollView>
      </SafeAreaView>
    </View>
  </Modal>;
}

function Option({ label, detail, selected, onPress }: { label: string; detail?: string; selected: boolean; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => [styles.option, selected && styles.selected, pressed && styles.pressed]} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={label}>
    <View style={styles.optionCopy}><Text style={styles.label}>{label}</Text>{detail && <Text style={styles.detail}>{detail}</Text>}</View><Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} color={selected ? '#70D99A' : '#ADB4C7'} size={24} />
  </Pressable>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.75)' },
  sheet: { maxHeight: '90%', backgroundColor: '#141827', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 12 },
  heading: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24 }, title: { flex: 1, color: 'white', fontSize: 22, fontWeight: '800' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }, content: { paddingHorizontal: 24, paddingBottom: 24 },
  section: { color: '#AFBACD', fontSize: 12, fontWeight: '700', letterSpacing: 1.2, marginTop: 24, marginBottom: 12 },
  option: { minHeight: 56, borderWidth: 1, borderColor: '#363D50', padding: 16, marginBottom: 8, borderRadius: 16, flexDirection: 'row', gap: 12, alignItems: 'center' },
  selected: { borderColor: '#70D99A', backgroundColor: '#1C302B' }, pressed: { opacity: 0.7 }, optionCopy: { flex: 1 },
  label: { color: 'white', fontSize: 16, fontWeight: '600' }, detail: { color: '#C3CBDA', fontSize: 13, lineHeight: 19, marginTop: 6 },
  done: { minHeight: 50, marginTop: 16, borderRadius: 24, backgroundColor: '#70D99A', alignItems: 'center', justifyContent: 'center' }, doneText: { color: '#123024', fontSize: 16, fontWeight: '800' },
  error: { color: '#FFB0B0', marginTop: 12, lineHeight: 20 },
});
