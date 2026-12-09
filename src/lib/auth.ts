import { isAxiosError } from 'axios'
import { hasXsrfCookie, http } from './http'

export interface Permission {
  id: number
  name: string
  description?: string | null
}

export interface Role {
  id: number
  name: string
  permissions?: Permission[]
}

export interface AuthUser {
  id: number
  name: string
  email: string
  role: Role | null
  is_active: boolean
  [key: string]: unknown
}

interface LoginResponse {
  user: AuthUser
  role: Role | null
}

let inflightCsrfPromise: Promise<void> | null = null
let inflightInitialUserPromise: Promise<AuthUser | null> | null = null

export async function getCsrfCookie(): Promise<void> {
  await http.get('/api/sanctum/csrf-cookie')
}

export function ensureCsrfCookie(force = false): Promise<void> {
  if (!force && hasXsrfCookie()) {
    return Promise.resolve()
  }
  if (!inflightCsrfPromise) {
    inflightCsrfPromise = getCsrfCookie().finally(() => {
      inflightCsrfPromise = null
    })
  }
  return inflightCsrfPromise
}

export async function loginRequest(email: string, password: string): Promise<LoginResponse> {
  try {
    const { data } = await http.post<LoginResponse>('/api/login', { email, password })
    return data
  } catch (err) {
    if (isAxiosError(err) && err.response?.status === 419) {
      await ensureCsrfCookie(true)
      const { data } = await http.post<LoginResponse>('/api/login', { email, password })
      return data
    }
    throw err
  }
}

export async function logoutRequest(): Promise<void> {
  try {
    await ensureCsrfCookie(true)
    await http.post('/api/logout')
  } finally {
    inflightCsrfPromise = null
  }
}

export async function getUser(): Promise<AuthUser> {
  const { data } = await http.get<AuthUser>('/api/user')
  return data
}

export function getInitialUser(): Promise<AuthUser | null> {
  if (!inflightInitialUserPromise) {
    inflightInitialUserPromise = getUser()
      .catch(() => null)
      .finally(() => {
        inflightInitialUserPromise = null
      })
  }
  return inflightInitialUserPromise
}
