import { isAxiosError } from 'axios'
import { z } from 'zod'

const emailValidator = z.email()
const emailValidationCache = new Map<string, boolean>()
const MAX_EMAIL_CACHE_SIZE = 100

function isValidEmail(value: string): boolean {
  const cached = emailValidationCache.get(value)
  if (cached !== undefined) {
    return cached
  }
  const result = emailValidator.safeParse(value).success
  if (emailValidationCache.size >= MAX_EMAIL_CACHE_SIZE) {
    emailValidationCache.clear()
  }
  emailValidationCache.set(value, result)
  return result
}

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email wajib diisi.')
    .max(254, 'Email maksimal 254 karakter.')
    .refine(isValidEmail, 'Format email tidak valid. Contoh: contoh@pos.com'),
  password: z
    .string()
    .min(1, 'Password wajib diisi.')
    .max(128, 'Password maksimal 128 karakter.'),
})

export type LoginFormValues = z.infer<typeof loginSchema>

export const laravelErrorResponseSchema = z.object({
  message: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
})

export interface ParsedLoginApiError {
  fieldErrors?: Partial<Record<'email' | 'password', string>>
  rootError?: string
}

/**
 * Normalizes Laravel / Axios login errors into field-level or root form errors.
 */
export function parseLoginApiError(err: unknown): ParsedLoginApiError {
  if (!isAxiosError(err) || !err.response) {
    return {
      rootError: 'Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.',
    }
  }

  const { status, data } = err.response
  const parsed = laravelErrorResponseSchema.safeParse(data)
  const payload = parsed.success ? parsed.data : undefined

  if (status === 422) {
    const emailError = payload?.errors?.email?.[0]
    const passwordError = payload?.errors?.password?.[0]

    if (emailError || passwordError) {
      return {
        fieldErrors: {
          ...(emailError ? { email: emailError } : {}),
          ...(passwordError ? { password: passwordError } : {}),
        },
      }
    }

    return {
      rootError: payload?.message ?? 'Email atau password tidak valid.',
    }
  }

  if (status === 429) {
    return {
      rootError: 'Terlalu banyak percobaan login. Silakan tunggu beberapa saat.',
    }
  }

  if (status === 403) {
    return {
      rootError: payload?.message ?? 'Akun Anda tidak aktif atau tidak memiliki akses.',
    }
  }

  if (status === 401) {
    return {
      rootError: payload?.message ?? 'Email atau password tidak valid.',
    }
  }

  return {
    rootError: 'Tidak dapat terhubung ke server. Periksa koneksi Anda dan coba lagi.',
  }
}
