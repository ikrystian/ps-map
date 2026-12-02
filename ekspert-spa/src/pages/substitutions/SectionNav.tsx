import { useNavigate } from "react-router-dom"
import { Chips } from "@/components/ui"
import { SUBSTITUTIONS_PATH } from "./queries"

export type SubstitutionSection = "market" | "moje" | "przyjete" | "rozliczenia" | "ustawienia"

const SECTIONS: { value: SubstitutionSection; label: string; path: string }[] = [
  { value: "market", label: "Giełda", path: SUBSTITUTIONS_PATH },
  { value: "moje", label: "Moje zlecenia", path: `${SUBSTITUTIONS_PATH}/moje` },
  { value: "przyjete", label: "Przyjęte", path: `${SUBSTITUTIONS_PATH}/przyjete` },
  { value: "rozliczenia", label: "Rozliczenia", path: `${SUBSTITUTIONS_PATH}/rozliczenia` },
  { value: "ustawienia", label: "Ustawienia", path: `${SUBSTITUTIONS_PATH}/ustawienia` },
]

/**
 * Przełącznik sekcji modułu w nagłówku stron, do których prowadzi dolne menu.
 * Zmiana zakładki zastępuje wpis w historii, tak jak zakładki w doku.
 */
export function SectionNav({ current }: { current: SubstitutionSection }) {
  const navigate = useNavigate()
  return (
    <Chips
      value={current}
      label="Sekcje zastępstw"
      options={SECTIONS.map(({ value, label }) => ({ value, label }))}
      onChange={(value) => {
        const target = SECTIONS.find((section) => section.value === value)
        if (target && value !== current) navigate(target.path, { replace: true })
      }}
    />
  )
}
