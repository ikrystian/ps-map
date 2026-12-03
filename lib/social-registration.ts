import { decode, encode } from "next-auth/jwt"
import { cookies } from "next/headers"

// Rejestracja przez Google: pierwsze logowanie kontem, którego nie ma w serwisie, NIE zakłada
// konta. Potwierdzona tożsamość trafia do zaszyfrowanego ciasteczka, a użytkownik przechodzi tę
// samą ścieżkę co przy rejestracji ręcznej (wybór klient/ekspert → formularz → kod SMS). Konto
// powstaje dopiero po wysłaniu formularza, więc porzucona rejestracja nie zostawia w bazie
// danych osobowych ani konta bez zaakceptowanego regulaminu.

const COOKIE_NAME = "social_registration"
// Godzina — formularz eksperta ma kilka kroków i weryfikację SMS.
const MAX_AGE = 60 * 60

/** Dostawcy, u których pierwsze logowanie otwiera rejestrację (pozostali logują tylko istniejące konta). */
const PROVIDER_LABELS: Record<string, string> = {
  google: "Google",
}

export const SOCIAL_REGISTRATION_EXPIRED_MESSAGE =
  "Sesja rejestracji przez Google wygasła. Zaloguj się ponownie przez Google — wpisane dane zostaną zachowane."

export interface PendingSocialRegistration {
  provider: string
  providerAccountId: string
  /** Typ konta wg Auth.js ("oidc" / "oauth") — trafia do `Account.type` */
  accountType: string
  /** Adres potwierdzony przez dostawcę, małymi literami */
  email: string
  imie: string
  nazwisko: string
  /** Strona, na którą użytkownik miał wrócić po zalogowaniu (np. /dodaj-sprawe) */
  callbackPath: string | null
}

/** Dane przekazywane do formularzy — bez identyfikatora konta u dostawcy. */
export interface SocialRegistrationInfo {
  providerLabel: string
  email: string
  imie: string
  nazwisko: string
  callbackPath: string | null
}

export function supportsSocialRegistration(provider: string): boolean {
  return provider in PROVIDER_LABELS
}

function getSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!secret) {
    throw new Error("Brak AUTH_SECRET/NEXTAUTH_SECRET w środowisku")
  }
  return secret
}

export async function savePendingSocialRegistration(data: PendingSocialRegistration): Promise<void> {
  const value = await encode({
    token: { ...data },
    secret: getSecret(),
    salt: COOKIE_NAME,
    maxAge: MAX_AGE,
  })

  const cookieStore = await cookies()
  cookieStore.set(COOKIE_NAME, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: MAX_AGE,
    path: "/",
  })
}

/** Rozpoczęta rejestracja z ciasteczka; `null`, gdy jej nie ma, wygasła lub ciasteczko jest nieprawidłowe. */
export async function getPendingSocialRegistration(): Promise<PendingSocialRegistration | null> {
  const cookieStore = await cookies()
  const value = cookieStore.get(COOKIE_NAME)?.value
  if (!value) return null

  try {
    const payload = (await decode({
      token: value,
      secret: getSecret(),
      salt: COOKIE_NAME,
    })) as Partial<PendingSocialRegistration> | null

    if (!payload?.provider || !payload.providerAccountId || !payload.email) return null
    if (!supportsSocialRegistration(payload.provider)) return null

    return {
      provider: payload.provider,
      providerAccountId: payload.providerAccountId,
      accountType: payload.accountType || "oidc",
      email: payload.email,
      imie: payload.imie || "",
      nazwisko: payload.nazwisko || "",
      callbackPath: payload.callbackPath ?? null,
    }
  } catch {
    return null
  }
}

export async function clearPendingSocialRegistration(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(COOKIE_NAME)
}

/** Wersja dla stron rejestracji (Server Components). */
export async function getSocialRegistrationInfo(): Promise<SocialRegistrationInfo | null> {
  const pending = await getPendingSocialRegistration()
  if (!pending) return null

  return {
    providerLabel: PROVIDER_LABELS[pending.provider],
    email: pending.email,
    imie: pending.imie,
    nazwisko: pending.nazwisko,
    callbackPath: pending.callbackPath,
  }
}

// Strony, do których powrót po rejestracji nie ma sensu: panele zależą od roli wybranej
// dopiero w formularzu, a logowanie i rejestracja właśnie się zakończyły.
const IGNORED_CALLBACK_PREFIXES = ["/panel-", "/admin", "/logowanie", "/rejestracja", "/api/"]

/** Ścieżka powrotu zapamiętana przez Auth.js przy starcie logowania (pełny adres lub ścieżka). */
export async function readAuthCallbackPath(): Promise<string | null> {
  const cookieStore = await cookies()
  const value =
    cookieStore.get("__Secure-authjs.callback-url")?.value ??
    cookieStore.get("authjs.callback-url")?.value
  if (!value) return null

  try {
    // Domena nie ma znaczenia — zostawiamy tylko ścieżkę w obrębie serwisu
    const url = new URL(value, "http://localhost")
    const path = `${url.pathname}${url.search}`
    if (path === "/" || path.startsWith("//")) return null
    return IGNORED_CALLBACK_PREFIXES.some((prefix) => path.startsWith(prefix)) ? null : path
  } catch {
    return null
  }
}
