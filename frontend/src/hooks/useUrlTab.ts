import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'

export interface WorkspaceTabItem {
  id: string
  label: string
}

export function useUrlTab(
  tabs: readonly WorkspaceTabItem[],
  paramName = 'tab',
): [string, (nextTab: string) => void] {
  const [searchParams, setSearchParams] = useSearchParams()
  const fallbackTab = tabs[0]?.id ?? ''
  const rawTab = searchParams.get(paramName)

  const activeTab = useMemo(() => {
    if (rawTab && tabs.some((tab) => tab.id === rawTab)) {
      return rawTab
    }
    return fallbackTab
  }, [rawTab, tabs, fallbackTab])

  const setActiveTab = useCallback(
    (nextTab: string) => {
      if (!tabs.some((tab) => tab.id === nextTab)) return
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev)
          if (nextTab === fallbackTab) {
            updated.delete(paramName)
          } else {
            updated.set(paramName, nextTab)
          }
          return updated
        },
        { replace: true },
      )
    },
    [tabs, fallbackTab, paramName, setSearchParams],
  )

  return [activeTab, setActiveTab]
}
