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
  <em>Admin Dashboard — Live sales overview, table status, and recent orders.</em>
</p>

---

## App Preview

<table>
  <tr>
    <td width="50%">
      <img src="docs/previews/login.png" alt="RestoNexa Login" />
      <p align="center"><strong>Login</strong> — Secure role-based sign-in with clean split-screen layout</p>
    </td>
    <td width="50%">
      <img src="docs/previews/kasir-pos.png" alt="Kasir POS Terminal" />
      <p align="center"><strong>Cashier POS</strong> — Take orders, hold tables, accept Cash or QRIS, and print receipts</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/dapur-kds.png" alt="Dapur Kitchen Display" />
      <p align="center"><strong>Kitchen Queue</strong> — Live incoming orders with quick cook and ready updates</p>
    </td>
    <td width="50%">
      <img src="docs/previews/runner-tables.png" alt="Runner Floor Workspace" />
      <p align="center"><strong>Runner Floor</strong> — Live table status, dine-in orders, and one-tap serving</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/previews/akuntan-finance.png" alt="Akuntan Financial Ledger" />
      <p align="center"><strong>Accountant Ledger</strong> — Daily cash flow, payment breakdown, and purchase approvals</p>
    </td>
    <td width="50%">
      <img src="docs/previews/gudang-procurement.png" alt="Gudang Procurement" />
      <p align="center"><strong>Warehouse &amp; Stock</strong> — Purchase requests, expense settlements, and live stock tracking</p>
    </td>
  </tr>
</table>

---

## Key Features

- **POS & Dining Floor**:
  - Create dine-in and takeaway orders with automatic stock checks before sending to the kitchen.
  - Temporary 10-minute table holds with auto-renewal so two staff members never double-book a table.
  - Live table status tracking (`Available`, `Processing`, `Occupied`) and table management.
- **Kitchen Queue**:
  - Clear two-step kitchen board (`Incoming` → `Cooking`) that auto-refreshes every 15 seconds.
  - Instant status updates synced to Runner and Cashier screens.
- **Payments & Midtrans QRIS**:
  - Automatic bill totals with service charge (5%) and PB1 tax (10%).
  - Cash payments with instant change calculation and printable receipts.
  - Midtrans QRIS support with automatic payment status checks.
- **Inventory & Procurement**:
  - Ingredient stock automatically decreases when orders are placed and increases when purchases settle.
  - Link menu items to ingredient recipes so out-of-stock dishes are blocked automatically.
  - Full Purchase Request and expense settlement workflow between Warehouse and Accountant.
- **Financial Ledger & Analytics**:
  - Automatic cash-in/out entries from sales and purchases, plus manual cash transaction recording.
  - Daily sales reports and best-selling menu analytics.
- **Role-Based Access**:
  - One `/dashboard` route that adapts automatically to each of the 6 staff roles, with full User, Role, and Permission management.

---

## Workflow & Architecture

```mermaid
flowchart LR
    K["Cashier / Runner<br/>Hold Table & Place Order"] --> D["Kitchen<br/>Cook & Mark Ready"]
    D --> R["Runner / Cashier<br/>Serve to Table"]
    R --> P["Cashier / Admin<br/>Cash or QRIS Payment"]
    P --> A["Accountant & Admin<br/>Cash Ledger & Reports"]
    G["Warehouse<br/>Purchase Request & Settlement"] --> A
    A --> I["Stock Updated<br/>Menu Availability Synced"]
```

---

## RBAC Matrix

| Role | Layout | Main Responsibilities |
| :--- | :--- | :--- |
| `admin` | Sidebar | Full overview, orders & checkout, table management, finance, reports, menu & stock CRUD, users & roles |
| `akuntan` | Sidebar | Cash ledger, payment history, sales reports, best sellers, purchase & settlement approvals |
| `kasir` | Command Rail | Checkout (Cash/QRIS), new orders, table holds, order monitoring, receipts |
| `dapur` | Single Screen | Live incoming kitchen queue and cooking status updates |
| `runner` | Single Screen | Live table floor grid, dine-in orders, and serving ready dishes |
| `gudang` | Single Screen | Purchase requests, expense settlement entry, and ingredient stock adjustments |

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
