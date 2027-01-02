<div align="center">

<img src="docs/previews/logo.svg" width="68" alt="Logo RestoNexa" />

# RestoNexa

**Aplikasi Restoran Terpadu untuk Point of Sale, Kitchen Display, Pengadaan, dan Operasi Keuangan**

<p>
  <img src="https://img.shields.io/badge/Laravel-13-FF2D20?style=for-the-badge&logo=laravel&logoColor=white" alt="Laravel 13" />
  <img src="https://img.shields.io/badge/React-19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/MySQL-8-4479A1?style=for-the-badge&logo=mysql&logoColor=white" alt="MySQL 8" />
  <img src="https://img.shields.io/badge/Midtrans-QRIS-002D72?style=for-the-badge" alt="Midtrans QRIS" />
  <img src="https://img.shields.io/badge/Pest-v4-111827?style=for-the-badge" alt="Pest v4" />
</p>

<p>
  <a href="#preview-aplikasi">Preview Aplikasi</a> |
  <a href="#fitur-utama">Fitur Utama</a> |
  <a href="#matriks-rbac">Matriks RBAC</a> |
  <a href="#mulai-di-sini">Mulai di Sini</a> |
  <a href="#dokumentasi-api">Dokumentasi API</a> |
  <a href="#dokumen">Dokumen</a> |
  <a href="#video-demo">Video Demo</a> |
  <a href="#tim-pengembang">Tim Pengembang</a>
</p>

</div>

---

RestoNexa adalah sistem point of sale berbasis web untuk satu outlet restoran. Enam peran staf bekerja pada data yang sama: pesanan dine-in dan takeaway, antrean dapur, pembayaran tunai dan QRIS, stok bahan baku, pengadaan, serta buku kas. Kasir dan runner juga mendapat saran menu berdasarkan item yang sering dibeli bersama oleh pelanggan.

---

<p align="center">
  <img src="docs/previews/admin-dashboard.png" alt="Ringkasan Admin RestoNexa" width="100%" />
</p>
<p align="center">
  <em>Dashboard Admin: ringkasan penjualan langsung, status meja, dan pesanan terbaru.</em>
</p>

---

## Preview Aplikasi

<table>
  <tr>
    <td width="50%">
      <img src="docs/previews/login.png" alt="Halaman Login RestoNexa" />
      <p align="center"><strong>Login</strong>: autentikasi berbasis peran dengan tata letak dua panel</p>
    </td>
    <td width="50%">
      <img src="docs/previews/kasir-pos.png" alt="Terminal Kasir RestoNexa" />
      <p align="center"><strong>Terminal Kasir</strong>: buat pesanan, kunci meja sementara, terima Tunai atau QRIS, dan cetak struk</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/dapur-kds.png" alt="Antrean Dapur RestoNexa" />
      <p align="center"><strong>Dapur</strong>: real-time, checklist penyajian, dan ringkasan Rekap menu</p>
    </td>
    <td width="50%">
      <img src="docs/previews/runner-tables.png" alt="Operasional Meja Runner" />
      <p align="center"><strong>Operasional Meja Runner</strong>: status meja langsung, pesanan dine-in, dan mudah digunakan</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/akuntan-finance.png" alt="Buku Kas Akuntan RestoNexa" />
      <p align="center"><strong>Buku Kas Akuntan</strong>: arus kas harian, rincian pembayaran, dan persetujuan pembelian</p>
    </td>
    <td width="50%">
      <img src="docs/previews/gudang-procurement.png" alt="Pengadaan dan Stok Gudang" />
      <p align="center"><strong>Gudang dan Stok</strong>: purchase request, settlement belanja, dan pelacakan stok langsung</p>
    </td>
  </tr>
</table>

---

## Fitur Utama

