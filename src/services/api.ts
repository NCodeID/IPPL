
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? ''
const CSRF_COOKIE_URL = '/api/sanctum/csrf-cookie'

function getXsrfToken(): string | null {
  const cookie = document.cookie
    .split('; ')
    .find((item) => item.startsWith('XSRF-TOKEN='))

  if (!cookie) return null

  return decodeURIComponent(cookie.substring('XSRF-TOKEN='.length))
}

async function ensureCsrfCookie(): Promise<string> {
  const response = await fetch(CSRF_COOKIE_URL, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    throw new Error(`Gagal mengambil CSRF cookie: ${response.status}`)
  }

  const token = getXsrfToken()

  if (!token) {
    throw new Error('CSRF token tidak ditemukan')
  }

  return token
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase()
  const headers = new Headers(options.headers)

  headers.set('Accept', 'application/json')

  try {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      const token = await ensureCsrfCookie()
      headers.set('X-XSRF-TOKEN', token)
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      method,
      credentials: 'include',
      headers,
    })

    const data = await response.json().catch(() => null)

    if (!response.ok) {
      throw new Error(
        data?.message ?? `API request failed: ${response.status}`,
      )
    }

    return data as T
  } catch (err) {
    if (err instanceof TypeError) {
      throw new Error(
        'Backend tidak dapat dijangkau. Periksa koneksi server API.',
      )
    }

    throw err
  }
}
