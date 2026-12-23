<div align="center">

<img src="docs/previews/logo.svg" width="68" alt="RestoNexa Logo" />

# RestoNexa

**Full-Stack Restaurant Point of Sale, Kitchen Display, Procurement & Financial Operations Suite**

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
  <a href="#app-preview">App Preview</a> •
  <a href="#key-features">Key Features</a> •
  <a href="#workflow--architecture">Workflow &amp; Architecture</a> •
  <a href="#rbac-matrix">RBAC Matrix</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#api-reference">API Reference</a> •
  <a href="#team">Team</a>
</p>

</div>

---

<p align="center">
  <img src="docs/previews/admin-dashboard.png" alt="RestoNexa Admin Executive Overview" width="100%" />
</p>
<p align="center">
  <em>Admin Executive Overview — real-time net sales, table composition donut, active orders, and recent transactions in the Florist Green design system.</em>
</p>

---

## App Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/previews/login.png" alt="RestoNexa Login" />
      <p align="center"><strong>Authentication</strong> — Sanctum SPA cookie auth with Zod validation &amp; AVIF/WebP hero</p>
    </td>
    <td width="50%">
      <img src="docs/previews/kasir-pos.png" alt="Kasir POS Terminal" />
      <p align="center"><strong>Kasir POS</strong> — 5-tab command rail for checkout, new orders, table holds &amp; receipts</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/dapur-kds.png" alt="Dapur Kitchen Display" />
      <p align="center"><strong>Dapur KDS</strong> — 2-column ticket board with 15s live polling &amp; one-click status transitions</p>
    </td>
    <td width="50%">
      <img src="docs/previews/runner-tables.png" alt="Runner Floor Workspace" />
      <p align="center"><strong>Runner Floor</strong> — Live table occupancy grid, dine-in order creation &amp; inline serve</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/akuntan-finance.png" alt="Akuntan Financial Ledger" />
      <p align="center"><strong>Akuntan Ledger</strong> — Cash-in/out ledger, Cash vs QRIS split, PR approvals &amp; best sellers</p>
    </td>
    <td width="50%">
      <img src="docs/previews/gudang-procurement.png" alt="Gudang Procurement" />
      <p align="center"><strong>Gudang Procurement</strong> — Purchase requests, settlement reconciliation &amp; live stock adjustments</p>
    </td>
  </tr>
</table>

---

## Key Features

- **POS & Dining Floor Operations**:
  - Dine-in and takeaway order creation with real-time recipe stock validation (`is_orderable` + `unavailable_reason`).
  - Atomic 10-minute table hold system (`POST/PATCH/DELETE /api/tables/{id}/hold`) with automatic 2-minute renewal to prevent double-booking.
  - Live table status tracking (`available`, `processing`, `occupied`) and table CRUD management.
- **Kitchen Display System (KDS)**:
  - Two-column queue (`Pesanan masuk` → `Sedang dimasak`) with 15-second auto-polling and pause toggle.
  - Instant `pending → cooking → ready` transitions synchronized with Runner and Kasir views.
- **Payments, Billing & Midtrans QRIS**:
  - Deterministic server-side bill calculation (`subtotal - discount + 5% service_charge + 10% PB1 tax`).
  - Cash payments with instant change calculation and printable receipt modal.
  - Midtrans QRIS integration with 5-second status polling, manual provider reconciliation, and SHA-512 webhook verification.
- **Inventory, Recipes & Procurement**:
  - Ingredient stock tracking with automatic reservation on order creation and automatic increment on settlement completion.
  - Product recipe builder (`ProductRecipe`) linking menu items to ingredient quantities.
  - End-to-end Purchase Request (`pending → approved/rejected`) and Settlement (`pending_settlement → completed`) workflow.
- **Financial Ledger & Analytics**:
  - Automatic cash-in recording on paid orders and cash-out recording on completed settlements, plus manual cash transaction entry.
  - Sales reports, average receipt metrics, and best-seller profitability/peak-hour analytics.
- **Hybrid Role-Based Access Control (RBAC)**:
  - Single `/dashboard` entry point that dynamically renders the tailored workspace for all 6 roles, backed by 14 granular permissions and full User/Role/Permission CRUD.

---

## Workflow & Architecture

```mermaid
flowchart LR
    K["Kasir / Runner<br/>Hold Table & Reserve Stock"] -->|POST /api/orders| D["Dapur KDS<br/>Accept & Mark Ready"]
    D -->|ready| R["Runner / Kasir<br/>Serve Order"]
    R -->|served| P["Kasir / Admin<br/>Cash or Midtrans QRIS"]
    P -->|completed + paid| A["Akuntan & Admin<br/>Cash Ledger & Sales Reports"]
    G["Gudang<br/>Create PR & Submit Settlement"] -->|approve & complete| A
    A -->|increment stock| I["Ingredient Inventory<br/>Updates Menu Availability"]
```

---

## RBAC Matrix

