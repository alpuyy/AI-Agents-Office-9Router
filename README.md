# Pastel AI Office — Multi-Agent Studio (9Router)

Kantor 3D bergaya game untuk memberi perintah ke tim agen AI melalui [9Router](https://github.com/decolua/9router) lokal.

## Struktur

- `index.html` memuat markup dan import map Three.js.
- `css/style.css` memuat stylesheet aplikasi.
- `js/main.js` menjadi entry point yang memuat aplikasi dari `js/ui.js`.
- `js/agents.js`, `js/characters.js`, `js/markdown.js`, `js/router.js`, dan `js/world.js` memisahkan data agen dan logika aplikasi.

## Fitur

- Agen spesialis (6 aktif, bisa ditambah menjadi 8) dengan auto-route berdasarkan kata kunci
- Mode Single Agent atau Pipeline (spesialis, lalu review Director)
- Jawaban streaming, model cadangan, riwayat 15 tugas, dan unduh `.md`
- Pilihan model untuk tiap agen melalui kartu agen (kosong memakai model aktif global)
- Unsur game: uang, gem, upgrade meja, dan hewan peliharaan

> Setiap agen adalah persona (system prompt). Semuanya memakai model aktif atau model cadangan yang sama.

## Kebutuhan

- 9Router yang sedang berjalan (default `http://127.0.0.1:20128`)
- Browser modern dan koneksi internet (Three.js dimuat dari CDN)
- Python, atau server statis lain

## Menjalankan

```bash
git clone https://github.com/alpuyy/AI-Agents-Office-9Router.git
cd AI-Agents-Office-9Router
python -m http.server 8000
```

Buka `http://localhost:8000` (jangan buka `index.html` langsung dari file manager), lalu:

1. Buka tab **9Router** di bagian bawah.
2. Isi endpoint dan API key dari dashboard 9Router.
3. Klik **Ping**, lalu pilih model (dan model cadangan bila perlu).
4. Tulis perintah dan klik **Jalankan**.

## Keamanan

API key secara default disimpan di `localStorage` browser. Di komputer bersama, hilangkan centang **Ingat API Key di browser ini**.

Gunakan endpoint 9Router hanya dari jaringan yang Anda kendalikan. Untuk akses lintas komputer, aktifkan HTTPS/CORS pada 9Router dan jangan membagikan API key.
