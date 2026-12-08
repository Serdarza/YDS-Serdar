# ⚡ YDS Serdar

**Görsel Hafıza ile YDS 1000 Kelime**: YDS'de en çok çıkan 1000 kelimeyi sesçe benzeyen Türkçe çağrışımlar, görsel kartlar, aralıklı tekrar ve YDS tarzı sorularla öğreten, telefona kurulabilen bir web uygulaması (PWA).

🔗 **Canlı site:** https://serdarza.github.io/YDS-Serdar/

> Örnek: **ACCELERATE** (hızlandırmak) → 💡 **EK SELE** → *"EK SELE takınca araba roket gibi HIZLANDI."*

---

## ✨ Özellikler

- **Aktif hatırlama kartları** üç adımda açılır:
  1. Kelime, IPA ve Türkçe okunuş (ı-BEN-dın), görsel. Anlam gizli: *"🤔 Anlamını tahmin et, sonra dokun"*.
  2. Anlam ve hafıza çağrışımı açılır, görselin köşesinde altın renkli 💡 çağrışım etiketi belirir.
  3. Örnek cümle (EN + TR, sesli), eş ve zıt anlamlılar, sınav tüyosu, ek kuralı (-ance → isim gibi).
- **Aralıklı tekrar (Leitner):** 0-1-3-7-14-30-60 günlük kutular. *Biliyorum* kelimeyi bir üst kutuya taşır, *Kararsızım* 12 saat sonra yeniden sorar, *Tekrar Et* kelimeyi kutu 0'a alır ve aynı oturumda tekrar gösterir.
- **Günün Tekrarı:** Önce vadesi gelen kelimeler gelir, sonra günlük hedefe kadar yeni kelimeler eklenir.
- **5 sınav modu:** Anlam, Dinleme, Görsel (💡 ipucu kullanınca XP yarıya düşer), Eş Anlamlı, **YDS Cümle Tamamlama** (5 şık ve çözüm paneli).
- Günlük hedef halkası, 🔥 seri, ✨ XP, öğrenilen / tekrar bekleyen / zorlanılan istatistikleri.
- 20 paket × 50 kelime. Kelime havuzunda arama (kelime, anlam veya çağrışım), tür filtresi ve favoriler var.
- Seslendirme (Web Speech API): ABD veya İngiliz aksanı, 3 hız seçeneği, isteğe bağlı otomatik okuma.
- **İnternetsiz çalışır**, telefona uygulama gibi kurulur. İlerlemeni JSON olarak dışa ve içe aktarabilirsin.
- **Rebus sahneleri:** Görseli olmayan kelimelerde çağrışım nesnesi ➜ anlam aynı sahnede gösterilir (🥁 BANDO ➜ 🚶‍♂️💨 TERK ETTİ). Etiketler karta dokununca açılır. Görseller eklendikçe uygulama onları otomatik kullanır.

## 📲 Telefona kurulum

**Android (Chrome):** Siteyi aç → sağ üstte **⋮** → **Ana ekrana ekle / Uygulamayı yükle**.
**iPhone (Safari):** Siteyi aç → **Paylaş** düğmesi → **Ana Ekrana Ekle** → **Ekle**.

## 💻 Yerelde çalıştırma

Build adımı veya npm gerekmez:

```bash
python -m http.server 8000
# tarayıcıda: http://localhost:8000
```

> Service worker yalnızca `http://localhost` ya da `https` üzerinde çalışır. Dosyayı çift tıklayarak (`file://`) açmayın.

## 🌐 GitHub Pages yayını

Depo ayarlarında **Settings → Pages → Branch: `main` / `(root)`**. Komut satırından:

```bash
gh api -X POST repos/<kullanıcı>/YDS-Serdar/pages -f "source[branch]=main" -f "source[path]=/"
```

Yeni bir sürüm yayınladığında `sw.js` içindeki `VERSION` değerini artır. Kullanıcılar uygulamayı açınca **"Güncelleme var, yenile"** bildirimini görür.

## 🗂️ Proje yapısı

```
index.html, manifest.json, sw.js
css/styles.css
js/app.js        yönlendirme, ana sayfa, kartlar, profil
js/storage.js    localStorage + Leitner (schemaVersion ile göç desteği)
js/speech.js     Web Speech API
js/quiz.js       5 sınav modu
data/words.json  derlenmiş kelime verisi (uygulama bunu okur)
data/raw-words.json   PDF'ten değiştirilmeden çıkarılan ham veri
data/pdf-issues.csv   PDF'teki sorunlar (tekrar, bozuk parantez…)
data/src/pack-NN.txt  elle yazılan zenginleştirme (çağrışım, örnek, sahne…)
assets/icons/    SVG + PNG ikonlar
assets/images/   webp/ (kart), thumb/ (liste), manifest.json
scripts/         Python yardımcıları
```