| Role | UI Shell | Primary Workspace & Modules |
| :--- | :--- | :--- |
| `admin` | Multi-page Sidebar | Executive Ringkasan, Pesanan & Checkout (+ Table CRUD), Keuangan (+ Manual Cash), Laporan Penjualan, Purchase Request, Menu/Resep/Bahan CRUD, User/Role/Permission CRUD |
| `akuntan` | Multi-page Sidebar | Financial Ringkasan, Cash Ledger & Payment History, Sales Reports & Best Sellers, Purchase Request & Settlement Approval |
| `kasir` | Command-Rail (5 Tabs) | Checkout & Pembayaran (Tunai/QRIS), Buat Pesanan, Meja & Hold, Monitor & Antar, Riwayat & Struk |
| `dapur` | Single-Screen Board | 2-Column Kitchen Queue (`pending` → `cooking` → `ready`) with 15s live polling |
| `runner` | Single-Screen (2 Tabs) | Live Floor Table Grid (`Sajikan` + `OrderDetailModal` + 15s polling) & Dine-in Order Creation |
| `gudang` | Single-Screen (3 Tabs) | Create Purchase Requests, Submit Settlement Realization, Adjust Ingredient Stock |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.8, Vite 7, Tailwind CSS v4, shadcn/ui + Radix UI, React Router 7, React Hook Form + Zod v4, Axios, Lucide Icons |
| **Backend** | Laravel 13, PHP 8.3+, Laravel Sanctum (SPA Cookie Auth), MySQL 8, Midtrans PHP SDK, L5-Swagger (OpenAPI) |
| **Testing & Tooling** | Pest v4 (Feature & Concurrency Suites), ESLint 9, TypeScript `tsc --noEmit`, Prettier, Headless Chromium |

---

## Repository Structure & Branches

| Branch / Path | Purpose |
| :--- | :--- |
| `main` | Project overview (`README.md`), live app previews (`docs/previews/`), and academic documentation (`docs/`) |
| `feat/backend-v2` | Laravel 13 REST API, migrations, seeders, Midtrans QRIS, and Pest test suite |
| `feat/frontend-v2` | React 19 + TypeScript + Vite SPA |
| `dev.sh` | Root convenience script to run Laravel (`:8000`) and Vite (`:5173`) concurrently |

---

## Quick Start

### Prerequisites

- **PHP 8.3+** (`pdo_mysql`, `mbstring`, `openssl`, `bcmath`, `curl`) & **Composer 2**
- **Node.js 20+** & **npm**
- **MySQL 8** running on `127.0.0.1:3306`

### 1. Backend Setup (`feat/backend-v2`)

```bash
git clone -b feat/backend-v2 git@github.com:NCodeID/IPPL.git backend
cd backend
composer install
cp .env.example .env
php artisan key:generate
# Configure DB_DATABASE, DB_USERNAME, DB_PASSWORD, and SANCTUM_STATEFUL_DOMAINS in .env
php artisan migrate --seed
php artisan serve --host=localhost --port=8000
```

### 2. Frontend Setup (`feat/frontend-v2`)

```bash
git clone -b feat/frontend-v2 git@github.com:NCodeID/IPPL.git frontend
cd frontend
npm install
npm run dev -- --host localhost --port 5173
```

Open **`http://localhost:5173/login`** in your browser.

<details>
<summary><strong>Seeded Demo Accounts (Password: <code>password</code>)</strong></summary>

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | `admin@pos.com` | `password` |
| Akuntan | `akuntan@pos.com` | `password` |
| Kasir | `kasir@pos.com` | `password` |
| Dapur | `dapur@pos.com` | `password` |
| Runner | `runner@pos.com` | `password` |
| Gudang | `gudang@pos.com` | `password` |

</details>

---

## API Reference

Interactive OpenAPI/Swagger documentation is available via `l5-swagger` on the backend (`/api/documentation`).

<details>
<summary><strong>Core REST API Endpoints</strong></summary>

| Domain | Endpoints |
| :--- | :--- |
| **Auth & RBAC** | `POST /api/login`, `POST /api/logout`, `GET /api/user`, `POST /api/register`, `apiResource /api/users`, `apiResource /api/roles`, `apiResource /api/permissions` |
| **Catalog & Stock** | `GET/POST/PUT/DELETE /api/categories`, `GET/POST/PUT/DELETE /api/products`, `PUT /api/products/{id}/recipes`, `GET /api/units`, `GET/POST/PUT/DELETE /api/ingredients`, `POST /api/ingredients/{id}/adjust-stock` |
| **Tables & Orders** | `GET/POST/PUT/DELETE /api/tables`, `GET /api/tables/summary`, `POST/PATCH/DELETE /api/tables/{id}/hold`, `GET/POST /api/orders`, `GET /api/orders/monitor`, `POST /api/orders/{id}/serve` |
| **Kitchen (KDS)** | `GET /api/kitchen/orders`, `POST /api/kitchen/orders/{id}/accept`, `POST /api/kitchen/orders/{id}/ready` |
| **Checkout & QRIS** | `GET /api/cashier/checkout`, `POST /api/orders/{id}/payments`, `GET /api/orders/{id}/payments/{payment}`, `POST /api/orders/{id}/payments/{payment}/reconcile`, `GET /api/payments/history`, `GET /api/payments/{id}/receipt` |
| **Finance & Reports** | `GET /api/finance/summary`, `GET/POST /api/finance/transactions`, `GET /api/finance/categories`, `GET /api/sales-reports`, `GET /api/best-sellers` |
| **Procurement** | `GET/POST /api/purchase-requests`, `POST /api/purchase-requests/{id}/approve\|reject`, `POST /api/purchase-requests/{id}/submit-settlement`, `GET /api/settlements`, `POST /api/settlements/{id}/complete\|revision` |

</details>

---

## Team

Developed for **CAK3BAB3 — Implementasi dan Pengujian Perangkat Lunak** at **Telkom University Surabaya** (Faculty of Informatics, 2026)  
**Lecturer**: Daud Muhajir, S.Kom., M.Kom.

| No | Name | NIM |
| :---: | :--- | :--- |
| 1 | Nayottama Lucky Mustafa | `103072430011` |
| 2 | Natan Winson Pratama | `103072400025` |
| 3 | Achbarul Filmi | `103072400166` |
| 4 | Farisa Tunnadhiroh | `103072400051` |
| 5 | Hervin Dwicahya Kusuma | `1203230125` |
