import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, FlatList, Image, ImageBackground, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { NavigationBar } from 'expo-navigation-bar';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import ReelsScreen from './src/ReelsScreen';
import PlaybackSettings from './src/PlaybackSettings';
import { usePlaybackPreferences } from './src/usePlaybackPreferences';
import type { PlaybackPreferences } from './src/playbackPreferences';
import { useReelActions, type SavedWord } from './src/useReelActions';
import { useProfileAvatar } from './src/useProfileAvatar';
import { profileAvatars } from './src/profileAvatars';
import AccountProvider, { accountRequest, useAccount } from './src/Account';
import { StudyProvider, useStudySummary, timeZone } from './src/Study';
import StatisticsScreen, { formatDuration } from './src/StatisticsScreen';
import { dayKey, shiftDay } from './src/studyMath';
import ReadingSection from './src/ReadingSection';
import SubscriptionCard from './src/SubscriptionCard';
import { apiUrl } from './src/api';

const colors = { ink: '#17233F', muted: '#6E7894', background: '#F5F7FF', surface: '#FFFFFF', primary: '#4F80F7', purple: '#6861E8', coral: '#FF806D', mint: '#61D9A1', yellow: '#FFD76A', line: '#E5E9F5' };
const brandAssets = { hero: require('./assets/brand/home-hero.png'), a1: require('./assets/brand/category-a1-a2.png'), b1: require('./assets/brand/category-b1-b2.png'), c1: require('./assets/brand/category-c1-c2.png') };

type Screen = 'home' | 'reels' | 'profile' | 'saved' | 'statistics';
type Category = 'a1-a2' | 'b1-b2' | 'c1-c2';

const categories: Array<{ value: Category; label: string; level: string; title: string; color: string; image: number }> = [
  { value: 'a1-a2', label: 'A1 — A2', level: 'BAŞLANGIÇ', title: 'Günlük kelimeler', color: '#DFF7EA', image: brandAssets.a1 },
  { value: 'b1-b2', label: 'B1 — B2', level: 'ORTA SEVİYE', title: 'Konuşma pratiği', color: '#DCEAFF', image: brandAssets.b1 },
  { value: 'c1-c2', label: 'C1 — C2', level: 'İLERİ SEVİYE', title: 'Akıcı İngilizce', color: '#FFE0E8', image: brandAssets.c1 },
];

export default function App() {
  const [screen, setScreen] = useState<Screen>('home');
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <SafeAreaView style={styles.safe} edges={['top', 'right', 'bottom', 'left']}>
      <StatusBar style="light" hidden={false} />
      <NavigationBar style={screen === 'reels' ? 'dark' : 'light'} hidden={false} />
      <AccountProvider><StudyProvider><AppContent screen={screen} setScreen={setScreen}/></StudyProvider></AccountProvider>
    </SafeAreaView>
  </SafeAreaProvider>;
}

function AppContent({ screen, setScreen }: { screen: Screen; setScreen: (screen: Screen) => void }) {
  const [statisticsDay,setStatisticsDay] = useState<string>();
  const [statisticsOrigin,setStatisticsOrigin] = useState<'home'|'profile'>('home');
  const openStatistics = (day?:string) => {setStatisticsDay(day);setStatisticsOrigin(screen==='profile'?'profile':'home');setScreen('statistics');};
  const [category, setCategory] = useState<Category>('a1-a2');
  const { preferences, update: updatePreferences, ready: preferencesReady, error: preferencesError } = usePlaybackPreferences();
  const { avatarSource, selectedAvatarKey, uploading: avatarUploading, error: avatarError, pickPhoto, selectAvatar } = useProfileAvatar();
  const goHome = useCallback(() => setScreen('home'), []);
  const openReels = (selected: Category = category) => { setCategory(selected); setScreen('reels'); };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (screen === 'profile' || screen === 'saved' || screen === 'statistics') {
        setScreen(screen==='statistics'?statisticsOrigin:screen==='saved'?'profile':'home');
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [screen,statisticsOrigin]);

  return <View style={{flex:1}}>
    {screen === 'home' ? <HomeScreen category={category} loading={false} error="" avatarSource={avatarSource} onStart={openReels} onOpenSettings={() => setScreen('profile')} onOpenStatistics={openStatistics} /> : screen === 'reels' ? <ReelsScreen category={category} onBack={goHome} preferences={preferences} preferencesReady={preferencesReady} /> : screen === 'profile' ? <ProfileScreen onOpenStatistics={()=>openStatistics()} onBack={goHome} onOpenSavedWords={() => setScreen('saved')} avatarSource={avatarSource} selectedAvatarKey={selectedAvatarKey} avatarUploading={avatarUploading} avatarError={avatarError} onPickPhoto={pickPhoto} onSelectAvatar={selectAvatar} preferences={preferences} preferencesReady={preferencesReady} updatePreferences={updatePreferences} preferencesError={preferencesError} /> : screen === 'saved' ? <SavedWordsScreen onBack={() => setScreen('profile')} /> : <StatisticsScreen initialDay={statisticsDay} onBack={()=>setScreen(statisticsOrigin)}/>}
  </View>;
}

