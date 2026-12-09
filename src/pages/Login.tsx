import { useEffect, useState } from 'react'
import { preload } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { zodResolver } from '@hookform/resolvers/zod'
import AlertCircle from 'lucide-react/icons/alert-circle'
import EyeOff from 'lucide-react/icons/eye-off'
import Loader2 from 'lucide-react/icons/loader-2'
import { useForm } from 'react-hook-form'
import eyeIcon from '@/assets/images/eye-icon.svg'
import loginBanner960Avif from '@/assets/images/login-banner-960.avif'
import loginBanner1600Avif from '@/assets/images/login-banner-1600.avif'
import loginBanner960Webp from '@/assets/images/login-banner-960.webp'
import loginBanner1600Webp from '@/assets/images/login-banner-1600.webp'
import loginLogoMark from '@/assets/images/login-logo-mark.svg'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { canAccessPath } from '@/config/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { ensureCsrfCookie } from '@/lib/auth'
import { preloadAuthenticatedApp } from '@/router'
import { loginSchema, parseLoginApiError, type LoginFormValues } from '@/schemas/auth'

interface LocationState {
  from?: { pathname?: string }
}

const BANNER_SIZES = '(min-width: 1024px) 58vw, 0px'
const BANNER_AVIF_SRCSET = `${loginBanner960Avif} 960w, ${loginBanner1600Avif} 1600w`
const BANNER_WEBP_SRCSET = `${loginBanner960Webp} 960w, ${loginBanner1600Webp} 1600w`

const loginBanner = (
  <div className="relative hidden flex-1 flex-col items-center justify-between overflow-hidden px-12 py-10 lg:flex">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <picture className="absolute inset-0 size-full">
        <source type="image/avif" srcSet={BANNER_AVIF_SRCSET} sizes={BANNER_SIZES} />
        <source type="image/webp" srcSet={BANNER_WEBP_SRCSET} sizes={BANNER_SIZES} />
        <img
          src={loginBanner1600Webp}
          alt=""
          width={1600}
          height={1067}
          fetchPriority="high"
          decoding="async"
          className="size-full object-cover brightness-[0.8] contrast-[0.95] saturate-[0.85]"
        />
      </picture>
      <div className="absolute inset-0 bg-[#0B2016]/55" />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0B2016]/80 via-[#0B2016]/25 to-[#0B2016]/85" />
    </div>

    <div className="relative z-10 flex flex-col items-center text-center">
      <div className="flex items-center justify-center gap-2.5">
        <img
          src={loginLogoMark}
          alt=""
          width={22}
          height={21}
          decoding="async"
          className="h-[21.35px] w-[22px] shrink-0 opacity-95"
        />
        <span className="text-[20px] font-medium leading-6 text-[#F4F7F4]">RestoNexa</span>
      </div>
      <div className="mt-5 h-px w-12 bg-brand-mint/50" />
      <h2 className="mt-6 max-w-[520px] font-serif text-[clamp(2.25rem,3.5vw,3.5rem)] font-medium leading-[1.08] tracking-[-0.03em] text-[#F4F7F4]/95 [text-shadow:0_2px_20px_rgba(0,0,0,0.45)]">
        Kelola Restoran
        <br />
        Lebih Efisien
      </h2>
    </div>

    <p className="relative z-10 max-w-[540px] text-center text-[14px] leading-[20px] tracking-[-0.02em] text-[#F4F7F4]/80">
      Pantau pesanan, ketersediaan meja, dan transaksi kasir RestoNexa.
    </p>
  </div>
)

const mobileBrandHeader = (
  <div className="flex items-center justify-center gap-2 lg:hidden">
    <span className="text-base font-semibold text-primary">RestoNexa</span>
  </div>
)

const loginFormHeader = (
  <div className="flex flex-col items-center gap-2.5 text-center">
    <h1 className="font-serif text-[40px] font-semibold leading-[1.2] tracking-[-0.04em] text-foreground sm:text-[48px] sm:leading-[60px]">
      Welcome Back
    </h1>
    <p className="text-[14px] leading-[20px] tracking-[-0.02em] text-muted-foreground">
      Silakan masukkan email dan password yang diberikan admin untuk mengakses akun Anda.
    </p>
  </div>
)

const loginFooter = (
  <p className="absolute inset-x-0 bottom-6 text-center text-[12px] text-ink-muted">
    © 2026 RestoNexa. Penyelesaian tugas IMPAL
  </p>
)

const alertIcon = <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
const eyeIconImg = (
  <img src={eyeIcon} alt="" width={20} height={20} decoding="async" className="size-5 shrink-0" />
)
const eyeOffIcon = <EyeOff className="size-5 shrink-0" aria-hidden="true" />
const submitLoadingContent = (
  <>
    <span className="inline-flex animate-spin" aria-hidden="true">
      <Loader2 className="size-4" aria-hidden="true" />
    </span>
    <span>Memproses…</span>
  </>
)

function warmCsrfCookie(): void {
  void ensureCsrfCookie()
}

