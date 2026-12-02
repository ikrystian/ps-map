import { ShieldAlert } from "lucide-react"
import { createContext, useContext, type ReactNode } from "react"
import { Outlet } from "react-router-dom"
import { Screen } from "@/components/Screen"
import { Button, ButtonLink, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/ui"
import { API_URL } from "@/lib/api"
import { openExternal } from "@/lib/native"
import type { AccessResponse } from "@shared/substitutions/types"
import { useAccessQuery } from "./queries"

const SubstitutionAccessContext = createContext<AccessResponse | null>(null)

/** Rola i uprawnienia w module — dostępne na każdej podstronie zastępstw. */
export function useSubstitutionAccess(): AccessResponse {
  const access = useContext(SubstitutionAccessContext)
  if (!access) throw new Error("useSubstitutionAccess musi być użyty wewnątrz modułu zastępstw")
  return access
}

/**
 * Strażnik modułu: widzą go tylko zweryfikowani adwokaci, radcowie i aplikanci.
 * Pozostałym pokazujemy powód, tak jak panel WWW.
 */
export function SubstitutionsLayout() {
  const { data: access, error, isPending, refetch } = useAccessQuery()
  const header = <PageHeader title="Zastępstwa procesowe" back="/konto" />

  if (isPending) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={3} label="Wczytywanie zastępstw…" />
      </Screen>
    )
  }

  if (error) {
    return (
      <Screen header={header}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Screen>
    )
  }

  if (!access.dostep) {
    return (
      <Screen header={header}>
        <EmptyState icon={ShieldAlert} title="Moduł niedostępny" action={<AccessActions />}>
          {access.powod}
        </EmptyState>
      </Screen>
    )
  }

  return <SubstitutionAccessContext.Provider value={access}><Outlet /></SubstitutionAccessContext.Provider>
}

function AccessActions(): ReactNode {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <Button variant="outline" size="sm" onClick={() => void openExternal(`${API_URL}/panel-eksperta/profil`)}>
        Uzupełnij profil
      </Button>
      <ButtonLink to="/konto" variant="soft" size="sm">
        Wróć do konta
      </ButtonLink>
    </div>
  )
}
