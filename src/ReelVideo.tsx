import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { applicationId } from 'expo-application';
import { WebView } from 'react-native-webview';
import type { Reel } from './api';
import { reelPlayerHtml } from './reelPlayerHtml';
import { captionAtTime, captionLines, normalizeCaptions, type CaptionCue } from './captions';
import { fitVideoFrame, type PlaybackPreferences } from './playbackPreferences';
import { useStudyTimer } from './Study';

export default function ReelVideo({ category, reel, suspended, preferences }: { category: string; reel: Reel; suspended: boolean; preferences: PlaybackPreferences }) {
  const web = useRef<WebView<object>>(null);
  const [playing, setPlaying] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [ready, setReady] = useState(false);
  const [time, setTime] = useState(0);
  const [captionData, setCaptionData] = useState<{ url: string; cues: CaptionCue[] }>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const active = !suspended && foreground;
  const initialActive = useRef(active).current;
  const origin = `https://${applicationId || 'host.exp.exponent'}`;
  const start = Math.max(0, Number(reel.start) || 0);
  const end = Number(reel.end) > start ? Number(reel.end) : undefined;
  const html = useMemo(() => reelPlayerHtml(reel.youtubeVideoId || '', start, end, origin, preferences.layout, initialActive), [reel.youtubeVideoId, start, end, origin, preferences.layout, initialActive]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    web.current?.injectJavaScript(`window.setPlayback&&window.setPlayback(${JSON.stringify(active)});true;`);
  }, [active]);
  useEffect(() => {
    if (ready || error) return;
    const timer = setTimeout(() => setError('YouTube bağlantısı zaman aşımına uğradı.'), 20000);
    return () => clearTimeout(timer);
  }, [ready, error, attempt]);
  useEffect(() => {
    const url = reel.captionsUrl;
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    fetch(url, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Captions unavailable');
      return response.json();
    }).then(data => {
      if (!controller.signal.aborted) setCaptionData({ url, cues: normalizeCaptions(data) });
    }).catch(() => {}).finally(() => clearTimeout(timer));
    return () => { controller.abort(); clearTimeout(timer); };
  }, [reel.captionsUrl]);
  useStudyTimer({ category, unit: String(reel.unit || '1'), word: reel.word, mode: 'video', enabled: active && playing && !error });
  const frame = fitVideoFrame(size.width, size.height, 9, 16);
  const cues = captionData?.url === reel.captionsUrl ? captionData.cues : [];
  const cue = time >= start && (!end || time < end) ? captionAtTime(cues, Math.max(0, time - (reel.captionOffset ?? start))) : undefined;
  const lines = captionLines(cue, preferences.subtitles);

  return <>
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={event => setSize(event.nativeEvent.layout)} />
    {frame.width > 0 && <View style={[styles.player, frame]}>
      {error ? <View style={styles.error}>
        <Text style={styles.text}>{error}</Text>
        <Pressable accessibilityRole="button" onPress={() => { setError(''); setReady(false); setPlaying(false); setAttempt(n => n + 1); }} style={styles.button}><Text style={styles.text}>Tekrar dene</Text></Pressable>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`https://www.youtube.com/watch?v=${reel.youtubeVideoId}&t=${Math.floor(start)}s`)} style={styles.button}><Text style={styles.text}>YouTube’da aç</Text></Pressable>
      </View> : <WebView<object> key={`${attempt}:${preferences.layout}`} ref={web} source={{ html, baseUrl: origin }} originWhitelist={['https://*']} javaScriptEnabled allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} scrollEnabled={false} pointerEvents="none" style={styles.web}
        onError={() => { setPlaying(false); setError('YouTube bağlantısı kurulamadı.'); }}
        onMessage={event => {
          try {
            const data = JSON.parse(event.nativeEvent.data);
            if (data.type === 'ready') { setReady(true); web.current?.injectJavaScript(`window.setPlayback&&window.setPlayback(${JSON.stringify(active)});true;`); }
            if (data.type === 'state') setPlaying(data.playing === true);
            if (data.type === 'time' && Number.isFinite(data.seconds)) setTime(data.seconds);
            if (data.type === 'error') { setPlaying(false); setError('Video silinmiş, kısıtlanmış veya uygulamada oynatmaya kapalı olabilir.'); }
          } catch { /* Ignore unrelated WebView messages. */ }
        }} />}
      {active && !error && (!ready || !playing) && <View pointerEvents="none" style={styles.loading}><ActivityIndicator size="large" color="#70D99A" /></View>}
    </View>}
      {active && !error && (lines.english || lines.turkish) ? <View pointerEvents="none" style={styles.subtitles}>
        {!!lines.english && <Text style={styles.english}>{cue?.words.length ? cue.words.map((word, index) => <Text key={`${index}:${word.text}`} style={word.target ? styles.target : undefined}>{index > 0 ? ' ' : ''}{word.text}</Text>) : lines.english}</Text>}
        {!!lines.turkish && <Text style={styles.turkish}>{lines.turkish}</Text>}
      </View> : null}
  </>;
}

const styles = StyleSheet.create({
  player: { position: 'absolute', zIndex: 0, elevation: 0, backgroundColor: '#000', overflow: 'hidden' },
  web: { flex: 1, zIndex: 0, backgroundColor: '#000' },
  loading: { ...StyleSheet.absoluteFill, zIndex: 2, alignItems: 'center', justifyContent: 'center' },
  error: { flex: 1, padding: 12, justifyContent: 'center', gap: 8 },
  text: { color: '#FFF', textAlign: 'center', fontSize: 16 },
  button: { minHeight: 48, justifyContent: 'center', backgroundColor: '#26364B', borderRadius: 12, paddingHorizontal: 12 },
  // Keep subtitles above the reel gradient and the target-word caption.
  subtitles: { position: 'absolute', zIndex: 6, elevation: 6, left: 16, right: 16, bottom: 120, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.8)', gap: 6 },
  english: { color: 'white', textAlign: 'center', fontSize: 20, fontWeight: '700', lineHeight: 28 },
  turkish: { color: '#A9EDC1', textAlign: 'center', fontSize: 18, fontWeight: '600', lineHeight: 25 }, target: { color: '#FFD400' },
});
