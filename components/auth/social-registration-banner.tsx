"use client"

import { Button } from "@/components/ui/button"
import type { SocialRegistrationInfo } from "@/lib/social-registration"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { FaGoogle } from "react-icons/fa"

interface SocialRegistrationBannerProps {
  info: SocialRegistrationInfo
  /** Co użytkownik ma teraz zrobić, np. "Wybierz typ konta..." */
  hint: string
}

/** Informacja, że trwa rejestracja rozpoczęta logowaniem przez Google, z możliwością rezygnacji. */
export function SocialRegistrationBanner({ info, hint }: SocialRegistrationBannerProps) {
  const router = useRouter()
  const [isCancelling, setIsCancelling] = useState(false)

  const handleCancel = async () => {
    setIsCancelling(true)
    try {
      await fetch("/api/auth/social-registration", { method: "DELETE" })
      router.refresh()
    } catch (err) {
      console.error("Error cancelling social registration:", err)
    } finally {
      setIsCancelling(false)
    }
  }

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-left">
      <div className="flex items-start gap-3">
        <FaGoogle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold">
            Rejestracja przez {info.providerLabel}
          </p>
          <p className="break-words text-sm text-muted-foreground">
            Nie ma jeszcze konta dla adresu{" "}
            <span className="font-medium text-foreground">{info.email}</span>. {hint}
          </p>
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-xs text-muted-foreground"
            onClick={handleCancel}
            disabled={isCancelling}
          >
            Zrezygnuj i zarejestruj się adresem e-mail
          </Button>
        </div>
      </div>
    </div>
  )
}