## 🛠️ Veri hattı

```bash
py scripts/extract-pdf.py     # 1000.pdf -> data/raw-words.json + pdf-issues.csv (PDF repoda yok)
py scripts/build-words.py     # raw + data/src/pack-*.txt -> data/words.json (kontrollerle)
py scripts/make-icons.py      # icon.svg -> PNG ikonlar (Chrome/Edge ile)
```

`build-words.py` her kelime için şunları kontrol eder: örnek cümle 12-22 kelime mi, sahne en fazla 45 kelime mi, çağrışım cümlesi çağrışım kelimesiyle başlıyor mu, kelime örnek cümlede (çekimli hâlleri dahil) bulunuyor mu.

## 🎨 Görsel üretimi (adım adım)

1. **API anahtarı al:** https://aistudio.google.com/apikey adresinden Google hesabınla **Create API key** de. Görsel modelleri ücretli kullanım gerektirebilir, faturalandırma ayarını kontrol et.
2. Proje köküne `.env` dosyası oluştur (git'e girmez):
   ```
   GEMINI_API_KEY=buraya_anahtarın
   ```
3. Önce kuru test yap, prompt ekrana yazdırılır ve API çağrılmaz:
   ```bash
   py scripts/generate-images.py --dry-run --only abandon
   ```
4. Görselleri üret. Script 20'lik gruplar hâlinde çalışır, istekler arasında bekler ve hata olursa 3 kez dener:
   ```bash
   py scripts/generate-images.py --pack 1              # 1-50
   py scripts/generate-images.py --start 51 --end 100
   py scripts/generate-images.py --only "abandon,absorb" --redo
   ```
   İlerleme `scripts/progress.json` dosyasına kaydedilir. Script yarıda kesilirse aynı komutu tekrar çalıştır, üretilmiş görselleri atlar.
   Modeli değiştirmek için: `--model gemini-2.5-flash-image` ya da `GEMINI_IMAGE_MODEL` ortam değişkeni.
5. Görselleri optimize et:
   ```bash
   py -m pip install pillow
   py scripts/optimize-images.py
   ```
   Bu komut `original/*.png` dosyalarından `webp/` (800 px, q75) ve `thumb/` (160 px, q70) üretir, `assets/images/manifest.json` dosyasını günceller ve eksik görselleri raporlar.
6. `assets/images/webp`, `assets/images/thumb` ve `manifest.json` dosyalarını commit edip push et. Uygulama yeni görselleri otomatik kullanır.

Prompt yapısı (`scripts/image-prompt.txt`): **STYLE + " Scene: " + sceneEn + " " + AVOID**

## ➕ Yeni kelime ekleme kuralları

`data/src/pack-NN.txt` dosyasına bir blok ekle (biçim `scripts/build-words.py` başında anlatılıyor), sonra `py scripts/build-words.py` çalıştır.

- **Anlam ve tür PDF'teki gibi kalır.** Üretilen her alan `generated` listesine yazılır.
- **Çağrışım (mnemonicHook):** Kelimenin İngilizce okunuşuna sesçe yakın, **çizilebilen, gerçek** bir Türkçe kelime ya da ifade olmalı (SEPET, SELE, KOMODİN…). Anlamsız ses öbekleri kabul edilmez. İyi bir çağrışım bulunamazsa `wk ALT1 ; ALT2` satırı eklenir ve kelime `hookWeak` olarak işaretlenir.
- **Çağrışım cümlesi:** Çağrışım kelimesi BÜYÜK harfle cümlenin başında yer alır ve cümlede kelimenin **anlamını gerçekleştirir**. Cümle kısa ve komik olmalı.
- **Örnek cümle:** Akademik YDS üslubunda (bilim, sağlık, tarih, ekonomi, çevre), 12-22 kelime, kelime PDF'teki anlamıyla kullanılır.
- **Sahne (sceneEn):** **Çağrışım nesnesi ve anlam aynı sahnede** yer alır, nesne eylemin merkezindedir. Tek bir ana eylem, en fazla 2 karakter, sade arka plan. **Yazı, harf, tabela, marka, gerçek kişi, şiddet yok.** En fazla 45 kelime.
- **Rebus (`rb`):** `çağrışım emojisi | anlam emojisi | ortam emojisi`. Anlam etiketi, çağrışım cümlesindeki BÜYÜK harfli ifadeden otomatik çıkarılır.
- Aynı kökten gelen kelimelerde `sx` (suffixRule) doldurulur. Cümle, sahne ve renkler birbirinden farklı tutulur.

## 📄 Kaynak ve telif

Kelime listesi kişisel bir YDS çalışma PDF'inden derlenmiştir. **PDF telif nedeniyle bu depoda yer almaz.** Çağrışımlar, örnek cümleler, sahneler ve kodun tamamı bu proje için üretilmiştir.
