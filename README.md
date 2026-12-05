# Swiply English

Yeni native Expo uygulaması ve R2 katalog backend'i.

## Backend

Günlük kullanımda `run.bat` veya `npm start` kullan: mevcut yerel PostgreSQL, kelime API ve Expo birlikte açılır. Başlatıcı veritabanını yeniden oluşturmaz. R2 kelimeleri API üzerinden gelir; API kapalıyken kelimeler yüklenemez.

1. `.env.example` dosyasını `.env` olarak kopyala ve R2 anahtarlarını doldur.
2. Yeni yerel PostgreSQL cluster'ını oluştur:

```powershell
npm run db:setup
```

3. Backend'i çalıştır:

```powershell
npm run backend
```

Uygulama R2'den şu yapıyı bekler:

```text
v1/catalog/units/{category}/unit-{unit}.json
```

Kategoriler `a1-a2`, `b1-b2`, `c1-c2`; her ünite 20 kelime içerir. Videolar artık `clips[].youtube_video_id` veya mevcut `source_video_id` üzerinden resmi YouTube IFrame oynatıcısında açılır. MP4/R2 video adresleri oynatılmaz. R2 yalnız katalog, altyazı ve profil dosyaları için kullanılır. Bu oynatma için YouTube Data API anahtarı gerekmez.

YouTube kontrolleri ve marka öğeleri görünür kalır; oynatmak için kullanıcı dokunur. Başlangıç/bitiş aralığı katalogdan alınır, altyazı saati kaynak video zamanından kesit zamanına çevrilir. Başka karta geçildiğinde ve uygulama arka plana alındığında oynatma durur. YouTube’un engellediği/sildiği videolar için yeniden deneme ve YouTube’da açma seçenekleri vardır. R2’deki mevcut dosyalar silinmez. Embed kullanımı içerik için telif izni sağlamaz.

Kelime Bulucu yeni kayıtlarda `start`/`end` alanlarına gerçek kesit aralığını yazar: kelimenin 5 saniye öncesinden en az 9 saniye sonrasına kadar (cümle daha uzunsa cümle sonuna kadar). `word_start` asıl eşleşme zamanıdır. Groq altyazıları kesite göre sıfırdan başlar, `caption_offset` kaynak videodaki başlangıcı belirtir. Eski `video_key` kayıtlarının zamanları da API'de aynı aralığa uyarlanır; mevcut R2 nesneleri değiştirilmez.

## Hesap ve çalışma istatistikleri

Node.js 24 veya üstü gerekir. Backend açılırken hesap, oturum, çalışma ve giriş günü tablolarını ekler; mevcut katalog verileri korunur.

Uygulamada e-posta ve en az 6 karakter şifreyle hesap oluşturulur. Oturum anahtarı cihazın güvenli deposunda tutulur. Çalışma/istatistik/avatar API'leri kullanıcıyı Bearer oturumundan belirler; istemciden gelen kullanıcı kimliğine güvenmez. Şifreler scrypt ve ayrı tuzlarla saklanır. Giriş denemeleri sınırlandırılır. İnternete açılan sunucuda HTTPS kullanılmalıdır.

Profilim → Öğrenme istatistikleri: tarih, kategori ve ünite filtreleri, günlük süre grafiği, kategori/ünite süreleri ve çalışma takvimi. Ana sayfadaki altı gerçek güne dokunmak o günün istatistiklerini açar. Giriş günleri ve çalışma günleri ayrı ölçülür.

Video görünür ve oynarken, örnek cümleler okunurken süre birikir. Okumada 30 saniye etkileşimsizlik, arka plan, ekran kilidi, duraklama ve yükleme süreleri çalışma sayılmaz. Yaklaşık 5 saniyede bir cihazda kontrol noktası kaydedilir. İşletim sisteminin ani kapatmasında son kontrol noktasından sonraki birkaç saniye kaybolabilir. Çevrimdışı kayıtlar kullanıcı başına ayrı saklanır ve yeniden bağlanınca aynı olay kimliğiyle gönderilir. Tekrar gönderim ve çakışan cihaz süreleri iki kez sayılmaz.

Çalışma kombosu: günde 60 saniye. Günlük hedef: 5 dakika. Bugün henüz çalışılmadıysa dünün serisi gün bitene kadar korunur. Saat dilimi cihazın IANA saat dilimidir; gece yarısını geçen kayıt iki güne bölünür. Eski sabit örnek istatistikler geçmiş çalışma sayılmaz. Kayıt öncesi ölçülmemiş süre geri oluşturulamaz.

Doğrulama:

```powershell
npm run typecheck
npm run lint
npm test
```

## Ücretli sürüm hazırlığı

Sunucu tarafındaki abonelik tabloları ve `/api/entitlement` endpoint'i hazırdır. Uygulama premium erişimi istemcinin gönderdiği bir bayrağa göre vermez; erişim, Google Play satın alma tokenı backend tarafından doğrulandıktan sonra `app_subscriptions` tablosundan okunacaktır. Google Play ürün kimliği ve servis hesabı henüz eklenmeden gerçek satın alma doğrulaması yapılmaz.

Google Play satın alma doğrulama endpoint'i `/api/billing/google/verify` adresindedir. İstemciden yalnızca satın alma tokenı alınır; ürün, süre, yenileme ve durum Google Play Developer API'den okunur. Ham token veritabanına yazılmaz. Hesap silme endpoint'i `/api/account/delete` olup `confirmation: "DELETE"` ister; Google Play aboneliği mağaza hesabından ayrıca iptal edilmelidir.

Üretim için ayrıca HTTPS altında çalışan Node.js API, PostgreSQL yedeği, R2 erişimi, Google Play Console'da aylık abonelik ürünü, Google Play Developer API servis hesabı ve gerçek `EXPO_PUBLIC_API_URL` gerekir. `.env` dosyası ve servis hesabı anahtarı mobil uygulamaya kesinlikle gömülmez.

Entegrasyon testi geçici iki test hesabı açar, gerçek PostgreSQL üzerinde hesap ayrımını ve senkronizasyonu sınar; kendi oluşturduğu hesapları sonunda siler. Gerçek hesapları değiştirmez. Galeri, fiziksel telefon oynatma ve ekran kilidi davranışları cihaz üstünde ayrıca kontrol edilmelidir.
