# Impal Frontend — Plan & Changelog

## Overview
`frontend/` is a standalone React SPA paired with the Laravel backend (`../backend`), which is a
Sanctum cookie-auth REST API (session-based, not token). Vite dev proxy forwards `/api` and
`/sanctum` to `http://localhost:8000`.

## Stack
- Vite 7 + React 19 + TypeScript (strict)
- React Router 7 (data router)
- Tailwind CSS v4 (`@tailwindcss/vite`)
- shadcn/ui (radix-nova preset, `neutral` base)
- Axios (shared `http` instance with `withCredentials` + XSRF cookie handling)
- Font: Plus Jakarta Sans (variable, via `@fontsource-variable/plus-jakarta-sans`)

## Decisions made (in order)
1. **Scaffold** — Vite `react-ts` with `@` path alias, ESLint (flat) + Prettier, `typecheck`/`lint`/`build` scripts.
2. **Inertia.js → dropped.** Initially paired Laravel + Inertia (backend-served shell + separate Vite).
   Abandoned for a plain React SPA because: separate repo, cross-origin duct tape (React Refresh
   preamble, `FRONTEND_URL`, allowedHosts), and Inertia fits session routing better than a token API.
   Reverted all backend Inertia changes (`inertiajs/inertia-laravel`, middleware, `app.blade.php`, web routes).
3. **shadcn/ui** — `npx shadcn init` (Vite + Tailwind v4 detected). Added `button input label card alert`.
4. **Auth** — Sanctum SPA cookie auth: `GET /api/sanctum/csrf-cookie` → `POST /api/login` → `GET /api/user` → `POST /api/logout`.
   `AuthContext` boots the session on load; `ProtectedRoute` guards app routes; `/login` is public.
5. **CSRF fix** — axios wasn't attaching `X-XSRF-TOKEN`; added `withXSRFToken: true` + an interceptor
   reading the `XSRF-TOKEN` cookie.
6. **Login UI** — replicated a Figma two-column login (left form, right art). Iterations:
   - removed Google/Facebook, Forgot Password, Sign up
   - `h-screen overflow-hidden` (100vh, no scroll)
   - centered half/half split → then reduced the art to a smaller inset panel (`lg:w-[40%]`, `h-[90%]`)
     so the login form is the focus, not the image
   - switched global font to Plus Jakarta Sans.

## Files
### Frontend (`frontend/`)
- `src/main.tsx` — `AuthProvider` > `RouterProvider`
- `src/router.tsx` — `/login` (public), `ProtectedRoute` > `AppLayout` > `Home`/`About`/`*`
- `src/lib/http.ts` — axios instance + XSRF interceptor
- `src/lib/auth.ts` — `getCsrfCookie`, `loginRequest`, `logoutRequest`, `getUser`
- `src/contexts/AuthContext.tsx` — `AuthProvider` + `useAuth`
- `src/components/ProtectedRoute.tsx` — auth gate (redirects to `/login`)
- `src/pages/Login.tsx` — Figma-styled login form
- `src/layouts/AppLayout.tsx` — nav + user name + logout
- `src/components/ui/*` — shadcn components (button, input, label, card, alert)
- `src/app.css` — Tailwind v4 + shadcn theme + Plus Jakarta Sans
- `public/images/login-art.png` (from Figma), `components.json`, `vite.config.ts` (alias + proxy)

### Backend (`../backend`) — reverted to original
- `routes/web.php` → `Route::view('/', 'welcome')`
- No Inertia package/middleware/view (all removed)

## Git
- `feat/frontend-v2`:
  - `Initial frontend scaffold`
  - `Add shadcn/ui`
- `feat/frontend-v2-login` (from `feat/frontend-v2`):
  - `Add login`
  - `Fix CSRF token handling`
- **Uncommitted (working tree):** `src/pages/Login.tsx` redesign, `src/app.css` font swap,
  `package.json`/lock font deps, `public/images/login-art.png`.

## Auth flow (endpoints)
| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/sanctum/csrf-cookie` | set XSRF + session cookies |
| POST | `/api/login` `{email,password}` | 200 `{user, role}` / 422 |
| GET | `/api/user` (auth) | current user with `role.permissions` |
| POST | `/api/logout` (auth) | invalidate session |

Test creds (seeded): `admin@pos.com` / `password`.

## Run
```bash
# backend
cd backend && php artisan serve
# frontend
cd frontend && npm run dev   # http://localhost:5173
```
Login page: `http://localhost:5173/login` (unauthenticated visits to `/` redirect here).
