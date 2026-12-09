import { PageHeader } from '@/components/PageHeader'
import { WorkspaceTabs } from '@/components/WorkspaceTabs'
import { useUrlTab, type WorkspaceTabItem } from '@/hooks/useUrlTab'

const USERS_TABS: readonly WorkspaceTabItem[] = [
  { id: 'users', label: 'Pengguna' },
  { id: 'roles', label: 'Role & permission' },
]

export default function UsersPage() {
  const [activeTab, setActiveTab] = useUrlTab(USERS_TABS)

  return (
    <div className="space-y-6">
      <PageHeader
        title="User & Hak Akses"
        subtitle="Kelola registrasi akun staf, peran, dan pemetaan izin akses."
      />

      <WorkspaceTabs
        tabs={USERS_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Tab pengguna dan hak akses"
      />

      {activeTab === 'users' ? (
        <section
          role="tabpanel"
          id="tabpanel-users"
          aria-labelledby="tab-users"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Registrasi pengguna baru</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Daftarkan akun staf baru dan tetapkan peran operasional yang sesuai dengan tugasnya.
            </p>
          </div>
        </section>
      ) : null}

      {activeTab === 'roles' ? (
        <section
          role="tabpanel"
          id="tabpanel-roles"
          aria-labelledby="tab-roles"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="border-b border-border bg-secondary/50 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">Manajemen role & permission</h2>
          </div>
          <div className="p-6">
            <p className="text-sm text-muted-foreground">
              Atur daftar peran dan izin akses modul untuk menjaga keamanan operasional restoran.
            </p>
          </div>
        </section>
      ) : null}
    </div>
  )
}
