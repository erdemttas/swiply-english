import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useIAP, type Purchase } from 'expo-iap';
import { accountRequest, useAccount } from './Account';

const productId = process.env.EXPO_PUBLIC_GOOGLE_PLAY_SUBSCRIPTION_PRODUCT_ID?.trim() || '';

export default function SubscriptionCard() {
  const { session } = useAccount();
  const [entitlement, setEntitlement] = useState<{ active: boolean; expiresAt: string | null } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const iapRef = useRef<ReturnType<typeof useIAP> | null>(null);
  const verifyPurchase = useCallback(async (purchase: Purchase) => {
    const current = iapRef.current;
    const token = purchase.purchaseToken;
    if (!current || !token) { setMessage('Satın alma tokenı alınamadı.'); return; }
    try {
      const result = await accountRequest('/api/billing/google/verify', session.token, { purchaseToken: token });
      await current.finishTransaction({ purchase, isConsumable: false });
      setEntitlement({ active: Boolean(result.active), expiresAt: result.expiresAt || null });
      setMessage(result.active ? 'Premium aboneliğin aktif.' : 'Abonelik doğrulanamadı.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Satın alma doğrulanamadı.');
    }
  }, [session.token]);
  const iap = useIAP({
    onPurchaseSuccess: purchase => { void verifyPurchase(purchase); },
    onPurchaseError: error => setMessage(error.message || 'Google Play satın alması başarısız.'),
    onError: error => setMessage(error.message || 'Google Play bağlantısı kurulamadı.'),
  });
  useEffect(() => { iapRef.current = iap; }, [iap]);
  const { connected, subscriptions, fetchProducts } = iap;

  useEffect(() => {
    if (Platform.OS !== 'android' || !productId || !connected) return;
    void fetchProducts({ skus: [productId], type: 'subs' });
  }, [connected, fetchProducts]);
  useEffect(() => {
    if (!productId) return;
    void accountRequest('/api/entitlement', session.token).then(result => setEntitlement({ active: Boolean(result.active), expiresAt: result.expiresAt || null })).catch(() => {});
  }, [session.token]);

  if (Platform.OS !== 'android' || !productId) return null;
  const subscription = subscriptions.find(item => item.id === productId);
  const offerToken = subscription?.subscriptionOffers?.find(item => item.offerTokenAndroid)?.offerTokenAndroid || null;
  const buy = async () => {
    if (!offerToken) { setMessage('Abonelik ürünü henüz Google Play’den alınamadı.'); return; }
    setBusy(true); setMessage('Google Play açılıyor…');
    try {
      await iap.requestPurchase({ type: 'subs', request: { google: { skus: [productId], subscriptionOffers: [{ sku: productId, offerToken }] } } });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Satın alma başlatılamadı.'); }
    finally { setBusy(false); }
  };
  const restore = async () => {
    setBusy(true); setMessage('Satın almalar kontrol ediliyor…');
    try { await iap.restorePurchases(); setMessage('Satın almalar yenilendi.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Satın almalar geri yüklenemedi.'); }
    finally { setBusy(false); }
  };
  return <View style={styles.card}>
    <Text style={styles.kicker}>PREMIUM</Text>
    <Text style={styles.title}>{entitlement?.active ? 'Premium aktif' : 'Tüm öğrenme deneyimini aç'}</Text>
    <Text style={styles.copy}>{entitlement?.active && entitlement.expiresAt ? `Bitiş: ${new Date(entitlement.expiresAt).toLocaleDateString('tr-TR')}` : 'Aylık abonelik Google Play üzerinden yönetilir.'}</Text>
    <Pressable disabled={busy || entitlement?.active} onPress={() => void buy()} style={({ pressed }) => [styles.button, (busy || entitlement?.active || pressed) && styles.dim]} accessibilityRole="button">
      {busy ? <ActivityIndicator color="#17233F" /> : <Text style={styles.buttonText}>{entitlement?.active ? 'Abonelik aktif' : 'Premium’a geç'}</Text>}
    </Pressable>
    <Pressable disabled={busy} onPress={() => void restore()} style={styles.restore} accessibilityRole="button"><Text style={styles.restoreText}>Satın almayı geri yükle</Text></Pressable>
    {message ? <Text style={styles.message}>{message}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#EAF1FF', borderRadius: 20, borderWidth: 1, borderColor: '#C9D8FF', padding: 18, marginBottom: 26 },
  kicker: { color: '#315FC1', fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  title: { color: '#17233F', fontSize: 18, fontWeight: '900', marginTop: 7 },
  copy: { color: '#52627B', fontSize: 12, lineHeight: 18, marginTop: 6 },
  button: { minHeight: 46, borderRadius: 14, backgroundColor: '#61D9A1', alignItems: 'center', justifyContent: 'center', marginTop: 14 },
  dim: { opacity: 0.55 },
  buttonText: { color: '#17233F', fontSize: 14, fontWeight: '900' },
  restore: { minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  restoreText: { color: '#315FC1', fontSize: 12, fontWeight: '800' },
  message: { color: '#52627B', fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 5 },
});
