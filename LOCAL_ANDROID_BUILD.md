# Local Android APK — kısa notlar

Asıl proje: `C:\Users\ERDEM\Desktop\swiply_english`
Build kopyası: `C:\s`. Kaynak değişince bu kopyayı da güncelle.

## Hatalar nasıl aşıldı?

- **Java/SDK:** Android Studio'nun JBR 17'si kullanıldı. SDK 37, Build Tools 37.0.0, NDK 27.1.12297006 ve CMake 3.31.6 kuruldu; SDK lisansları onaylandı.
- **CMake/Ninja `mkdir` / uzun yol:** Gerçek kısa klasör `C:\s` + CMake 3.31.6 + aşağıdaki init script kullanıldı. `subst S:` yöntemi Expo autolinking'de hata verdi; kullanma.
- **Eski Desktop yolları:** Kopyalanan `android/build/generated/autolinking/autolinking.json` eski yolları tutuyordu. Native proje kısa klasörde yeniden üretildi. Konum değişmediyse her build'de temizleme yapma.
- **Eksik `src` / kopyalama kilidi:** Yarım kopya tamamlandı; `src` ve `assets` kontrol edildi. Yeni kopyada bağımlılıklar `npm ci` ile kuruldu. Robocopy'de uzun tekrarları önlemek için `/R:0 /W:0` kullan.
- **8 GB RAM / 20 C++ işlemi:** `--max-workers=2` tek başına yetmedi. `scripts/windows-native-build.gradle` CMake object path sınırını 180'e ve her native görevin derleme/link pool'unu 1'e ayarladı; iki C++ işlemi çalıştığı doğrulandı.
- **Prebuild dört mimariyi geri açtı:** Mimariyi dosyaya güvenerek değil, komutta `-PreactNativeArchitectures=arm64-v8a` ile sabitle.
- **Yanlış APK türü:** `assembleDebug` Metro ister. Telefonda bilgisayarsız açılacak APK için `assembleRelease` kullan.
- **R8 sessiz/yavaş:** Hemen iptal etme. Son optimizasyon kapatma tekrarı `libraryVariants` hatasıyla başarısızdı; bunu çözülmüş veya çalışan yöntem sayma.

## Build komutu

`C:\s` eksiksiz/güncel olmalı. Mevcut native proje hazır; her seferinde `prebuild --clean` veya `npm ci` çalıştırma. Native bağımlılık/config değişirse önce proje kökünde `npx expo prebuild --platform android` çalıştır. `app.json` içindeki CMake sürümü 3.31.6 kalmalı.

```powershell
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = 'C:\Users\ERDEM\AppData\Local\Android\Sdk'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:NODE_ENV = 'production'
Set-Location -LiteralPath 'C:\s\android'

.\gradlew.bat :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --init-script ..\scripts\windows-native-build.gradle --max-workers=2 --no-daemon --console=plain
```

Çıktı: `C:\s\android\app\build\outputs\apk\release\app-release.apk`.

Bitince Gradle exit code 0'ı bekle; APK'da `assets/index.android.bundle` bulunduğunu ve `apksigner verify` ile imzayı kontrol et. Son release çalışması durdurulurken APK zaten üretilmişti; dosya ayrıca doğrulandı ve kullanıcı telefonda açtı. Bunu kaydedilmiş bir release `BUILD SUCCESSFUL` sonucu ile karıştırma.

## Güncel durum / açık kalanlar

- Backend artık `https://api.845321.xyz` adresinde çalışıyor. Yerel `.env` içindeki `EXPO_PUBLIC_API_URL` bu canlı adrese ayarlandı. `C:\s` build kopyasında release almadan önce aynı değerin bulunduğu `.env` dosyasını kontrol et.
- Google düğmesi için OAuth kurulumu ve `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` eksik.
- Mevcut release APK debug anahtarıyla imzalı; elle kurulum için kullanıldı. Play için upload key ve release AAB ayrıca hazırlanmalı.

## Değişiklik notu

- Backend-only değişiklikler (API kodu, PostgreSQL şeması/migration, R2 ayarları) için Android native build gerekmez; VPS güncellemesi ve servis restart yeterlidir.
- Native bağımlılık, `app.json`, Expo config veya Android klasörü değişirse yukarıdaki kısa klasör/prebuild/release kuralları yeniden uygulanmalı ve yeni APK etkisi ayrıca kontrol edilmelidir.
