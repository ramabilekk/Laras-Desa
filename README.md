# LarasDesa — Sistem Informasi Pelayanan Administrasi Desa Sukamaju

Aplikasi web full-stack **LarasDesa** dibangun berdasarkan desain Figma **LarasDesa - Wireframe Pelayanan Administrasi Desa** (`0e6NmXxJmpgFjlsnpQp5kS`) dengan arsitektur **Dual-UI terisolasi**:

- **Frontend Publik & Portal Warga:** `bootstrap@6.0.0-alpha.2` (Dart Sass `@use`, CSS `@layer`, token maps + PostCSS Autoprefixer)
- **Dashboard Admin / Perangkat Desa:** `admin-lte@4` (`bootstrap5@5.3.8` terisolasi via npm alias + Chart.js) dengan skin penuh sesuai palet Figma Desa Sukamaju (`#1B5E20`, `#2E7D32`, `#FFF8E1`, `#795548`, `Poppins`, `Open Sans`, `Caveat`)
- **Backend & Database:** Node.js (Express) + built-in SQLite (`node:sqlite`), Multer upload berkas, JWT httpOnly cookie auth (`bcryptjs`), generator **PDF Surat Resmi A4** (`pdfkit`) + **QR Code Verifikasi** (`qrcode`)

## Cara Menjalankan

```bash
cd C:\xampp\htdocs\LarasDesa
npm run build
npm start
```

Buka browser di **`http://localhost:3000`**.

## Akun Demo Bawaan (Otomatis Ter-seed di `data/larasdesa.db`)

| Peran | NIK / Username | Password | Status |
| :--- | :--- | :--- | :--- |
| **Admin / Perangkat Desa** | `admin.sukamaju` | `admin123` | Aktif |
| **Warga Aktif** | `3204121506850001` (Hendra Wijaya) | `warga123` | Aktif |
| **Warga Aktif** | `3204124208900002` (Siti Aminah) | `warga123` | Aktif |
| **Warga Menunggu Verifikasi** | `3204120911780003` (Budi Santoso) | `warga123` | Menunggu Verifikasi |

## Peta Halaman Utama

- **Publik (Bootstrap 6):** `/index.html`, `/layanan.html`, `/berita.html`, `/pengajuan.html`, `/lacak.html`, `/verify.html`, `/login.html`, `/register.html`
- **Portal Warga (Bootstrap 6):** `/warga/dashboard.html`
- **Admin Backend (AdminLTE 4):** `/admin/index.html`, `/admin/warga.html`, `/admin/warga-form.html`, `/admin/pengajuan.html`, `/admin/pengajuan-form.html`, `/admin/layanan.html`, `/admin/layanan-form.html`, `/admin/berita.html`, `/admin/berita-form.html`, `/admin/akun-warga.html`
