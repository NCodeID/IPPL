import axios, { isAxiosError } from 'axios'

const XSRF_TOKEN_REGEX = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/

const AUTH_ENDPOINTS = ['/api/login', '/api/user', '/api/sanctum/csrf-cookie']

type UnauthorizedHandler = () => void
let unauthorizedHandler: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler
}

export function hasXsrfCookie(): boolean {
  if (typeof document === 'undefined') return false
  return XSRF_TOKEN_REGEX.test(document.cookie)
}

// Session/cookie auth (Sanctum SPA). Cookies are sent on every request; the
// X-XSRF-TOKEN header is derived from the XSRF-TOKEN cookie.
export const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  withXSRFToken: true,
  headers: { Accept: 'application/json' },
})

http.interceptors.request.use((config) => {
  const match = document.cookie.match(XSRF_TOKEN_REGEX)
  if (match) {
    config.headers.set('X-XSRF-TOKEN', decodeURIComponent(match[1]))
  }
  return config
})

// On an expired/invalid session (401), CSRF token (419), or a deactivated account
// (403) outside the auth bootstrap endpoints, return to the login screen.
http.interceptors.response.use(
  (response) => response,
  (error) => {
    if (isAxiosError(error)) {
      const status = error.response?.status
      const url = error.config?.url ?? ''
      const isAuthEndpoint = AUTH_ENDPOINTS.some((path) => url.includes(path))
      const deactivated =
        status === 403 && error.response?.data?.message === 'Akun tidak dapat dipakai.'
      if ((status === 401 || status === 419 || deactivated) && !isAuthEndpoint) {
        unauthorizedHandler?.()
      }
    }
    return Promise.reject(error)
  },
)
