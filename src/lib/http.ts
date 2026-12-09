import axios from 'axios'

// Session/cookie auth (Sanctum SPA). Cookies are sent on every request; the
// X-XSRF-TOKEN header is derived from the XSRF-TOKEN cookie.
export const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  withXSRFToken: true,
  headers: { Accept: 'application/json' },
})

http.interceptors.request.use((config) => {
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/)
  if (match) {
    config.headers.set('X-XSRF-TOKEN', decodeURIComponent(match[1]))
  }
  return config
})