function HomeScreen({ category, loading, error, avatarSource, onStart, onOpenSettings, onOpenStatistics }: { category: Category; loading: boolean; error: string; avatarSource: ImageSourcePropType; onStart: (value?: Category) => void; onOpenSettings: () => void; onOpenStatistics: (day?:string)=>void }) {
  const {session}=useAccount();
  const summary=useStudySummary();
  const [clock,setClock]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),30000);return()=>clearInterval(timer);},[]);
  const today=dayKey(clock,timeZone);
  const weekDays=Array.from({length:6},(_,i)=>{const key=shiftDay(today,i-5);return {key,date:key.slice(8),day:new Date(`${key}T12:00:00Z`).toLocaleDateString('tr-TR',{weekday:'short',timeZone:'UTC'}),active:key===today};});
  return <ScrollView contentContainerStyle={styles.homeContent} showsVerticalScrollIndicator={false}>
    <View style={styles.header}><View style={screenStyles.profilePressable}><Image source={avatarSource} style={styles.avatar} accessibilityLabel="Profil avatarı" /><View><Text style={styles.greeting}>Merhaba, {session.user.name}</Text><Text style={styles.headerSubtitle}>Birlikte öğrenelim</Text></View></View><Pressable onPress={onOpenSettings} style={({ pressed }) => [screenStyles.headerIconButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Profil ve ayarları aç"><Ionicons name="settings-outline" size={23} color={colors.ink} /></Pressable></View>

    <ImageBackground source={brandAssets.hero} style={styles.hero} imageStyle={styles.heroImage}><LinearGradient colors={['rgba(52, 112, 231, 0.96)', 'rgba(71, 108, 237, 0.78)', 'rgba(71, 108, 237, 0.1)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.7 }} style={StyleSheet.absoluteFill} /><View style={styles.heroCopy}><Text style={styles.heroKicker}>BUGÜNÜN PRATİĞİ</Text><Text style={styles.heroTitle}>Kısa videolarla{`\n`}İngilizceni geliştir.</Text><Text style={styles.heroText}>Bir video, bir kelime, gerçek bir cümle.</Text><Pressable onPress={() => onStart()} disabled={loading} style={({ pressed }) => [styles.heroButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Reels öğrenmeye başla">{loading ? <ActivityIndicator color={colors.ink} /> : <><Text style={styles.heroButtonText}>Hemen başla</Text><Ionicons name="arrow-forward" size={19} color={colors.ink} /></>}</Pressable></View><View style={styles.heroBottomShadow} /></ImageBackground>

    {error ? <View style={styles.errorBox}><Ionicons name="cloud-offline-outline" size={20} color="#B94242" /><Text style={styles.errorText}>{error}</Text></View> : null}
    <View style={styles.dateSection}><View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Bugün</Text><Text style={styles.sectionLink}>Günlük hedef</Text></View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dateRow}>{weekDays.map((item) => <Pressable key={item.key} onPress={()=>onOpenStatistics(item.key)} accessibilityRole="button" accessibilityLabel={`${item.key}: ${formatDuration(summary.dailyAll[item.key]||0)}`} style={[styles.dateCard, item.active && styles.activeDateCard]}><Text style={[styles.dateDay, item.active && styles.activeDateText]}>{item.day}</Text><Text style={[styles.dateNumber, item.active && styles.activeDateText]}>{item.date}{(summary.dailyAll[item.key]||0)>=300000?' ✓':(summary.dailyAll[item.key]||0)>0?' ·':''}</Text><View style={[styles.dateBottomShadow, item.active && styles.activeDateBottomShadow]} /></Pressable>)}</ScrollView></View>

    <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Becerilerini geliştir</Text><Text style={styles.sectionLink}>3 seviye</Text></View>
    <View style={styles.categoryGrid}>
      <CategoryCard item={categories[0]} onPress={() => onStart(categories[0].value)} />
      <View style={styles.categorySide}>
        <CategoryCard item={categories[1]} compact onPress={() => onStart(categories[1].value)} />
        <CategoryCard item={categories[2]} compact onPress={() => onStart(categories[2].value)} />
      </View>
    </View>
    <ReadingSection />
  </ScrollView>;
}

type CategoryCardData = (typeof categories)[number];

function ScreenHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  return <View style={screenStyles.screenHeader}><Pressable onPress={onBack} style={({ pressed }) => [screenStyles.backButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Ana sayfaya dön"><Ionicons name="arrow-back" size={23} color={colors.ink} /></Pressable><View style={screenStyles.screenHeaderCopy}><Text style={screenStyles.screenTitle}>{title}</Text>{subtitle ? <Text style={screenStyles.screenSubtitle}>{subtitle}</Text> : null}</View><View style={screenStyles.headerPlaceholder} /></View>;
}

function ProfileScreen({ onOpenStatistics, onBack, onOpenSavedWords, avatarSource, selectedAvatarKey, avatarUploading, avatarError, onPickPhoto, onSelectAvatar, preferences, preferencesReady, updatePreferences, preferencesError }: { onOpenStatistics:()=>void; onBack: () => void; onOpenSavedWords: () => void; avatarSource: ImageSourcePropType; selectedAvatarKey: string | null; avatarUploading: boolean; avatarError: string; onPickPhoto: () => Promise<void>; onSelectAvatar: (key: string) => Promise<void>; preferences: PlaybackPreferences; preferencesReady: boolean; updatePreferences: (patch: Partial<PlaybackPreferences>) => void; preferencesError: boolean }) {
  const {session,logout}=useAccount();
  const summary=useStudySummary();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const openLegal = (path: '/privacy' | '/terms' | '/account-delete') => { void Linking.openURL(`${apiUrl()}${path}`).catch(() => Alert.alert('Açılamadı', 'Belge şu anda açılamadı. İnternet bağlantını kontrol et.')); };
  const clearLocalUserData = async () => {
    const userId = session.user.id;
    await AsyncStorage.multiRemove([
      `swiply.reel-actions.v1.${userId}`,
      `swiply.playback-preferences.v1.${userId}`,
      `swiply.study.v1.${userId}`,
      `swiply.visit-days.v1.${userId}`,
    ]);
  };
  const subtitleLabel = preferences.subtitles === 'en' ? 'Sadece İngilizce' : preferences.subtitles === 'tr' ? 'Sadece Türkçe' : 'İngilizce + Türkçe';
  const layoutLabel = preferences.layout === 'fill' ? '9:16 · yanlardan kırpma' : 'Ortalanmış · bulanık arka plan';
  const deleteAccount = () => Alert.alert('Hesabı sil', 'Hesabın, istatistiklerin ve kayıtlı verilerin silinecek. Google Play aboneliği varsa mağaza hesabından ayrıca iptal etmen gerekir.', [
    { text: 'Vazgeç', style: 'cancel' },
    { text: 'Hesabı sil', style: 'destructive', onPress: () => { void (async () => {
      setDeleting(true);
      try { await accountRequest('/api/account/delete', session.token, { confirmation: 'DELETE' }); await clearLocalUserData().catch(() => {}); await logout(); }
      catch (error) { Alert.alert('Silinemedi', error instanceof Error ? error.message : 'Hesap şu anda silinemedi.'); }
      finally { setDeleting(false); }
    })(); } },
  ]);
  const chooseAvatar = async (key: string) => { await onSelectAvatar(key); setAvatarPickerOpen(false); };
  const choosePhoto = () => { setAvatarPickerOpen(false); setTimeout(() => void onPickPhoto(), 180); };
  return <ScrollView style={screenStyles.screen} contentContainerStyle={screenStyles.screenContent} showsVerticalScrollIndicator={false}>
    <ScreenHeader title="Profilim" onBack={onBack} />
    <View style={screenStyles.profileHero}><Pressable onPress={() => setAvatarPickerOpen(true)} disabled={avatarUploading} style={({ pressed }) => [screenStyles.avatarPicker, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Profil avatarını değiştir"><Image source={avatarSource} style={screenStyles.profileAvatar} /><View style={screenStyles.cameraBadge}><Ionicons name={avatarUploading ? 'cloud-upload-outline' : 'camera-outline'} size={17} color={colors.ink} /></View></Pressable><Text style={screenStyles.profileName}>{session.user.name}</Text><Text style={screenStyles.profileEmail}>{session.user.email}</Text>{avatarUploading ? <Text style={screenStyles.profileCaption}>Profil fotoğrafı yükleniyor…</Text> : null}{avatarError ? <Text style={screenStyles.profileError}>{avatarError}</Text> : null}</View>
    <View style={screenStyles.statsRow}><View style={screenStyles.statCard}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={screenStyles.statValue}>{summary.activeDays}</Text><Text style={screenStyles.statLabel}>Aktif gün</Text></View><View style={screenStyles.statCard}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={screenStyles.statValue}>{summary.currentStreak}</Text><Text style={screenStyles.statLabel}>Günlük seri</Text></View><View style={screenStyles.statCard}><Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={screenStyles.statValue}>{formatDuration(summary.totalMs)}</Text><Text style={screenStyles.statLabel}>Çalışma süresi</Text></View></View>
    <SubscriptionCard />
    <Text style={screenStyles.groupTitle}>Hesabım</Text>
    <View style={screenStyles.optionGroup}><Pressable onPress={onOpenSavedWords} style={({ pressed }) => [screenStyles.optionRow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Kaydedilen kelimeleri aç"><View style={[screenStyles.optionIcon, { backgroundColor: '#EAF1FF' }]}><Ionicons name="bookmark-outline" size={20} color={colors.primary} /></View><View style={screenStyles.optionCopy}><Text style={screenStyles.optionTitle}>Kaydedilen kelimeler</Text><Text style={screenStyles.optionSubtitle}>Kategori ve üniteye göre filtrele</Text></View><Ionicons name="chevron-forward" size={19} color={colors.muted} /></Pressable><View style={screenStyles.optionDivider} /><Pressable onPress={onOpenStatistics} style={({ pressed }) => [screenStyles.optionRow, pressed && styles.pressed]} accessibilityRole="button"><View style={[screenStyles.optionIcon, { backgroundColor: '#FFF0E7' }]}><Ionicons name="stats-chart-outline" size={20} color={colors.coral} /></View><View style={screenStyles.optionCopy}><Text style={screenStyles.optionTitle}>Öğrenme istatistikleri</Text><Text style={screenStyles.optionSubtitle}>Gelişimini ve serilerini takip et</Text></View><Ionicons name="chevron-forward" size={19} color={colors.muted} /></Pressable></View>
    <Text style={screenStyles.groupTitle}>Ayarlar</Text>
    <View style={screenStyles.optionGroup}><Pressable onPress={() => setSettingsOpen(true)} disabled={!preferencesReady} style={({ pressed }) => [screenStyles.optionRow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel="Altyazı ve video ayarlarını aç"><View style={[screenStyles.optionIcon, { backgroundColor: '#EAF1FF' }]}><Ionicons name="options-outline" size={20} color={colors.primary} /></View><View style={screenStyles.optionCopy}><Text style={screenStyles.optionTitle}>Altyazı ve video görünümü</Text><Text style={screenStyles.optionSubtitle}>{subtitleLabel} · {layoutLabel}</Text></View><Ionicons name="chevron-forward" size={19} color={colors.muted} /></Pressable><View style={screenStyles.optionDivider} /><View style={[screenStyles.optionRow, screenStyles.disabledOption]} accessible accessibilityState={{ disabled: true }}><View style={[screenStyles.optionIcon, { backgroundColor: '#E8F8EF' }]}><Ionicons name="notifications-outline" size={20} color="#3E9163" /></View><View style={screenStyles.optionCopy}><Text style={screenStyles.optionTitle}>Bildirimler</Text><Text style={screenStyles.optionSubtitle}>Günlük pratik hatırlatıcıları</Text></View><View style={screenStyles.comingSoonBadge}><Text style={screenStyles.comingSoonText}>Çok yakında</Text></View></View></View>
    <Text style={screenStyles.groupTitle}>Yasal ve gizlilik</Text>
    <View style={screenStyles.optionGroup}>
      <LegalRow icon="shield-checkmark-outline" title="Gizlilik Politikası" subtitle="Verilerinin nasıl işlendiğini gör" onPress={() => openLegal('/privacy')} />
      <View style={screenStyles.optionDivider} />
      <LegalRow icon="document-text-outline" title="Kullanım Koşulları" subtitle="Uygulama kullanım şartları" onPress={() => openLegal('/terms')} />
      <View style={screenStyles.optionDivider} />
      <LegalRow icon="trash-outline" title="Hesap ve veri silme" subtitle="Silme talebi ve açıklamalar" onPress={() => openLegal('/account-delete')} />
    </View>
    <Pressable onPress={()=>void logout()} accessibilityRole="button" accessibilityLabel="Hesaptan çıkış yap" style={({ pressed }) => [screenStyles.logoutButton, pressed && styles.pressed]}><Ionicons name="log-out-outline" color={colors.primary} size={20}/><Text style={screenStyles.logoutButtonText}>Hesaptan çıkış yap</Text></Pressable>
    <Text style={screenStyles.dangerLabel}>KALICI İŞLEM</Text>
    <Pressable onPress={deleteAccount} disabled={deleting} accessibilityRole="button" style={({ pressed }) => [screenStyles.deleteAccount, pressed && styles.pressed, deleting && { opacity: 0.55 }]}><Ionicons name="trash-outline" color="#B94242" size={19}/><Text style={screenStyles.deleteAccountText}>{deleting ? 'Hesap siliniyor…' : 'Hesabımı ve verilerimi sil'}</Text></Pressable>
    <AvatarPickerModal visible={avatarPickerOpen} selectedKey={selectedAvatarKey} uploading={avatarUploading} onClose={() => setAvatarPickerOpen(false)} onSelectAvatar={chooseAvatar} onPickPhoto={choosePhoto} />
    <PlaybackSettings visible={settingsOpen} preferences={preferences} onChange={updatePreferences} onClose={() => setSettingsOpen(false)} saveError={preferencesError} />
  </ScrollView>;
}

function AvatarPickerModal({ visible, selectedKey, uploading, onClose, onSelectAvatar, onPickPhoto }: { visible: boolean; selectedKey: string | null; uploading: boolean; onClose: () => void; onSelectAvatar: (key: string) => Promise<void>; onPickPhoto: () => void }) {
  useEffect(() => {
    if (!visible) return;
    const timer = setTimeout(() => NavigationBar.setStyle('light'), 0);
    return () => clearTimeout(timer);
  }, [visible]);
  return <Modal visible={visible} animationType="slide" transparent statusBarTranslucent navigationBarTranslucent={false} onShow={() => NavigationBar.setStyle('light')} onRequestClose={onClose}>
    <View style={screenStyles.avatarModalBackdrop}>
      <NavigationBar style="light" hidden={false} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Avatar seçimini kapat" />
      <SafeAreaView edges={['bottom']} style={screenStyles.avatarModalCard}>
        <View style={screenStyles.avatarModalHeader}><Pressable onPress={onClose} style={screenStyles.avatarModalClose} accessibilityRole="button" accessibilityLabel="Avatar seçimini kapat"><Ionicons name="close" size={23} color={colors.ink} /></Pressable></View>
        <FlatList style={screenStyles.avatarList} data={profileAvatars} horizontal pagingEnabled snapToInterval={282} disableIntervalMomentum decelerationRate="fast" showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.avatarCarousel} initialNumToRender={1} maxToRenderPerBatch={2} windowSize={3} renderItem={({ item: avatar }) => <Pressable onPress={() => void onSelectAvatar(avatar.key)} style={({ pressed }) => [screenStyles.avatarOption, avatar.key === selectedKey && screenStyles.selectedAvatarOption, pressed && styles.pressed]} accessibilityRole="button" accessibilityState={{ selected: avatar.key === selectedKey }} accessibilityLabel={avatar.label + ' avatarını seç'}><Image source={avatar.source} resizeMethod="resize" resizeMode="cover" style={screenStyles.avatarOptionImage} />{avatar.key === selectedKey ? <View style={screenStyles.avatarSelectedBadge}><Ionicons name="checkmark" size={14} color="#FFFFFF" /></View> : null}</Pressable>} keyExtractor={avatar => avatar.key} getItemLayout={(_, index) => ({ length: 282, offset: 282 * index, index })} />
        <Pressable onPress={onPickPhoto} disabled={uploading} style={({ pressed }) => [screenStyles.photoUploadButton, pressed && styles.pressed, uploading && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Kendi fotoğrafını yükle"><Ionicons name={uploading ? 'cloud-upload-outline' : 'image-outline'} size={20} color={colors.ink} /><Text style={screenStyles.photoUploadText}>{uploading ? 'Fotoğraf yükleniyor…' : 'Kendi fotoğrafımı yükle'}</Text></Pressable>
      </SafeAreaView>
    </View>
  </Modal>;
}

function LegalRow({ icon, title, subtitle, onPress }: { icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string; onPress: () => void }) {
  return <Pressable onPress={onPress} style={({ pressed }) => [screenStyles.optionRow, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${title} sayfasını aç`}><View style={[screenStyles.optionIcon, { backgroundColor: '#F0EEFF' }]}><Ionicons name={icon} size={20} color={colors.purple} /></View><View style={screenStyles.optionCopy}><Text style={screenStyles.optionTitle}>{title}</Text><Text style={screenStyles.optionSubtitle}>{subtitle}</Text></View><Ionicons name="chevron-forward" size={19} color={colors.muted} /></Pressable>;
}

function SavedWordsScreen({ onBack }: { onBack: () => void }) {
  const { savedWords, ready } = useReelActions();
  const [categoryFilter, setCategoryFilter] = useState<Category | 'all'>('all');
  const [unitFilter, setUnitFilter] = useState('all');
  const units = useMemo(() => Array.from(new Set(savedWords.filter(item => categoryFilter === 'all' || item.category === categoryFilter).map(item => item.unit))).sort((a, b) => Number(a) - Number(b)), [savedWords, categoryFilter]);
  const filteredWords = useMemo(() => savedWords.filter(item => (categoryFilter === 'all' || item.category === categoryFilter) && (unitFilter === 'all' || item.unit === unitFilter)), [savedWords, categoryFilter, unitFilter]);
  return <ScrollView style={screenStyles.screen} contentContainerStyle={screenStyles.screenContent} showsVerticalScrollIndicator={false}>
    <ScreenHeader title="Kaydedilen kelimeler" subtitle="Tekrar etmek istediğin kelimeler" onBack={onBack} />
    <Text style={screenStyles.filterLabel}>KATEGORİ</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.filterRow}>{[['all', 'Tümü'], ['a1-a2', 'A1 — A2'], ['b1-b2', 'B1 — B2'], ['c1-c2', 'C1 — C2']].map(([value, label]) => <Pressable key={value} onPress={() => { setCategoryFilter(value as Category | 'all'); setUnitFilter('all'); }} style={[screenStyles.filterChip, categoryFilter === value && screenStyles.activeFilterChip]} accessibilityRole="button"><Text style={[screenStyles.filterText, categoryFilter === value && screenStyles.activeFilterText]}>{label}</Text></Pressable>)}</ScrollView>
    <Text style={screenStyles.filterLabel}>ÜNİTE</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={screenStyles.filterRow}><Pressable onPress={() => setUnitFilter('all')} style={[screenStyles.filterChip, unitFilter === 'all' && screenStyles.activeFilterChip]} accessibilityRole="button"><Text style={[screenStyles.filterText, unitFilter === 'all' && screenStyles.activeFilterText]}>Tümü</Text></Pressable>{units.map(unit => <Pressable key={unit} onPress={() => setUnitFilter(unit)} style={[screenStyles.filterChip, unitFilter === unit && screenStyles.activeFilterChip]} accessibilityRole="button"><Text style={[screenStyles.filterText, unitFilter === unit && screenStyles.activeFilterText]}>Ünite {unit}</Text></Pressable>)}</ScrollView>
    {!ready ? <View style={screenStyles.savedEmpty}><ActivityIndicator color={colors.primary} /><Text style={screenStyles.emptySavedText}>Kayıtların yükleniyor…</Text></View> : filteredWords.length ? <View style={screenStyles.savedList}>{filteredWords.map(item => <SavedWordCard key={item.key} item={item} />)}</View> : <View style={screenStyles.savedEmpty}><Ionicons name="bookmark-outline" size={38} color={colors.primary} /><Text style={screenStyles.emptySavedTitle}>Henüz kayıtlı kelime yok</Text><Text style={screenStyles.emptySavedText}>Reels ekranında bir kelimeyi kaydettiğinde burada görünecek.</Text></View>}
  </ScrollView>;
}

function SavedWordCard({ item }: { item: SavedWord & { key: string } }) {
  return <View style={screenStyles.savedWordCard}><View style={screenStyles.savedWordHeader}><Text style={screenStyles.savedWord}>{item.word}</Text><View style={screenStyles.savedMeta}><Text style={screenStyles.savedMetaText}>{item.category.toUpperCase()}</Text><Text style={screenStyles.savedMetaText}>Ünite {item.unit}</Text></View></View><Text style={screenStyles.savedTurkish}>{item.turkish || 'Türkçe anlam eklenmedi.'}</Text>{item.examples?.[0] ? <Text style={screenStyles.savedExample}>{item.examples[0].en}</Text> : null}</View>;
}

function CategoryCard({ item, compact = false, onPress }: { item: CategoryCardData; compact?: boolean; onPress: () => void }) {
  const shadowColor = item.value === 'a1-a2' ? '#F19A47' : item.value === 'b1-b2' ? '#4D8CF8' : '#F26B91';
  return <Pressable onPress={onPress} style={({ pressed }) => [styles.categoryCard, compact ? styles.compactCategoryCard : styles.primaryCategoryCard, { backgroundColor: item.color }, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={`${item.label} seviyesini aç`}>
    <View style={[styles.categoryCopy, compact && styles.compactCategoryCopy]}><Text style={styles.categoryLevel}>{item.level}</Text><Text style={[styles.categoryLabel, compact && styles.compactCategoryLabel]}>{item.label}</Text><Text style={[styles.categoryTitle, compact && styles.compactCategoryTitle]}>{item.title}</Text><View style={styles.categoryCount}><Text style={styles.categoryCountText}>20 kelime</Text><Ionicons name="arrow-forward" size={14} color={colors.ink} /></View></View>
    <Image source={item.image} style={[styles.categoryImage, compact ? styles.compactCategoryImage : styles.primaryCategoryImage]} resizeMode="contain" accessibilityIgnoresInvertColors />
    <View style={[styles.categoryBottomShadow, { backgroundColor: shadowColor }]} />
  </Pressable>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#000000' }, homeContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 34, backgroundColor: colors.background }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }, profileRow: { flexDirection: 'row', alignItems: 'center', gap: 11 }, avatar: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#DDE8FF' }, greeting: { color: colors.ink, fontSize: 16, fontWeight: '900' }, headerSubtitle: { color: colors.muted, fontSize: 13, marginTop: 3 }, streak: { minWidth: 55, minHeight: 44, paddingHorizontal: 13, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }, streakText: { color: colors.ink, fontSize: 17, fontWeight: '900' }, hero: { height: 268, borderRadius: 28, overflow: 'hidden', marginBottom: 26, backgroundColor: colors.primary }, heroImage: { borderRadius: 28, resizeMode: 'cover' }, heroCopy: { flex: 1, width: '68%', padding: 22, justifyContent: 'center' }, heroKicker: { color: '#DDE9FF', fontSize: 11, fontWeight: '900', letterSpacing: 1.1 }, heroTitle: { color: '#FFFFFF', fontSize: 29, lineHeight: 32, fontWeight: '900', marginTop: 8, letterSpacing: -0.6 }, heroText: { color: '#EAF1FF', fontSize: 13, lineHeight: 18, marginTop: 10, marginBottom: 16 }, heroButton: { alignSelf: 'flex-start', minHeight: 48, paddingHorizontal: 16, borderRadius: 15, backgroundColor: colors.mint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }, heroButtonText: { color: colors.ink, fontSize: 14, fontWeight: '900' }, heroBottomShadow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 7, backgroundColor: '#315EC4' }, pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] }, errorBox: { borderRadius: 16, borderWidth: 1, borderColor: '#F1B7B7', backgroundColor: '#FFF2F2', padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center', marginBottom: 22 }, errorText: { color: '#8B3333', flex: 1, lineHeight: 19 }, dateSection: { marginBottom: 24 }, sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }, sectionTitle: { color: colors.ink, fontSize: 20, fontWeight: '900' }, sectionLink: { color: colors.primary, fontSize: 12, fontWeight: '900' }, dateRow: { gap: 8 }, dateCard: { width: 52, height: 70, borderRadius: 16, borderWidth: 1, borderColor: '#B9C3D8', backgroundColor: 'rgba(255,255,255,0.65)', alignItems: 'center', justifyContent: 'center', gap: 4, position: 'relative', overflow: 'hidden' }, activeDateCard: { backgroundColor: colors.primary, borderColor: colors.primary, shadowColor: colors.primary, shadowOpacity: 0.24, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 }, dateBottomShadow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, backgroundColor: '#AEBBD1' }, activeDateBottomShadow: { backgroundColor: '#2C5DCF' }, dateDay: { color: colors.muted, fontSize: 11, fontWeight: '700' }, dateNumber: { color: colors.ink, fontSize: 17, fontWeight: '900' }, activeDateText: { color: '#FFFFFF' }, categoryGrid: { flexDirection: 'row', alignItems: 'stretch', gap: 12, marginBottom: 10 }, categorySide: { flex: 1, gap: 12 }, categoryCard: { borderRadius: 24, overflow: 'hidden', padding: 16, position: 'relative' }, primaryCategoryCard: { flex: 1, minHeight: 274 }, compactCategoryCard: { flex: 1, minHeight: 131, padding: 14 }, categoryCopy: { width: 148, zIndex: 2 }, compactCategoryCopy: { width: 130 }, categoryLevel: { color: '#42635E', fontSize: 9, fontWeight: '900', letterSpacing: 0.7 }, categoryLabel: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 7 }, compactCategoryLabel: { fontSize: 16, marginTop: 4 }, categoryTitle: { color: colors.ink, fontSize: 13, lineHeight: 17, marginTop: 4 }, compactCategoryTitle: { fontSize: 11, lineHeight: 14, marginTop: 2 }, categoryCount: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 13 }, categoryCountText: { color: colors.ink, fontSize: 11, fontWeight: '900' }, categoryImage: { position: 'absolute', right: -12, bottom: -14 }, primaryCategoryImage: { width: 163, height: 163 }, compactCategoryImage: { width: 92, height: 92, right: -5, bottom: -7 }, categoryBottomShadow: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
});

const screenStyles = StyleSheet.create({
  profilePressable: { flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 50 },
  headerIconButton: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  screen: { flex: 1, backgroundColor: colors.background },
  screenContent: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 34 },
  screenHeader: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 },
  backButton: { width: 46, height: 46, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  screenHeaderCopy: { flex: 1, paddingHorizontal: 14 },
  screenTitle: { color: colors.ink, fontSize: 25, fontWeight: '900' },
  screenSubtitle: { color: colors.muted, fontSize: 12, marginTop: 3 },
  headerPlaceholder: { width: 46, height: 46 },
  profileHero: { alignItems: 'center', paddingVertical: 12, marginBottom: 22 },
  avatarPicker: { position: 'relative' },
  profileAvatar: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#DDE8FF', borderWidth: 5, borderColor: '#FFFFFF' },
  cameraBadge: { position: 'absolute', right: 0, bottom: 2, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: colors.background },
  profileName: { color: colors.ink, fontSize: 25, fontWeight: '900', marginTop: 12 },
  profileEmail: { color: colors.muted, fontSize: 13, marginTop: 4 },
  profileCaption: { color: colors.muted, fontSize: 12, marginTop: 4 },
  profileError: { color: '#B94242', textAlign: 'center', fontSize: 12, marginTop: 7 },
  statsRow: { flexDirection: 'row', gap: 9, marginBottom: 28 },
  statCard: { flex: 1, minWidth: 0, minHeight: 90, paddingHorizontal: 4, paddingVertical: 13, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  statValue: { width: '100%', flexShrink: 1, color: colors.primary, fontSize: 23, fontWeight: '900', textAlign: 'center' },
  statLabel: { color: colors.muted, fontSize: 10, lineHeight: 14, textAlign: 'center', marginTop: 5 },
  groupTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', marginBottom: 11 },
  optionGroup: { backgroundColor: '#FFFFFF', borderRadius: 20, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 14, marginBottom: 26 },
  optionRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 11 },
  optionDivider: { height: 1, backgroundColor: '#EEF0F7', marginLeft: 58 },
  optionIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  optionCopy: { flex: 1 },
  avatarModalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(16, 25, 52, 0.48)' },
  avatarModalCard: { maxHeight: '88%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 22 },
  avatarModalHeader: { height: 44, alignItems: 'flex-end', marginBottom: 10 },
  avatarModalClose: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' },
  avatarList: { height: 270 },
  avatarCarousel: { paddingBottom: 16, paddingHorizontal: 5, gap: 12 },
  avatarOption: { width: 270, height: 270, borderRadius: 28, borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', padding: 14 },
  selectedAvatarOption: { borderColor: colors.primary, backgroundColor: '#F0F5FF' },
  avatarOptionImage: { width: 240, height: 240, borderRadius: 24 },
  avatarSelectedBadge: { position: 'absolute', right: 22, bottom: 22, width: 30, height: 30, borderRadius: 15, backgroundColor: colors.primary, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  photoUploadButton: { minHeight: 52, borderRadius: 16, backgroundColor: colors.mint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  photoUploadText: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  disabledOption: { opacity: 0.72 },
  comingSoonBadge: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: '#F0F2F8' },
  comingSoonText: { color: colors.muted, fontSize: 10, fontWeight: '900' },
  logoutButton: { minHeight: 52, marginTop: 2, marginBottom: 22, borderRadius: 16, borderWidth: 1, borderColor: '#C8D9FF', backgroundColor: '#F0F5FF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9 },
  logoutButtonText: { color: colors.primary, fontSize: 14, fontWeight: '900' },
  dangerLabel: { color: '#B94242', fontSize: 11, fontWeight: '900', letterSpacing: 0.8, marginBottom: 8 },
  optionTitle: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  optionSubtitle: { color: colors.muted, fontSize: 12, marginTop: 3 },
  deleteAccount: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 0, marginBottom: 8, borderRadius: 16, borderWidth: 1, borderColor: '#F0C7C7', backgroundColor: '#FFF6F6' },
  deleteAccountText: { color: '#B94242', fontSize: 13, fontWeight: '800' },
  filterLabel: { color: colors.muted, fontSize: 11, fontWeight: '900', letterSpacing: 1, marginTop: 4, marginBottom: 10 },
  filterRow: { gap: 8, paddingBottom: 20 },
  filterChip: { minHeight: 42, paddingHorizontal: 14, borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  activeFilterChip: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterText: { color: colors.muted, fontSize: 12, fontWeight: '800' },
  activeFilterText: { color: '#FFFFFF' },
  savedList: { gap: 10, paddingBottom: 24 },
  savedWordCard: { padding: 16, borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line },
  savedWordHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  savedWord: { color: colors.ink, fontSize: 21, fontWeight: '900' },
  savedMeta: { flexDirection: 'row', gap: 6 },
  savedMetaText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  savedTurkish: { color: colors.coral, fontSize: 15, fontWeight: '800', marginTop: 6 },
  savedExample: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 8 },
  savedEmpty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 60, paddingHorizontal: 24 },
  emptySavedTitle: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 14 },
  emptySavedText: { color: colors.muted, textAlign: 'center', fontSize: 13, lineHeight: 20, marginTop: 7 },
});