export default function Login() {
  preload(loginBanner1600Avif, {
    as: 'image',
    type: 'image/avif',
    imageSrcSet: BANNER_AVIF_SRCSET,
    imageSizes: BANNER_SIZES,
    media: '(min-width: 1024px)',
    fetchPriority: 'high',
  })

  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const rawFrom = (location.state as LocationState | null)?.from?.pathname

  const [showPassword, setShowPassword] = useState(false)

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onTouched',
    reValidateMode: 'onChange',
  })

  useEffect(() => {
    if (!user) return
    const target = rawFrom && canAccessPath(user, rawFrom) ? rawFrom : '/dashboard'
    navigate(target, { replace: true })
  }, [user, rawFrom, navigate])

  async function onSubmit(values: LoginFormValues) {
    clearErrors('root')
    try {
      const authenticatedUser = await login(values.email.trim().toLowerCase(), values.password)
      const target =
        rawFrom && canAccessPath(authenticatedUser, rawFrom) ? rawFrom : '/dashboard'
      navigate(target, { replace: true })
    } catch (err) {
      const parsedError = parseLoginApiError(err)

      if (parsedError.fieldErrors) {
        let focused = false
        for (const field of ['email', 'password'] as const) {
          const message = parsedError.fieldErrors[field]
          if (message) {
            setError(field, { type: 'server', message }, { shouldFocus: !focused })
            focused = true
          }
        }
      }

      if (parsedError.rootError) {
        setError('root', { type: 'server', message: parsedError.rootError })
      }
    }
  }

  return (
    <div className="flex min-h-screen w-full bg-background lg:h-screen lg:overflow-hidden">
      {loginBanner}

      {/* Right: login form */}
      <div className="relative flex w-full flex-col items-center justify-center bg-background px-6 py-12 sm:px-12 lg:w-[42%] lg:min-w-[460px] lg:max-w-[600px] lg:px-14">
        <div className="flex w-full max-w-[420px] flex-col gap-8 rounded-xl border border-border bg-card p-7 sm:p-10">
          {mobileBrandHeader}
          {loginFormHeader}

          <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex w-full flex-col gap-8">
            {errors.root?.message ? (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-2.5 rounded-[4px] border border-destructive/30 bg-status-error-bg px-3.5 py-2.5 text-[13px] leading-5 text-destructive"
              >
                {alertIcon}
                <span>{errors.root.message}</span>
              </div>
            ) : null}

            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="email"
                  className="text-[14px] font-medium leading-[20px] tracking-[-0.02em] text-foreground"
                >
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  disabled={isSubmitting}
                  placeholder="contoh@pos.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  onFocus={warmCsrfCookie}
                  {...register('email', {
                    onChange: () => clearErrors('root'),
                  })}
                  className="h-12 rounded-[4px] border-border bg-card px-4 py-3.5 text-[14px] text-foreground shadow-none placeholder:text-ink-muted focus-visible:border-primary focus-visible:ring-brand-accent/20 aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive/15 md:text-[14px]"
                />
                {errors.email?.message ? (
                  <p id="email-error" role="alert" className="text-[13px] leading-5 text-destructive">
                    {errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                <Label
                  htmlFor="password"
                  className="text-[14px] font-medium leading-[20px] tracking-[-0.02em] text-foreground"
                >
                  Password
                </Label>
                <div className="relative flex items-center">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isSubmitting}
                    placeholder="Masukkan password Anda"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    onFocus={warmCsrfCookie}
                    {...register('password', {
                      onChange: () => clearErrors('root'),
                    })}
                    className="h-12 rounded-[4px] border-border bg-card py-3.5 pl-4 pr-11 text-[14px] text-foreground shadow-none placeholder:text-ink-muted focus-visible:border-primary focus-visible:ring-brand-accent/20 aria-invalid:border-destructive aria-invalid:focus-visible:border-destructive aria-invalid:focus-visible:ring-destructive/15 md:text-[14px]"
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    aria-pressed={showPassword}
                    className="absolute right-3.5 inline-flex items-center justify-center rounded-sm text-ink-muted transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/25 disabled:pointer-events-none disabled:opacity-50"
                  >
                    {showPassword ? eyeOffIcon : eyeIconImg}
                  </button>
                </div>
                {errors.password?.message ? (
                  <p
                    id="password-error"
                    role="alert"
                    className="text-[13px] leading-5 text-destructive"
                  >
                    {errors.password.message}
                  </p>
                ) : null}
              </div>
            </div>

            <Button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              onMouseEnter={preloadAuthenticatedApp}
              onFocus={preloadAuthenticatedApp}
              className="h-12 w-full rounded-[4px] bg-primary px-4 py-3 text-[14px] font-semibold leading-6 tracking-[-0.02em] text-primary-foreground hover:bg-brand-hover"
            >
              {isSubmitting ? submitLoadingContent : 'Sign In'}
            </Button>
          </form>
        </div>

        {loginFooter}
      </div>
    </div>
  )
}
