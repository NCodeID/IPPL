import { http } from './http'

export interface Role {
  id: number
  name: string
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

export async function getCsrfCookie(): Promise<void> {
  await http.get('/api/sanctum/csrf-cookie')
}

export async function loginRequest(email: string, password: string): Promise<LoginResponse> {
  const { data } = await http.post<LoginResponse>('/api/login', { email, password })
  return data
}

export async function logoutRequest(): Promise<void> {
  await http.post('/api/logout')
}

export async function getUser(): Promise<AuthUser> {
  const { data } = await http.get<AuthUser>('/api/user')
  return data
}
