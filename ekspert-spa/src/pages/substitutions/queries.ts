import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api"
import type {
  AcceptedOrderDTO,
  AccessResponse,
  MarketResponse,
  OwnerListItemDTO,
  OwnerOrderDTO,
  SettingsResponse,
  SettlementsResponse,
  TrustedSubstituteDTO,
} from "@shared/substitutions/types"

/** Ścieżka modułu w aplikacji. */
export const SUBSTITUTIONS_PATH = "/zastepstwa"

/** Klucze zapytań. Zmiana czegokolwiek w module unieważnia wszystkie z prefiksem „substitutions”. */
export const substitutionKeys = {
  all: ["substitutions"] as const,
  access: ["substitutions", "access"] as const,
  market: ["substitutions", "market"] as const,
  owner: ["substitutions", "owner"] as const,
  order: (id: string) => ["substitutions", "order", id] as const,
  accepted: ["substitutions", "accepted"] as const,
  settlements: (month: string | null) => ["substitutions", "settlements", month ?? "current"] as const,
  settings: ["substitutions", "settings"] as const,
  trusted: ["substitutions", "trusted"] as const,
}

/** Dostęp i rola w module; używany też w menu Konto, żeby pokazać wejście tylko uprawnionym. */
export const useAccessQuery = () =>
  useQuery({ queryKey: substitutionKeys.access, queryFn: () => api<AccessResponse>("/api/substitutions/access") })

export const useMarketQuery = () =>
  useQuery({ queryKey: substitutionKeys.market, queryFn: () => api<MarketResponse>("/api/substitutions/market") })

export const useOwnerOrdersQuery = () =>
  useQuery({
    queryKey: substitutionKeys.owner,
    queryFn: () => api<{ zlecenia: OwnerListItemDTO[] }>("/api/substitutions").then((r) => r.zlecenia),
  })

/** Szczegóły zlecenia dla zlecającego (widok „owner”). Zwraca też widok, w którym użytkownik je zobaczył. */
export const useOwnerOrderQuery = (id: string | undefined) =>
  useQuery({
    queryKey: substitutionKeys.order(id ?? ""),
    enabled: !!id,
    queryFn: () => api<{ widok: string; zlecenie: OwnerOrderDTO }>(`/api/substitutions/${id}`),
  })

export const useAcceptedQuery = () =>
  useQuery({
    queryKey: substitutionKeys.accepted,
    queryFn: () => api<{ zlecenia: AcceptedOrderDTO[] }>("/api/substitutions/accepted").then((r) => r.zlecenia),
  })

/** Rozliczenia za miesiąc `YYYY-MM`; `null` to bieżący miesiąc. */
export const useSettlementsQuery = (month: string | null) =>
  useQuery({
    queryKey: substitutionKeys.settlements(month),
    queryFn: () =>
      api<SettlementsResponse>(`/api/substitutions/settlements${month ? `?miesiac=${encodeURIComponent(month)}` : ""}`),
  })

export const useSettingsQuery = () =>
  useQuery({ queryKey: substitutionKeys.settings, queryFn: () => api<SettingsResponse>("/api/substitutions/settings") })

export const useTrustedQuery = () =>
  useQuery({
    queryKey: substitutionKeys.trusted,
    queryFn: () => api<{ zaufani: TrustedSubstituteDTO[] }>("/api/substitutions/trusted").then((r) => r.zaufani),
  })

/** Po każdej zmianie w module (oferta, wybór, raport, ustawienia) odświeża wszystkie jego dane. */
export function useInvalidateSubstitutions() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: substitutionKeys.all })
}