- **Point of Sale dan Area Makan**:
  - Buat pesanan dine-in dan takeaway dengan pemeriksaan stok otomatis sebelum dikirim ke dapur.
  - Kunci meja sementara selama 10 menit dengan perpanjangan otomatis agar dua petugas tidak memesan meja yang sama.
  - Pantau status meja langsung (`Available`, `Processing`, `Occupied`) dan kelola daftar meja.
  - Meja dan pesanan di layar Kasir serta monitor Admin dimuat ulang otomatis setiap 15 detik; tombol Muat ulang tetap tersedia.
- **Saran Menu (Apriori)**:
  - Tampilkan satu saran "Sering dibeli bersama" saat Kasir atau Runner menyusun pesanan. Saran dihitung dari pesanan selesai dan lunas dalam 30 hari terakhir.
  - Algoritma Apriori memakai minimal 50 transaksi, 5 kemunculan pasangan, dan support 2%. Kandidat dengan confidence tertinggi dipilih jika lift di atas 1 dan menu masih bisa dipesan.
  - Aturan disimpan di cache 24 jam dan dapat dihitung ulang dengan `php artisan rekomendasi:hitung`.
- **Dapur**:
  - Tiket pesanan dalam grid dengan timer tunggu langsung, checklist penyajian, dan panel ringkasan Rekap menu.
  - Layar Dapur dan Runner memuat ulang otomatis setiap 15 detik.
- **Pembayaran dan Midtrans QRIS**:
  - Total tagihan otomatis dengan biaya layanan (5%) dan pajak PB1 (10%).
  - Pembayaran Tunai dengan hitungan kembalian langsung dan struk yang dapat dicetak.
  - Dukungan Midtrans QRIS dengan pemeriksaan status pembayaran otomatis.
- **Inventaris dan Pengadaan**:
  - Stok bahan baku berkurang otomatis saat pesanan dibuat dan bertambah saat pembelian diselesaikan.
  - Hubungkan menu ke resep bahan baku agar hidangan dengan stok habis diblokir otomatis.
  - Alur Purchase Request dan settlement belanja dari Gudang sampai Akuntan.
- **Buku Kas dan Analitik**:
  - Pencatatan kas masuk dan keluar otomatis dari penjualan dan pembelian, ditambah pencatatan transaksi kas manual.
  - Laporan penjualan harian dan analitik menu terlaris.
- **Akses Berbasis Peran**:
  - Satu rute `/dashboard` menyesuaikan tampilan untuk 6 peran staf, ditambah pengelolaan pengguna, peran, dan izin.

---

## Matriks RBAC

| Peran | Tata Letak | Tanggung Jawab Utama |
| :--- | :--- | :--- |
| `admin` | Sidebar | Pengguna, peran, izin, dan data master (kategori, produk, resep, meja, satuan, bahan baku & stok); tampilan baca saja untuk pesanan, pengadaan, keuangan, dan laporan. Tidak dapat membuat pesanan, menerima pembayaran, mencatat kas, menyetujui pembelian, atau menghapus pengguna |
| `akuntan` | Sidebar | Buku kas, riwayat pembayaran, laporan penjualan, produk terlaris, persetujuan pembelian dan settlement |
| `kasir` | Satu layar (5 tab) | Checkout (Tunai/QRIS), pesanan baru, hold meja, monitor pesanan, penyajian pesanan takeaway, struk |
| `dapur` | Satu layar | Antrean dapur masuk dan pembaruan status masak |
| `runner` | Satu layar | Status meja langsung, hold meja, pesanan baru, dan penyajian hidangan siap antar |
| `gudang` | Satu layar | Purchase request, input settlement belanja, dan penyesuaian stok bahan baku |

---

## Teknologi

| Lapisan | Teknologi |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, Vite 7, Tailwind CSS v4, shadcn/ui + Radix UI, React Router 7, React Hook Form + Zod v4, Axios, Lucide Icons |
| **Backend** | Laravel 13, PHP 8.4+, Laravel Sanctum (autentikasi cookie SPA), MySQL 8, Midtrans PHP SDK, L5-Swagger (OpenAPI) |
| **Pengujian** | Pest v4 (Unit, fitur, dan concurrency), Vitest + Testing Library, ESLint 9, TypeScript `tsc --noEmit`, Prettier |

