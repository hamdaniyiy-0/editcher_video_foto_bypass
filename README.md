# Editcher

Workbench terpadu untuk editor video dan foto (kreator TikTok, Alight Motion, CapCut) dengan identitas **Dark Technical Emerald Studio**. React 19 + TypeScript strict + Vite + Tailwind CSS v4 + Express dalam satu server (port 3000). Tanpa login dan tanpa API berbayar.

## Menjalankan

```bash
npm install
npm run dev        # http://localhost:3000 (Express + Vite middleware)
npm run build      # tsc --noEmit && vite build
npm start          # production: butuh build dulu; NODE_ENV=production tsx server.ts
```

Di Windows cmd/PowerShell, `npm start` memakai sintaks environment ala Unix. Jika gagal, jalankan:

```powershell
$env:NODE_ENV = "production"; npx tsx server.ts
```

## Enam tab

| Tab | Rute | Yang terjadi |
| --- | --- | --- |
| Preset | `#/preset` | Input `[URL] [Tempel] [Cari]` dengan indikator platform otomatis (TikTok / YouTube / Shorts / URL Lain), `Enter` memindai lewat `POST /api/preset/scan` + timer live, contoh tautan sekali klik, dan tempel cepat global (paste di mana saja → pindah ke tab Preset). Mode `Tempel Deskripsi / Komentar` menormalkan URL (buang `utm_*`, `fbclid`, `si`, dll.), menghapus duplikat, dan melaporkan ringkasan unik vs duplikat. Hasil tampil 2 kolom: pratinjau sumber + kartu preset di kiri, `Detail & Aksi Cepat` (URL bersih, Simpan ke Katalog, Unduh Template .XML, Catatan/BPM) di kanan. |
| Foto HD | `#/photo` | Upscale 2x/4x (maks 3840 px), denoise, Unsharp Mask 3x3, clarity; pembanding geser `Burem` / `Tajam` |
| Bypass HD | `#/bypass` | Render ulang frame ke kanvas 60FPS + audio Web Audio, `MediaRecorder` ke MP4/WebM bitrate tinggi; kartu `Burik` vs `HD 60FPS` selalu tampil |
| Download | `#/download` | Sub-toggle `Video No WM` (checklist 3 langkah, `POST /api/tiktok/resolve` + stream proxy) dan `Audio MP3` (`#/download/audio`: waveform interaktif via AnalyserNode, atau dekode video lokal → WAV 16-bit PCM) |
| Katalog | `#/catalog` | Filter `Semua Katalog` / `Tersimpan`, urut `Terbaru` / `A–Z` / `BPM`, 10 preset kurasi + simpanan, edit inline BPM (30–400) & Catatan dengan auto-save, unduh XML Alight Motion dari parameter, akses cepat Backup & Restore |
| Riwayat | `#/history` | Log aktivitas di `localStorage` (`editcher.history.v1`), pencarian + filter alat, salin / buka ulang / hapus / bersihkan (dialog konfirmasi in-app), panel Backup & Restore di atas, memangkas entri lama saat kuota penuh |

### Fitur lintas tab

- **Cari Cepat (`Ctrl+K` / `Cmd+K`)**: modal pencarian dengan `Esc` untuk menutup, `↑`/`↓` + `Enter` untuk memilih; mencari 6 tab, seluruh item Katalog, dan entri Riwayat terbaru. Juga bisa dibuka dari tombol `Cari Cepat` di header.
- **Toast**: notifikasi kecil di kanan bawah, hilang otomatis (~4 detik) dan bisa ditutup manual (`Tautan disalin`, `Preset disimpan`, `Backup berhasil diunduh`, dsb.).
- **Backup & Restore JSON**: ekspor `editcher-backup-YYYY-MM-DD.json` (`app: "editcher"`, `schemaVersion: 1`, `savedPresets` + `history`). Impor divalidasi ketat (JSON rusak, versi salah, URL tidak aman, dan entri tak dikenal dilewati) lalu meminta pilihan lewat dialog in-app: `Gabungkan Data` (dedupe berdasarkan URL preset & ID riwayat) atau `Ganti Semua Data`. Tidak memakai `window.alert`/`window.confirm`.
- **Kompatibilitas data lama**: `savedPresets` lama tanpa `bpm`/`note` tetap dimuat; field baru bersifat opsional.

Semua media dialirkan lewat `GET /api/media/proxy` (mode `stream` atau `download`, dukung `Range` untuk seek audio/video). Endpoint `POST /api/preset/scan` kini juga mengembalikan `coverUrl` (oEmbed `thumbnail_url`, `og:image`, atau thumbnail YouTube) untuk pratinjau sumber.

## Catatan teknis

- **SSRF**: semua URL yang diterima server ditolak jika bukan `http:`/`https:` (proxy media hanya `https:`) atau mengarah ke localhost/IP privat/`169.254.x`. Pemeriksaan berbasis hostname/literal IP; rebinding DNS lewat nama publik belum ditangani. Semua fetch eksternal memakai timeout `AbortController`.
- **Pemrosesan**: foto, video, dan audio diproses di browser. Server hanya memindai halaman, mengambil metadata, dan meneruskan aliran media.
- **Kodek**: Bypass HD memakai dekoder bawaan browser. Video sumber HEVC/H.265 (mis. unduhan HD TikTok) tidak dapat didekode Chrome desktop; gunakan sumber H.264/WebM. Pratinjau di Video No WM karena itu memakai stream H.264 (`playUrl`), sementara tombol simpan memakai berkas HD.
- **TikTok**: bergantung pada halaman publik dan resolver tikwm. Halaman TikTok biasanya memblokir pemindaian otomatis — Preset akan menampilkan peringatan dan menawarkan `Tempel Deskripsi / Komentar Manual`. Video privat atau pembatasan sementara menghasilkan pesan error `Gagal` yang bisa dicoba ulang.
- **Tab terlihat**: mesin 60FPS memakai `requestAnimationFrame`; watchdog timer menjaga frame tetap tergambar saat tab di-throttle, tetapi kualitas akhir tetap terbaik saat tab aktif di depan.
- **Penyimpanan**: `editcher.history.v1` (maks 150 entri), `editcher.savedPresets.v1` (maks 100 preset), `editcher.pendingLink` / `editcher.pendingPresetUrl` / `editcher.pendingCatalogSearch` di `sessionStorage`. Semua penulisan dipangkas otomatis bila kuota `localStorage` penuh.
- **Aksesibilitas**: semua modal/dialog (Cari Cepat, konfirmasi impor, hapus preset, bersihkan riwayat) dirender lewat portal ke `<body>`, bisa ditutup dengan `Esc` atau klik backdrop, dan tombol ikon memiliki `aria-label`.
- **Verifikasi**: `npx tsc --noEmit` dan `npm run build` bersih. Smoke test CDP v3 (di luar repo, `editcher-v3-smoke.mjs`) lulus 83/83 tanpa error konsol, termasuk 1440px & 390px tanpa overflow horizontal.
