import axios from 'axios'

const XSRF_TOKEN_REGEX = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/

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
