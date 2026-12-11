# Aplikasi Android AZZKA FOTOCOPY (Tanpa Daftar Play Store Developer)

**AZZKA FOTOCOPY** — `Pusat Fotocopy, Percetakan & ATK`

Ada **2 cara resmi** untuk menjalankan aplikasi kasir ini di HP & Tablet Android **tanpa perlu daftar akun Google Play Store Developer**:

---

## Cara 1: Langsung Install Jadi Aplikasi dari Chrome Android (PWA — Tanpa Compile!)
1. Pastikan HP/Tablet Android dan komputer XAMPP berada di Wi-Fi / jaringan lokal yang sama.
2. Buka **Google Chrome** di HP/Tablet Android, lalu ketik alamat server XAMPP:
   `http://192.168.1.8/azzkafc/` *(sesuaikan dengan IP komputer XAMPP Anda)*.
3. Tap menu **⋮ (titik tiga kanan atas) → Install app / Tambahkan ke Layar Utama**.
4. Ikon logo **AZZKA FOTOCOPY** akan muncul di layar utama HP/Tablet dan berjalan full-screen tanpa address bar! Fitur Voice, Scan Kamera, Cetak Bluetooth & Responsif Tablet/HP langsung aktif.

---

## Cara 2: Build File `.apk` (Sideload ke HP & Tablet Android)
Folder `android-app/` berisi project **Android Studio (Kotlin)** lengkap dengan:
- Ikon Launcher resmi **AZZKA FOTOCOPY**
- Izin Mikrofon (`RECORD_AUDIO`), Kamera (`CAMERA`), & Bluetooth Printer
- **Jembatan Suara Native (`AndroidBridge.startVoiceInput`)** memakai `RecognizerIntent` Bahasa Indonesia (`id-ID`)
- Dukungan penuh cetak Android (`PrintManager`)
- Layar konfigurasi IP Server XAMPP (otomatis tersimpan)

### Langkah Build APK:
1. **Via Android Studio (di Windows/Mac):**
   - Buka folder `c:\xampp\htdocs\azzkafc\android-app` di **Android Studio**.
   - Tunggu Gradle Sync selesai.
   - Pilih menu **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   - File `app-debug.apk` siap disalin ke HP/Tablet Android dan di-install langsung (aktifkan *"Izinkan instalasi dari sumber tidak dikenal"*).
2. **Atau Via GitHub Actions (Gratis tanpa install Android Studio):**
   - Upload folder ini ke repository GitHub Anda, lalu jalankan workflow `Build AZZKA FOTOCOPY APK (Sideload)` di tab **Actions** dan download file `AZZKA-FOTOCOPY-Kasir-APK`.