---

## Struktur Repo

| Path | Fungsi |
| :--- | :--- |
| `README.md`, `docs/` | Gambaran proyek, Preview aplikasi (`docs/previews/`), dan dokumentasi akademik (`docs/`) |
| `backend/` | REST API Laravel 13, migrasi, seeder, Midtrans QRIS, dan suite tes Pest (hasil merge `feat/backend-v2`) |
| `frontend/` | SPA React 19 + TypeScript + Vite (hasil merge `feat/frontend-v2`) |
| `dev.sh`, `dev.ps1`, `dev.mjs` | Skrip pembantu di root untuk menjalankan Laravel (`:8000`) dan Vite (`:5173`) bersamaan |

---

## Mulai di Sini

### Kebutuhan

- **PHP 8.4+** (`pdo_mysql`, `mbstring`, `openssl`, `bcmath`, `curl`) dan **Composer 2**
- **Node.js 22.22+ atau 24.15+** dan **npm**
- **MySQL 8** yang berjalan di `127.0.0.1:3306`

Clone repositori sekali di mesin lokal:

```bash
git clone https://github.com/NCodeID/IPPL.git restonexa
cd restonexa
```

Jalankan backend dan frontend di dua terminal terpisah.

### 1. Instalasi Backend

Dari root repositori, masuk ke folder backend:

```bash
cd backend
composer install
cp .env.example .env
php artisan key:generate
```

Buat database kosong:

```bash
mysql -u root -p -e "CREATE DATABASE restonexa"
```

Di `.env`, hapus `#` di depan baris `DB_*` lalu isi pengaturan MySQL Anda:

```dotenv
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=restonexa
DB_USERNAME=root
DB_PASSWORD=
```

Kemudian buat tabel dengan data demo dan jalankan server:

```bash
php artisan migrate --seed
php artisan serve --host=localhost --port=8000
```

