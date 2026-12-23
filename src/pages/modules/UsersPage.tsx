import { useCallback, useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import AlertTriangle from 'lucide-react/icons/alert-triangle'
import CheckCircle2 from 'lucide-react/icons/check-circle-2'
import Info from 'lucide-react/icons/info'
import Plus from 'lucide-react/icons/plus'
import RefreshCw from 'lucide-react/icons/refresh-cw'
import Trash2 from 'lucide-react/icons/trash-2'
import X from 'lucide-react/icons/x'
import { PageHeader } from '@/components/PageHeader'
import { Skeleton } from '@/components/Skeleton'
import { StatusBadge } from '@/components/StatusBadge'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'
import {
  createRole,
  deleteRole,
  fetchPermissionDetail,
  fetchPermissions,
  fetchRoles,
  registerUser,
  updateRole,
  type RbacPermission,
  type RbacPermissionDetail,
  type RbacRole,
  type RegisteredUserResponse,
} from '@/lib/adminApi'
import { isRequestCanceled } from '@/lib/dashboardApi'
import { extractApiErrorMessage } from '@/lib/kasirApi'

const USERS_TABS: readonly WorkspaceTabItem[] = [
  { id: 'users', label: 'Registrasi pengguna' },
  { id: 'roles', label: 'Role & permission' },
]

const CORE_ROLES = new Set(['admin', 'akuntan', 'kasir', 'dapur', 'runner', 'gudang'])

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama minimal 2 karakter').max(255, 'Nama maksimal 255 karakter'),
    email: z.string().trim().email('Format email tidak valid'),
    password: z.string().min(8, 'Kata sandi minimal 8 karakter'),
    password_confirmation: z.string().min(8, 'Konfirmasi kata sandi minimal 8 karakter'),
    role_id: z.string().optional(),
  })
  .refine((data) => data.password === data.password_confirmation, {
    message: 'Konfirmasi kata sandi tidak cocok',
    path: ['password_confirmation'],
  })

type RegisterFormValues = z.infer<typeof registerSchema>

const alertIcon = <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
const checkIcon = <CheckCircle2 className="size-4 shrink-0 text-status-success" aria-hidden="true" />
const plusIcon = <Plus className="size-3.5" aria-hidden="true" />
const trashIcon = <Trash2 className="size-3.5" aria-hidden="true" />

