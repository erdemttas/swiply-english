import { createContext, useCallback, useContext, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UserRound } from 'lucide-react-native';
import { apiUrl } from './api';
import { GoogleOneTapSignIn, isCancelledResponse, isSuccessResponse } from 'react-native-nitro-google-signin';
import { Path, Svg } from 'react-native-svg';

export type AccountUser = { id: string; name: string; email: string; avatar_url: string | null };
type Session = { token: string; user: AccountUser };
type AuthMode = 'login' | 'register' | 'forgot' | 'verify' | 'reset';
type AuthIcon = ComponentType<{ color?: string; size?: number; strokeWidth?: number }>;
const key = 'swiply.account.v1';
const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || '';

export async function accountRequest(path: string, token?: string, body?: unknown) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${apiUrl()}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || 'İşlem tamamlanamadı.'), { status: response.status });
    return result;
  } finally {
    clearTimeout(timeout);
  }
}

const AccountContext = createContext<{ session: Session; logout: () => Promise<void>; updateUser: (user: AccountUser) => Promise<void> } | null>(null);
export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error('Hesap gerekli.');
  return account;
}

export default function AccountProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (Platform.OS === 'web' || !googleWebClientId) return;
    try {
      GoogleOneTapSignIn.configure({ webClientId: googleWebClientId, offlineAccess: false });
    } catch {
      // Native Google configuration is supplied by the dev/release build.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    SecureStore.getItemAsync(key)
      .then(async raw => {
        if (!raw) return;
        const cached = JSON.parse(raw) as Session;
        if (!cached.token || !cached.user?.id) return;
        try {
          const result = await accountRequest('/api/auth/me', cached.token);
          if (alive) setSession({ ...cached, user: result.user });
        } catch (e) {
          if ((e as { status?: number }).status === 401) await SecureStore.deleteItemAsync(key);
          else if (alive) setSession(cached);
        }
      })
      .catch(() => {
        if (alive) setError('Oturum okunamadı. Tekrar giriş yap.');
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const accept = async (next: Session) => {
    await SecureStore.setItemAsync(key, JSON.stringify(next));
    setSession(next);
  };

  if (!ready) return <View style={s.loading}><ActivityIndicator color={colors.primary} /><Text style={s.loadingText}>Hesabın açılıyor…</Text></View>;
  if (!session) return <AuthForm onSuccess={accept} initialError={error} />;

  return (
    <AccountContext.Provider
      value={{
        session,
        logout: async () => {
          await SecureStore.deleteItemAsync(key);
          setSession(null);
          void accountRequest('/api/auth/logout', session.token, {}).catch(() => {});
        },
        updateUser: async user => accept({ ...session, user }),
      }}
    >
      <View key={session.user.id} style={{ flex: 1 }}>{children}</View>
    </AccountContext.Provider>
  );
}

function AuthForm({ onSuccess, initialError }: { onSuccess: (session: Session) => Promise<void>; initialError: string }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [forgotSent, setForgotSent] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetDone, setResetDone] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [consentRequired, setConsentRequired] = useState(false);

  const openLegal = useCallback((path: '/terms' | '/privacy') => {
    void Linking.openURL(`${apiUrl()}${path}`).catch(() => setError('Belge açılamadı. İnternet bağlantını kontrol et.'));
  }, []);

  const switchMode = useCallback((next: AuthMode) => {
    setMode(next);
    setError('');
    setForgotSent(false);
    setShowPassword(false);
    setResetDone(false);
    setConsentRequired(false);
    if (next !== 'reset' && next !== 'verify') {
      setResetToken('');
      setNewPassword('');
      setConfirmPassword('');
    }
  }, []);

  const goBack = useCallback(() => {
    if (mode === 'reset') {
      setMode('verify');
      setError('');
      setResetDone(false);
      setNewPassword('');
      setConfirmPassword('');
      return;
    }
    if (mode === 'verify') {
      setMode('forgot');
      setResetToken('');
      setError('');
      return;
    }
    switchMode('login');
  }, [mode, switchMode]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (mode === 'login') return false;
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [goBack, mode]);

  const submit = async () => {
    if (mode === 'register' && (!acceptTerms || !acceptPrivacy)) {
      setError('Devam etmek için Kullanım Koşulları ve Gizlilik Politikası onaylarını vermelisin.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSuccess(await accountRequest(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, undefined, { email, password, name: `${firstName} ${lastName}`.trim(), acceptTerms, acceptPrivacy }));
    } catch (e) {
      if ((e as { status?: number }).status === 428) setConsentRequired(true);
      setError(e instanceof Error ? e.message : 'Bağlantı kurulamadı.');
    } finally {
      setBusy(false);
    }
  };

  const submitGoogle = async () => {
    if ((mode === 'register' || consentRequired) && (!acceptTerms || !acceptPrivacy)) {
      setError('Google ile devam etmek için Kullanım Koşulları ve Gizlilik Politikası onaylarını vermelisin.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (!googleWebClientId) throw new Error('Google giriş ayarı henüz tamamlanmadı.');
      await GoogleOneTapSignIn.checkPlayServices();
      const response = await GoogleOneTapSignIn.presentExplicitSignIn();
      if (isCancelledResponse(response)) return;
      if (!isSuccessResponse(response) || !response.data.idToken) throw new Error('Google girişi tamamlanamadı.');
      await onSuccess(await accountRequest('/api/auth/google', undefined, { idToken: response.data.idToken, acceptTerms, acceptPrivacy }));
    } catch (e) {
      if ((e as { status?: number }).status === 428) setConsentRequired(true);
      setError(e instanceof Error ? e.message : 'Google ile giriş yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError('Geçerli bir e-posta adresi gir.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await accountRequest('/api/auth/forgot-password', undefined, { email: normalizedEmail });
      setForgotSent(false);
      setResetToken('');
      setMode('verify');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sıfırlama bağlantısı gönderilemedi.');
    } finally {
      setBusy(false);
    }
  };

  const submitVerifyCode = async () => {
    if (!/^\d{6}$/.test(resetToken)) {
      setError('Maildeki 6 haneli kodu gir.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await accountRequest('/api/auth/verify-reset-code', undefined, { token: resetToken });
      setMode('reset');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kod doğrulanamadı.');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    if (!/^\d{6}$/.test(resetToken)) {
      setError('Maildeki 6 haneli kodu gir.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Yeni şifren en az 6 karakter olmalı.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Şifreler birbiriyle eşleşmiyor.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await accountRequest('/api/auth/reset-password', undefined, { token: resetToken, password: newPassword });
      setResetDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Şifre yenilenemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={s.headerRow}>
            {mode !== 'login' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Geri dön" onPress={goBack} hitSlop={10} style={({ pressed }) => [s.backButton, pressed && s.pressed]}>
                <ArrowLeft size={20} color={colors.ink} strokeWidth={2.2} />
              </Pressable>
            ) : <View style={s.backButtonPlaceholder} />}
            <View style={s.secureBadge}><ShieldCheck size={15} color={colors.primary} strokeWidth={2.4} /><Text style={s.secureText}>Güvenli öğrenme hesabı</Text></View>
            <View style={s.backButtonPlaceholder} />
          </View>

          <View style={s.brandBlock}>
            <View style={s.logoHalo}><Image source={require('../assets/brand/logo-symbol.png')} style={s.logo} resizeMode="contain" /></View>
            <Text style={s.brand}>Swiply English</Text>
          </View>

          <View style={s.card}>
            {mode === 'forgot' ? (
              <ForgotContent email={email} setEmail={setEmail} busy={busy} error={error} sent={forgotSent} onSubmit={submitForgot} onBack={() => switchMode('login')} />
            ) : mode === 'verify' ? (
              <VerifyCodeContent code={resetToken} setCode={setResetToken} busy={busy} error={error} onSubmit={submitVerifyCode} onBack={() => { setMode('forgot'); setResetToken(''); setError(''); }} onExpired={() => { setMode('forgot'); setResetToken(''); setError('Kodun süresi doldu. Yeni kod iste.'); }} />
            ) : mode === 'reset' ? (
              <ResetContent newPassword={newPassword} setNewPassword={setNewPassword} confirmPassword={confirmPassword} setConfirmPassword={setConfirmPassword} busy={busy} error={error} done={resetDone} onSubmit={submitReset} onBack={goBack} />
            ) : (
              <>
                <Text style={s.eyebrow}>{mode === 'register' ? 'BAŞLANGIÇ' : 'TEKRAR HOŞ GELDİN'}</Text>
                <Text style={s.title}>{mode === 'register' ? 'Hesabını oluştur' : 'Öğrenmeye devam et'}</Text>
                <Text style={s.subtitle}>{mode === 'register' ? 'Kelimelerini, ilerlemeni ve günlük serini tek yerde tut.' : 'Çalışmaların kaldığın yerden devam etsin.'}</Text>

                {mode === 'register' && <View style={s.nameRow}>
                  <View style={s.nameField}><Field label="Ad" value={firstName} onChangeText={setFirstName} icon={UserRound} autoComplete="name" maxLength={30} /></View>
                  <View style={s.nameField}><Field label="Soyad" value={lastName} onChangeText={setLastName} icon={UserRound} autoComplete="family-name" maxLength={30} /></View>
                </View>}
                <Field label="E-posta" value={email} onChangeText={setEmail} icon={Mail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
                <Field
                  label="Şifre"
                  value={password}
                  onChangeText={setPassword}
                  icon={LockKeyhole}
                  secureTextEntry={!showPassword}
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={128}
                  right={
                    <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'} onPress={() => setShowPassword(value => !value)} hitSlop={10} style={s.iconButton}>
                      {showPassword ? <EyeOff size={19} color={colors.muted} /> : <Eye size={19} color={colors.muted} />}
                    </Pressable>
                  }
                />
                {mode === 'login' && <Pressable accessibilityRole="button" onPress={() => switchMode('forgot')} style={({ pressed }) => [s.forgotLink, pressed && s.pressed]}><Text style={s.forgotText}>Şifreni mi unuttun?</Text></Pressable>}
                {mode === 'register' && <View style={s.helperRow}><CheckCircle2 size={16} color={colors.success} /><Text style={s.helperText}>En az 6 karakter kullan. Şifreni kimseyle paylaşma.</Text></View>}
                {(mode === 'register' || consentRequired) && <ConsentNotice acceptTerms={acceptTerms} acceptPrivacy={acceptPrivacy} onToggleTerms={() => setAcceptTerms(value => !value)} onTogglePrivacy={() => setAcceptPrivacy(value => !value)} onOpenTerms={() => openLegal('/terms')} onOpenPrivacy={() => openLegal('/privacy')} />}
                {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}

                <PrimaryButton label={mode === 'register' ? 'Hesap oluştur' : 'Giriş yap'} busy={busy} onPress={() => void submit()} />
                <Divider />
                <GoogleButton busy={busy} onPress={() => void submitGoogle()} />

                <View style={s.bottomPrompt}>
                  <Text style={s.promptText}>{mode === 'register' ? 'Zaten hesabın var mı?' : 'İlk kez mi geldin?'}</Text>
                  <Pressable accessibilityRole="button" onPress={() => switchMode(mode === 'register' ? 'login' : 'register')} style={({ pressed }) => [pressed && s.pressed]}><Text style={s.promptLink}>{mode === 'register' ? 'Giriş yap' : 'Hesap oluştur'}</Text></Pressable>
                </View>
              </>
            )}
          </View>
          <Text style={s.footer}>Kayıt ve ilk Google girişinde güncel Kullanım Koşulları ile Gizlilik Politikası için açık onay gerekir.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ConsentNotice({ acceptTerms, acceptPrivacy, onToggleTerms, onTogglePrivacy, onOpenTerms, onOpenPrivacy }: { acceptTerms: boolean; acceptPrivacy: boolean; onToggleTerms: () => void; onTogglePrivacy: () => void; onOpenTerms: () => void; onOpenPrivacy: () => void }) {
  return <View style={s.consentBox}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acceptTerms }} onPress={onToggleTerms} hitSlop={6} style={({ pressed }) => [s.checkboxRow, pressed && s.pressed]}>
      <View style={[s.checkbox, acceptTerms && s.checkboxChecked]}>{acceptTerms ? <CheckCircle2 size={17} color={colors.white} strokeWidth={2.8} /> : null}</View>
      <Text style={s.consentText}><Text onPress={onOpenTerms} style={s.consentLink}>Kullanım Koşulları</Text>&apos;nı okudum ve kabul ediyorum.</Text>
    </Pressable>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: acceptPrivacy }} onPress={onTogglePrivacy} hitSlop={6} style={({ pressed }) => [s.checkboxRow, pressed && s.pressed]}>
      <View style={[s.checkbox, acceptPrivacy && s.checkboxChecked]}>{acceptPrivacy ? <CheckCircle2 size={17} color={colors.white} strokeWidth={2.8} /> : null}</View>
      <Text style={s.consentText}><Text onPress={onOpenPrivacy} style={s.consentLink}>Gizlilik Politikası</Text>&apos;nı okudum ve kabul ediyorum.</Text>
    </Pressable>
    <Text style={s.consentHint}>Bu iki onay zorunludur. Pazarlama mesajları için ayrı bir onay alınmaz; mevcut sürümde pazarlama izni verilmez.</Text>
  </View>;
}

function ForgotContent({ email, setEmail, busy, error, sent, onSubmit, onBack }: { email: string; setEmail: (value: string) => void; busy: boolean; error: string; sent: boolean; onSubmit: () => void; onBack: () => void }) {
  if (sent) {
    return <View style={s.successPanel}>
      <View style={s.successIcon}><CheckCircle2 size={30} color={colors.success} strokeWidth={2.2} /></View>
      <Text style={s.title}>Kod gönderildi</Text>
      <Text style={s.subtitle}>Mailindeki 6 haneli kodu uygulamaya yaz. Gelen kutunu ve spam klasörünü kontrol et.</Text>
      <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}><Text style={s.secondaryText}>Giriş ekranına dön</Text></Pressable>
    </View>;
  }
  return <>
    <Text style={s.eyebrow}>HESABINA ERİŞ</Text>
    <Text style={s.title}>Şifreni yenile</Text>
    <Text style={s.subtitle}>E-posta adresini yazalım, sana Swiply English doğrulama kodu gönderelim.</Text>
    <Field label="E-posta" value={email} onChangeText={setEmail} icon={Mail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <PrimaryButton label="Kod gönder" busy={busy} onPress={onSubmit} />
    <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}><ArrowLeft size={18} color={colors.ink} /><Text style={s.secondaryText}>Giriş ekranına dön</Text></Pressable>
  </>;
}

function VerifyCodeContent({ code, setCode, busy, error, onSubmit, onBack, onExpired }: { code: string; setCode: (value: string) => void; busy: boolean; error: string; onSubmit: () => void; onBack: () => void; onExpired: () => void }) {
  const [secondsLeft, setSecondsLeft] = useState(60);
  useEffect(() => {
    if (secondsLeft === 0) {
      onExpired();
      return;
    }
    const timer = setTimeout(() => setSecondsLeft(value => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [onExpired, secondsLeft]);
  return <>
    <Text style={s.eyebrow}>KODU DOĞRULA</Text>
    <Text style={s.title}>Mailindeki kodu gir</Text>
    <Text style={s.subtitle}>Swiply English mailinde gelen 6 haneli kodu aşağıya yaz.</Text>
    <Field label="6 haneli kod" value={code} onChangeText={value => setCode(value.replace(/\D/g, '').slice(0, 6))} icon={Mail} keyboardType="number-pad" autoCapitalize="none" maxLength={6} />
    <View style={s.codeTimer}><Text style={s.codeTimerText}>Kodun geçerlilik süresi: {secondsLeft} saniye</Text></View>
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <PrimaryButton label="Kodu doğrula" busy={busy} onPress={onSubmit} />
    <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}><ArrowLeft size={18} color={colors.ink} /><Text style={s.secondaryText}>Giriş ekranına dön</Text></Pressable>
  </>;
}

function ResetContent({ newPassword, setNewPassword, confirmPassword, setConfirmPassword, busy, error, done, onSubmit, onBack }: { newPassword: string; setNewPassword: (value: string) => void; confirmPassword: string; setConfirmPassword: (value: string) => void; busy: boolean; error: string; done: boolean; onSubmit: () => void; onBack: () => void }) {
  const [showPassword, setShowPassword] = useState(false);
  if (done) {
    return <View style={s.successPanel}>
      <View style={s.successIcon}><CheckCircle2 size={30} color={colors.success} strokeWidth={2.2} /></View>
      <Text style={s.title}>Şifren yenilendi</Text>
      <Text style={s.subtitle}>Yeni şifrenle hesabına giriş yapabilirsin. Güvenliğin için diğer oturumların kapatıldı.</Text>
      <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}><Text style={s.secondaryText}>Giriş ekranına dön</Text></Pressable>
    </View>;
  }
  return <>
    <Text style={s.eyebrow}>GÜVENLİK</Text>
    <Text style={s.title}>Yeni şifreni belirle</Text>
    <Text style={s.subtitle}>Kod doğrulandı. Şimdi en az 6 karakterli yeni şifreni oluştur.</Text>
    <Field label="Yeni şifre" value={newPassword} onChangeText={setNewPassword} icon={LockKeyhole} secureTextEntry={!showPassword} autoComplete="new-password" maxLength={128} right={<Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Şifreleri gizle' : 'Şifreleri göster'} onPress={() => setShowPassword(value => !value)} hitSlop={10} style={s.iconButton}>{showPassword ? <EyeOff size={19} color={colors.muted} /> : <Eye size={19} color={colors.muted} />}</Pressable>} />
    <Field label="Yeni şifre tekrar" value={confirmPassword} onChangeText={setConfirmPassword} icon={LockKeyhole} secureTextEntry={!showPassword} autoComplete="new-password" maxLength={128} />
    {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <PrimaryButton label="Şifreyi güncelle" busy={busy} onPress={onSubmit} />
    <Pressable accessibilityRole="button" onPress={onBack} style={({ pressed }) => [s.secondaryButton, pressed && s.pressed]}><ArrowLeft size={18} color={colors.ink} /><Text style={s.secondaryText}>Giriş ekranına dön</Text></Pressable>
  </>;
}

type FieldProps = Omit<TextInputProps, 'value' | 'onChangeText' | 'style'>;
function Field({ label, value, onChangeText, icon: Icon, right, ...props }: { label: string; value: string; onChangeText: (value: string) => void; icon: AuthIcon; right?: ReactNode } & FieldProps) {
  return <View style={s.fieldGroup}>
    <Text style={s.label}>{label}</Text>
    <View style={s.inputShell}>
      <Icon size={19} color={colors.muted} strokeWidth={2} />
      <TextInput {...props} value={value} onChangeText={onChangeText} style={s.input} placeholder={label} placeholderTextColor={colors.placeholder} accessibilityLabel={label} />
      {right}
    </View>
  </View>;
}

function PrimaryButton({ label, busy, onPress }: { label: string; busy: boolean; onPress: () => void }) {
  return <Pressable disabled={busy} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.primaryButton, pressed && s.primaryPressed, busy && s.disabled]}>
    {busy ? <ActivityIndicator color={colors.white} /> : <><Text style={s.primaryText}>{label}</Text><ArrowRight size={19} color={colors.white} strokeWidth={2.4} /></>}
  </Pressable>;
}

function GoogleButton({ busy, onPress }: { busy: boolean; onPress: () => void }) {
  return <Pressable disabled={busy} accessibilityRole="button" accessibilityLabel="Google ile devam et" onPress={onPress} style={({ pressed }) => [s.googleButton, pressed && s.pressed, busy && s.disabled]}>
    {busy ? <ActivityIndicator color={colors.ink} /> : <><GoogleMark /><Text style={s.googleText}>Google ile devam et</Text></>}
  </Pressable>;
}

function GoogleMark() {
  return <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false} importantForAccessibility="no">
    <Path fill="#4285F4" d="M21.35 12.1c0-.68-.06-1.36-.17-2H12v3.79h5.24a4.48 4.48 0 0 1-1.94 2.94v2.45h3.14c1.84-1.69 2.91-4.18 2.91-7.18z" />
    <Path fill="#34A853" d="M12 21.78c2.63 0 4.84-.87 6.45-2.35l-3.14-2.45c-.87.58-1.98.92-3.31.92-2.54 0-4.69-1.72-5.46-4.03H3.3v2.53A9.75 9.75 0 0 0 12 21.78z" />
    <Path fill="#FBBC05" d="M6.54 13.87A5.86 5.86 0 0 1 6.23 12c0-.65.11-1.28.31-1.87V7.6H3.3A9.75 9.75 0 0 0 2 12c0 1.57.38 3.05 1.3 4.4l3.24-2.53z" />
    <Path fill="#EA4335" d="M12 6.13c1.43 0 2.71.49 3.72 1.45l2.79-2.79C16.83 3.22 14.62 2.22 12 2.22a9.75 9.75 0 0 0-8.7 5.38l3.24 2.53C7.31 7.85 9.46 6.13 12 6.13z" />
  </Svg>;
}

function Divider() {
  return <View style={s.dividerRow}><View style={s.divider} /><Text style={s.dividerText}>veya</Text><View style={s.divider} /></View>;
}

const colors = {
  primary: '#4F80F7',
  primaryDark: '#315FC1',
  background: '#F5F7FF',
  surface: '#FFFFFF',
  ink: '#17233F',
  muted: '#6D7B94',
  placeholder: '#9BA8BC',
  border: '#DCE3F0',
  softBlue: '#EAF1FF',
  success: '#20A36A',
  white: '#FFFFFF',
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText: { color: colors.muted, fontSize: 14 },
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: Platform.OS === 'android' ? 18 : 6, paddingBottom: 10, justifyContent: 'center' },
  headerRow: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  backButtonPlaceholder: { width: 42, height: 42 },
  secureBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, minHeight: 30, borderRadius: 15, backgroundColor: colors.softBlue },
  secureText: { color: colors.primaryDark, fontSize: 12, fontWeight: '700' },
  brandBlock: { alignItems: 'center', marginTop: 10, marginBottom: 12 },
  logoHalo: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.softBlue, marginBottom: 7 },
  logo: { width: 40, height: 40 },
  brand: { color: colors.ink, fontSize: 17, fontWeight: '900', letterSpacing: -0.3 },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 18, borderWidth: 1, borderColor: '#E7ECF5', shadowColor: '#17233F', shadowOpacity: 0.07, shadowRadius: 22, shadowOffset: { width: 0, height: 10 }, elevation: 3 },
  eyebrow: { color: colors.primary, fontSize: 11, fontWeight: '800', letterSpacing: 1.1, marginBottom: 8 },
  title: { color: colors.ink, fontSize: 24, lineHeight: 30, fontWeight: '900', letterSpacing: -0.6 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 13 },
  fieldGroup: { marginTop: 10 },
  nameRow: { flexDirection: 'row', gap: 9 },
  nameField: { flex: 1, minWidth: 0 },
  label: { color: colors.ink, fontSize: 13, fontWeight: '800', marginBottom: 7 },
  inputShell: { minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FBFCFF', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, gap: 8 },
  input: { flex: 1, minHeight: 46, paddingVertical: 0, color: colors.ink, fontSize: 14 },
  iconButton: { minWidth: 32, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  forgotLink: { alignSelf: 'flex-end', marginTop: 11, minHeight: 32, justifyContent: 'center' },
  forgotText: { color: colors.primaryDark, fontSize: 13, fontWeight: '800' },
  helperRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 12 },
  helperText: { flex: 1, color: colors.muted, fontSize: 12, lineHeight: 17 },
  codeTimer: { marginTop: 9, alignSelf: 'stretch', alignItems: 'center' },
  codeTimerText: { color: colors.primaryDark, fontSize: 13, lineHeight: 18, fontWeight: '800' },
  error: { color: '#B12F40', fontSize: 13, lineHeight: 19, marginTop: 13 },
  primaryButton: { minHeight: 50, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, marginTop: 16, shadowColor: colors.primary, shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  primaryPressed: { opacity: 0.84 },
  primaryText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  googleButton: { minHeight: 56, borderRadius: 13, backgroundColor: '#E7E7E7', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  googleText: { color: '#202124', fontSize: 15, fontWeight: '500' },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 11, marginVertical: 12 },
  divider: { flex: 1, height: 1, backgroundColor: '#E9EDF5' },
  dividerText: { color: colors.placeholder, fontSize: 12, fontWeight: '700' },
  bottomPrompt: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, marginTop: 14 },
  promptText: { color: colors.muted, fontSize: 13 },
  promptLink: { color: colors.primaryDark, fontSize: 13, fontWeight: '900' },
  footer: { color: colors.placeholder, fontSize: 10, lineHeight: 14, textAlign: 'center', marginTop: 10, paddingHorizontal: 16 },
  consentBox: { marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: '#F7F9FF', borderWidth: 1, borderColor: '#DCE6FA', gap: 8 },
  checkboxRow: { minHeight: 42, flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  checkbox: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: '#AEBBD1', backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkboxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  consentText: { flex: 1, color: colors.ink, fontSize: 12, lineHeight: 18 },
  consentLink: { color: colors.primaryDark, fontWeight: '900', textDecorationLine: 'underline' },
  consentHint: { color: colors.muted, fontSize: 11, lineHeight: 16, marginLeft: 33 },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.58 },
  successPanel: { alignItems: 'center', paddingVertical: 8 },
  successIcon: { width: 62, height: 62, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9F8F1', marginBottom: 17 },
  secondaryButton: { minHeight: 48, borderRadius: 15, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, marginTop: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  secondaryText: { color: colors.ink, fontSize: 14, fontWeight: '800' },
});