**Midtrans Sandbox (hanya diperlukan untuk pembayaran QRIS).** Isi variabel ini di `.env` dengan kunci dari [dasbor Midtrans Sandbox](https://dashboard.sandbox.midtrans.com). Jangan pernah memakai kunci produksi.

```dotenv
MIDTRANS_SERVER_KEY=
MIDTRANS_CLIENT_KEY=
MIDTRANS_MERCHANT_ID=
MIDTRANS_IS_PRODUCTION=false
MIDTRANS_PAYMENT_METHOD_ID=2
```

`MIDTRANS_PAYMENT_METHOD_ID` adalah id baris QRIS di `payment_methods` (`2` pada database yang baru di-seed). Tanpa pengaturan ini semua fitur lain tetap berjalan, termasuk pembayaran tunai.

**Data demo untuk saran menu (opsional, hanya lokal).** Ini menambahkan 1.000 pesanan dummy agar saran menu muncul. Tidak mengubah stok bahan baku.

```bash
php artisan db:seed --class=DummyOrderSeeder
```

### 2. Instalasi Frontend

Buka terminal baru di root repositori, lalu masuk ke folder frontend:

```bash
cd frontend
npm install
npm run dev -- --host localhost --port 5173
```

Tidak perlu file `.env`: server dev Vite meneruskan `/api` dan `/sanctum` ke `http://localhost:8000`.

Buka **`http://localhost:5173/login`** di browser.

<details>
<summary><strong>Akun uji bawaan (password: <code>password</code>)</strong></summary>

| Peran | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@pos.com` | `password` |
| Akuntan | `akuntan@pos.com` | `password` |
| Kasir | `kasir@pos.com` | `password` |
| Dapur | `dapur@pos.com` | `password` |
| Runner | `runner@pos.com` | `password` |
| Gudang | `gudang@pos.com` | `password` |

</details>

---

## Dokumentasi API

Dokumentasi OpenAPI/Swagger untuk sebagian endpoint tersedia melalui `l5-swagger` di backend (`/api/documentation`). Tabel di bawah mencantumkan endpoint berdasarkan domain.

<details>
<summary><strong>Endpoint REST API Utama</strong></summary>

| Domain | Endpoint |
| :--- | :--- |
| **Autentikasi dan RBAC** | `POST /api/login`, `POST /api/logout`, `GET /api/user`, `POST /api/register`, `GET /api/users`, `GET /api/users/{id}`, `PUT/PATCH /api/users/{id}`, `apiResource /api/roles`, `apiResource /api/permissions` |
| **Katalog dan Stok** | `GET/POST/PUT/DELETE /api/categories`, `GET/POST/PUT/DELETE /api/products`, `PUT /api/products/{id}/recipes`, `GET/POST/PUT/DELETE /api/units`, `GET/POST/PUT/DELETE /api/ingredients`, `POST /api/ingredients/{id}/adjust-stock` |
| **Meja dan Pesanan** | `GET/POST/PUT/DELETE /api/tables`, `GET /api/tables/summary`, `POST/PATCH/DELETE /api/tables/{id}/hold`, `GET /api/orders/monitor`, `GET /api/orders/{id}`, `POST /api/orders`, `POST /api/orders/{id}/serve` |
| **Saran Menu** | `GET /api/menu-recommendations` |
| **Dapur (KDS)** | `GET /api/kitchen/orders`, `POST /api/kitchen/orders/{id}/accept`, `POST /api/kitchen/orders/{id}/ready` |
| **Checkout dan QRIS** | `GET /api/cashier/checkout`, `POST /api/orders/{id}/payments`, `GET /api/orders/{id}/payments/{payment}`, `POST /api/orders/{id}/payments/{payment}/reconcile`, `GET /api/payments/history`, `GET /api/payments/{id}/receipt`, `POST /api/payments/midtrans/notifications` |
| **Keuangan dan Laporan** | `GET /api/finance/summary`, `GET/POST /api/finance/transactions`, `GET /api/finance/categories`, `GET /api/sales-reports`, `GET /api/sales-reports/{id}`, `GET /api/best-sellers`, `GET /api/best-sellers/{id}` |
| **Pengadaan** | `GET/POST /api/purchase-requests`, `GET /api/purchase-requests/{id}`, `POST /api/purchase-requests/{id}/approve\|reject`, `POST /api/purchase-requests/{id}/submit-settlement`, `GET /api/settlements`, `GET /api/settlements/{id}`, `POST /api/settlements/{id}/complete\|revision` |

</details>

---

## Dokumen

Dokumen proyek (dalam Bahasa Indonesia) tersedia di folder [`docs/`](docs/README.md).

| Dokumen | File |
| :--- | :--- |
| SKPL (Software Requirements Specification) | [SKPL_RestoNexa.pdf](docs/SKPL_RestoNexa.pdf) |
| DPPL (Software Design Description) | [DPPL_RestoNexa.pdf](docs/DPPL_RestoNexa.pdf) |
| DUPL (Software Test Document) | [DUPL_RestoNexa.pdf](docs/DUPL_RestoNexa.pdf) |
| UAT (User Acceptance Test) | [UAT_RestoNexa.pdf](docs/UAT_RestoNexa.pdf) |
| User Manual | [USERMANUAL_RestoNexa.pdf](docs/USERMANUAL_RestoNexa.pdf) |
| Slide | [Canva](https://canva.link/svi7vgx108i2vcn) |

---

## Video Demo

Menyusul.

---

## Tim Pengembang

Dikembangkan untuk **CAK3BAB3: Implementasi dan Pengujian Perangkat Lunak** di **Telkom University Surabaya** (Fakultas Informatika, 2026)

**Dosen pengampu**: Daud Muhajir, S.Kom., M.Kom.

| No | Nama | NIM |
| :---: | :--- | :--- |
| 1 | Nayottama Lucky Mustafa | `103072430011` |
| 2 | Natan Winson Pratama | `103072400025` |
| 3 | Achbarul Filmi | `103072400166` |
| 4 | Farisa Tunnadhiroh | `103072400051` |
| 5 | Hervin Dwicahya Kusuma | `1203230125` |
