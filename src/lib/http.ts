import axios from 'axios'

// Session/cookie auth (Sanctum SPA). Same-origin via the Vite proxy, so axios
// automatically sends the X-XSRF-TOKEN header from the XSRF-TOKEN cookie.
export const http = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '',
  withCredentials: true,
  headers: { Accept: 'application/json' },
})
