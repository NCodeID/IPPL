import type { WorkspaceTabItem } from '@/hooks/useUrlTab'

interface WorkspaceTabsProps {
  tabs: readonly WorkspaceTabItem[]
  activeTab: string
  onChange: (tabId: string) => void
  ariaLabel?: string
}

export function WorkspaceTabs({
  tabs,
  activeTab,
  onChange,
  ariaLabel = 'Navigasi bagian',
}: WorkspaceTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex flex-wrap items-center gap-1 border-b border-[#EDEDED]"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={isActive}
            aria-controls={`tabpanel-${tab.id}`}
            onClick={() => onChange(tab.id)}
            className={
              isActive
                ? 'relative -mb-px border-b-2 border-[#121212] px-3.5 py-2.5 text-sm font-medium text-[#121212] transition-colors'
                : 'relative -mb-px border-b-2 border-transparent px-3.5 py-2.5 text-sm font-medium text-[#737373] transition-colors hover:text-[#121212]'
            }
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}