export default function UsersPage() {
  const [activeTab, setActiveTab] = useUrlTab(USERS_TABS)
  const [refreshTick, setRefreshTick] = useState(0)

  const [roles, setRoles] = useState<RbacRole[]>([])
  const [permissions, setPermissions] = useState<RbacPermission[]>([])
  const [rbacLoading, setRbacLoading] = useState(true)
  const [rbacError, setRbacError] = useState<string | null>(null)

  const [createdUsers, setCreatedUsers] = useState<RegisteredUserResponse['user'][]>([])
  const [registerNotice, setRegisterNotice] = useState<string | null>(null)
  const [registerError, setRegisterError] = useState<string | null>(null)

  // Role editor state
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null)
  const [editRoleName, setEditRoleName] = useState('')
  const [editPermissionIds, setEditPermissionIds] = useState<number[]>([])
  const [savingRole, setSavingRole] = useState(false)
  const [deletingRoleId, setDeletingRoleId] = useState<number | null>(null)

  const [newRoleName, setNewRoleName] = useState('')
  const [creatingRole, setCreatingRole] = useState(false)
  const [roleNotice, setRoleNotice] = useState<string | null>(null)
  const [roleActionError, setRoleActionError] = useState<string | null>(null)

  const [inspectedPerm, setInspectedPerm] = useState<RbacPermissionDetail | null>(null)
  const [permDetailLoading, setPermDetailLoading] = useState(false)
  const [permDetailError, setPermDetailError] = useState<string | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      name: '',
      email: '',
      password: '',
      password_confirmation: '',
      role_id: '',
    },
  })

  const triggerRefresh = useCallback(() => {
    setRefreshTick((prev) => prev + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setRbacLoading(true)
    setRbacError(null)

    Promise.all([
      fetchRoles({ per_page: 50 }, controller.signal),
      fetchPermissions({ per_page: 100 }, controller.signal),
    ])
      .then(([rolesRes, permsRes]) => {
        if (controller.signal.aborted) return
        setRoles(rolesRes.data)
        setPermissions(permsRes.data)
        setSelectedRoleId((prev) =>
          prev && rolesRes.data.some((r) => r.id === prev) ? prev : (rolesRes.data[0]?.id ?? null),
        )
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isRequestCanceled(err)) {
          setRbacError(extractApiErrorMessage(err, 'Gagal memuat data role dan permission.'))
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRbacLoading(false)
      })

    return () => controller.abort()
  }, [refreshTick])

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  )

  useEffect(() => {
    if (!selectedRole) {
      setEditRoleName('')
      setEditPermissionIds([])
      return
    }
    setEditRoleName(selectedRole.name)
    setEditPermissionIds((selectedRole.permissions ?? []).map((p) => p.id))
    setRoleActionError(null)
  }, [selectedRole])

  const onSubmitRegister = async (values: RegisterFormValues) => {
    setRegisterError(null)
    setRegisterNotice(null)
    try {
      const roleIdNum = values.role_id ? Number(values.role_id) : undefined
      const res = await registerUser({
        name: values.name,
        email: values.email,
        password: values.password,
        password_confirmation: values.password_confirmation,
        ...(roleIdNum ? { role_id: roleIdNum } : {}),
      })
      setCreatedUsers((prev) => [res.user, ...prev])
      setRegisterNotice(`Akun ${res.user.name} (${res.user.email}) berhasil didaftarkan.`)
      reset()
    } catch (err) {
      setRegisterError(extractApiErrorMessage(err, 'Gagal mendaftarkan pengguna baru.'))
    }
  }

  const handleCreateRole = async (event: React.FormEvent) => {
    event.preventDefault()
    const trimmed = newRoleName.trim()
    if (!trimmed || creatingRole) return
    setCreatingRole(true)
    setRoleActionError(null)
    setRoleNotice(null)
    try {
      const created = await createRole(trimmed)
      setNewRoleName('')
      setSelectedRoleId(created.id)
      setRoleNotice(`Role "${created.name}" berhasil dibuat.`)
      triggerRefresh()
    } catch (err) {
      setRoleActionError(extractApiErrorMessage(err, 'Gagal membuat role baru.'))
    } finally {
      setCreatingRole(false)
    }
  }

  const handleInspectPermission = async (permissionId: number) => {
    setPermDetailLoading(true)
    setPermDetailError(null)
    try {
      const detail = await fetchPermissionDetail(permissionId)
      setInspectedPerm(detail)
    } catch (err) {
      setPermDetailError(extractApiErrorMessage(err, 'Gagal memuat detail permission.'))
    } finally {
      setPermDetailLoading(false)
    }
  }

  const togglePermission = (permissionId: number) => {
    setEditPermissionIds((prev) =>
      prev.includes(permissionId)
        ? prev.filter((id) => id !== permissionId)
        : [...prev, permissionId],
    )
  }

  const handleSaveRole = async () => {
    if (!selectedRole || savingRole) return
    const trimmedName = editRoleName.trim()
    if (!trimmedName) {
      setRoleActionError('Nama role tidak boleh kosong.')
      return
    }
    setSavingRole(true)
    setRoleActionError(null)
    setRoleNotice(null)
    try {
      const updated = await updateRole(selectedRole.id, {
        name: trimmedName,
        permissions: editPermissionIds,
      })
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      setRoleNotice(`Perubahan role "${updated.name}" berhasil disimpan.`)
    } catch (err) {
      setRoleActionError(extractApiErrorMessage(err, 'Gagal memperbarui role.'))
    } finally {
      setSavingRole(false)
    }
  }

  const handleDeleteRole = async (role: RbacRole) => {
    if (deletingRoleId !== null || CORE_ROLES.has(role.name)) return
    setDeletingRoleId(role.id)
    setRoleActionError(null)
    setRoleNotice(null)
    try {
      await deleteRole(role.id)
      setRoleNotice(`Role "${role.name}" berhasil dihapus.`)
      triggerRefresh()
    } catch (err) {
      setRoleActionError(extractApiErrorMessage(err, 'Gagal menghapus role.'))
    } finally {
      setDeletingRoleId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="User & Hak Akses"
        subtitle="Kelola registrasi akun staf, peran, dan pemetaan izin akses."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={rbacLoading}
            onClick={triggerRefresh}
            className="h-8 cursor-pointer gap-1.5 rounded-lg border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <span className={rbacLoading ? 'inline-flex animate-spin' : 'inline-flex'}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
            </span>
            <span>Muat ulang</span>
          </Button>
        }
      />

      <WorkspaceTabs
        tabs={USERS_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab pengguna dan hak akses"
      />

      {rbacError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            {alertIcon}
            <span>{rbacError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={triggerRefresh}
            className="h-7 cursor-pointer rounded-md border-destructive/30 bg-card px-2.5 text-xs font-medium text-destructive"
          >
            Coba lagi
          </Button>
        </div>
      ) : null}

      {activeTab === 'users' ? (
        <div
          role="tabpanel"
          id="tabpanel-users"
          aria-labelledby="tab-users"
          className="grid gap-6 lg:grid-cols-12"
        >
          <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
            <div className="border-b border-border bg-secondary/45 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">Registrasi akun staf baru</h2>
            </div>

            <form onSubmit={handleSubmit(onSubmitRegister)} noValidate className="space-y-4 p-5">
              {registerNotice ? (
                <div className="flex items-center gap-2 rounded-md border border-status-success/30 bg-status-success-bg px-3.5 py-2.5 text-xs font-medium text-foreground">
                  {checkIcon}
                  <span>{registerNotice}</span>
                </div>
              ) : null}

              {registerError ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-md border border-destructive/30 bg-status-error-bg px-3.5 py-2.5 text-xs text-destructive"
                >
                  {alertIcon}
                  <span>{registerError}</span>
                </div>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-name" className="text-xs font-medium">
                    Nama lengkap
                  </Label>
                  <Input
                    id="reg-name"
                    type="text"
                    placeholder="cth. Budi Santoso"
                    aria-invalid={Boolean(errors.name)}
                    aria-describedby={errors.name ? 'reg-name-error' : undefined}
                    className="h-9 bg-card text-sm"
                    {...register('name')}
                  />
                  {errors.name ? (
                    <p id="reg-name-error" className="text-xs text-destructive">
                      {errors.name.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-email" className="text-xs font-medium">
                    Email
                  </Label>
                  <Input
                    id="reg-email"
                    type="email"
                    placeholder="cth. budi@pos.com"
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'reg-email-error' : undefined}
                    className="h-9 bg-card text-sm"
                    {...register('email')}
                  />
                  {errors.email ? (
                    <p id="reg-email-error" className="text-xs text-destructive">
                      {errors.email.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="reg-password" className="text-xs font-medium">
                    Kata sandi
                  </Label>
                  <Input
                    id="reg-password"
                    type="password"
                    placeholder="Minimal 8 karakter"
                    aria-invalid={Boolean(errors.password)}
                    aria-describedby={errors.password ? 'reg-password-error' : undefined}
                    className="h-9 bg-card text-sm"
                    {...register('password')}
                  />
                  {errors.password ? (
                    <p id="reg-password-error" className="text-xs text-destructive">
                      {errors.password.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="reg-password-confirm" className="text-xs font-medium">
                    Konfirmasi kata sandi
                  </Label>
                  <Input
                    id="reg-password-confirm"
                    type="password"
                    placeholder="Ulangi kata sandi"
                    aria-invalid={Boolean(errors.password_confirmation)}
                    aria-describedby={
                      errors.password_confirmation ? 'reg-password-confirm-error' : undefined
                    }
                    className="h-9 bg-card text-sm"
                    {...register('password_confirmation')}
                  />
                  {errors.password_confirmation ? (
                    <p id="reg-password-confirm-error" className="text-xs text-destructive">
                      {errors.password_confirmation.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reg-role" className="text-xs font-medium">
                  Role operasional
                </Label>
                <select
                  id="reg-role"
                  className="h-9 w-full cursor-pointer rounded-md border border-input bg-card px-3 text-sm text-foreground"
                  {...register('role_id')}
                >
                  <option value="">Default (kasir)</option>
                  {roles.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="h-9 cursor-pointer rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                >
                  {isSubmitting ? 'Mendaftarkan...' : 'Daftarkan akun'}
                </Button>
              </div>
            </form>
          </section>

          <section className="overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
            <div className="border-b border-border bg-secondary/45 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Akun baru dibuat sesi ini ({createdUsers.length})
              </h2>
            </div>
            {createdUsers.length === 0 ? (
              <p className="p-6 text-xs text-muted-foreground">
                Akun staf yang baru Anda daftarkan akan muncul di sini sebagai konfirmasi.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {createdUsers.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{u.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                    </div>
                    <StatusBadge variant="brand" label={u.role?.name ?? 'kasir'} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}

      {activeTab === 'roles' ? (
        <div
          role="tabpanel"
          id="tabpanel-roles"
          aria-labelledby="tab-roles"
          className="space-y-4"
        >
          {roleNotice ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-status-success/30 bg-status-success-bg px-4 py-3 text-xs font-medium text-foreground">
              <div className="flex items-center gap-2">
                {checkIcon}
                <span>{roleNotice}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRoleNotice(null)}
                className="h-7 cursor-pointer rounded border-border bg-card px-2.5 text-xs"
              >
                Tutup
              </Button>
            </div>
          ) : null}

          {roleActionError ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-status-error-bg px-4 py-3 text-xs text-destructive"
            >
              {alertIcon}
              <span>{roleActionError}</span>
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: Roles list + create form */}
            <section className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-5">
              <div className="border-b border-border bg-secondary/45 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-foreground">
                  Daftar role ({roles.length})
                </h2>
              </div>

              <form
                onSubmit={handleCreateRole}
                className="flex items-center gap-2 border-b border-border p-4"
              >
                <Input
                  type="text"
                  value={newRoleName}
                  onChange={(event) => setNewRoleName(event.target.value)}
                  placeholder="Nama role baru (cth. supervisor)"
                  aria-label="Nama role baru"
                  className="h-8 bg-card text-xs"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={creatingRole || !newRoleName.trim()}
                  className="h-8 shrink-0 cursor-pointer gap-1 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                >
                  {plusIcon}
                  <span>Tambah</span>
                </Button>
              </form>

              {rbacLoading && roles.length === 0 ? (
                <div className="space-y-2 p-4">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {roles.map((role) => {
                    const isSelected = role.id === selectedRoleId
                    const isCore = CORE_ROLES.has(role.name)
                    return (
                      <div
                        key={role.id}
                        className={
                          isSelected
                            ? 'flex items-center justify-between gap-2 bg-secondary/75 px-4 py-3'
                            : 'flex items-center justify-between gap-2 px-4 py-3 hover:bg-secondary/35'
                        }
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedRoleId(role.id)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <p className="truncate text-sm font-semibold text-foreground">
                            {role.name}
                          </p>
                          <p className="text-[11px] tabular-nums text-muted-foreground">
                            {(role.permissions ?? []).length} permission
                          </p>
                        </button>
                        {!isCore ? (
                          <button
                            type="button"
                            disabled={deletingRoleId === role.id}
                            onClick={() => void handleDeleteRole(role)}
                            aria-label={`Hapus role ${role.name}`}
                            className="inline-flex size-7 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-status-error-bg hover:text-destructive disabled:opacity-50"
                          >
                            {trashIcon}
                          </button>
                        ) : (
                          <span className="text-[10px] font-medium text-ink-muted">Sistem</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </section>

            {/* Right: Permission matrix for selected role */}
            <section className="flex flex-col overflow-hidden rounded-lg border border-border bg-card lg:col-span-7">
              <div className="flex items-center justify-between border-b border-border bg-secondary/45 px-5 py-3.5">
                <h2 className="text-sm font-semibold text-foreground">
                  {selectedRole ? `Izin akses — ${selectedRole.name}` : 'Pilih role'}
                </h2>
                {selectedRole ? (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {editPermissionIds.length} / {permissions.length} aktif
                  </span>
                ) : null}
              </div>

              {selectedRole ? (
                <div className="flex flex-1 flex-col justify-between gap-5 p-5">
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-role-name" className="text-xs font-medium">
                        Nama role
                      </Label>
                      <Input
                        id="edit-role-name"
                        value={editRoleName}
                        disabled={CORE_ROLES.has(selectedRole.name)}
                        onChange={(event) => setEditRoleName(event.target.value)}
                        className="h-9 max-w-xs bg-card text-sm"
                      />
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {permissions.map((perm) => {
                        const checked = editPermissionIds.includes(perm.id)
                        return (
                          <div
                            key={perm.id}
                            className={
                              checked
                                ? 'flex items-start justify-between gap-2 rounded-md border border-primary/40 bg-secondary/45 p-3 text-xs'
                                : 'flex items-start justify-between gap-2 rounded-md border border-border bg-card p-3 text-xs hover:bg-secondary/25'
                            }
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePermission(perm.id)}
                                className="mt-0.5 size-3.5 cursor-pointer accent-primary"
                              />
                              <span className="min-w-0">
                                <span className="block font-semibold text-foreground">
                                  {perm.name}
                                </span>
                                {perm.description ? (
                                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                                    {perm.description}
                                  </span>
                                ) : null}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={() => void handleInspectPermission(perm.id)}
                              aria-label={`Lihat detail permission ${perm.name}`}
                              className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
                            >
                              <Info className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )
                      })}
                    </div>

                    {permDetailLoading || permDetailError || inspectedPerm ? (
                      <div className="rounded-lg border border-border bg-secondary/35 p-3.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-foreground">
                              {permDetailLoading
                                ? 'Memuat detail permission...'
                                : (inspectedPerm?.name ?? 'Detail permission')}
                            </p>
                            {inspectedPerm?.description ? (
                              <p className="mt-0.5 text-[11px] text-muted-foreground">
                                {inspectedPerm.description}
                              </p>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setInspectedPerm(null)
                              setPermDetailError(null)
                            }}
                            aria-label="Tutup detail permission"
                            className="inline-flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
                          >
                            <X className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        {permDetailError ? (
                          <p className="mt-2 text-destructive">{permDetailError}</p>
                        ) : !permDetailLoading && inspectedPerm ? (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-muted-foreground">
                              Dimiliki role:
                            </span>
                            {inspectedPerm.roles && inspectedPerm.roles.length > 0 ? (
                              inspectedPerm.roles.map((r) => (
                                <StatusBadge key={r.id} variant="neutral" label={r.name} />
                              ))
                            ) : (
                              <span className="text-[11px] text-muted-foreground">
                                Belum digunakan role mana pun
                              </span>
                            )}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="flex justify-end border-t border-border pt-4">
                    <Button
                      type="button"
                      disabled={savingRole}
                      onClick={() => void handleSaveRole()}
                      className="h-9 cursor-pointer rounded-md bg-primary px-5 text-xs font-semibold text-primary-foreground hover:bg-brand-hover"
                    >
                      {savingRole ? 'Menyimpan...' : 'Simpan hak akses'}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="p-8 text-center text-sm text-muted-foreground">
                  Pilih role di sebelah kiri untuk mengatur hak aksesnya.
                </p>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </div>
  )
}
