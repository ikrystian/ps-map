import { verifyCredentials } from "@/lib/credentials-login"
import { verifyImpersonationToken } from "@/lib/impersonation"
import { logLoginAttempt } from "@/lib/login-history"
import { prisma } from "@/lib/prisma"
import {
  clearPendingSocialRegistration,
  getPendingSocialRegistration,
  readAuthCallbackPath,
  savePendingSocialRegistration,
  supportsSocialRegistration,
} from "@/lib/social-registration"
import { PrismaAdapter } from "@auth/prisma-adapter"
import type { Account, NextAuthConfig, Profile, Session, User } from "next-auth"
import NextAuth from "next-auth"
import type { JWT } from "next-auth/jwt"
import Apple from "next-auth/providers/apple"
import CredentialsProvider from "next-auth/providers/credentials"
import Facebook from "next-auth/providers/facebook"
import Google from "next-auth/providers/google"
import LinkedIn from "next-auth/providers/linkedin"

/** Kod błędu dla strony logowania, gdy konto nie może się zalogować; `null`, gdy może. */
function blockedLoginError(user: { deletedAt: Date | null; status: string }): string | null {
  // Konto usunięte (dane zanonimizowane) — logowanie niemożliwe
  if (user.deletedAt) return "DeletedAccount"
  if (user.status === "BLOCKED" || user.status === "SUSPENDED") return "BlockedAccount"
  if (user.status === "PENDING") return "PendingAccount"
  if (user.status === "INACTIVE") return "InactiveAccount"
  return null
}

/**
 * Pierwsze logowanie kontem dostawcy, którego nie ma w serwisie: zapamiętuje potwierdzoną
 * tożsamość i zwraca adres wyboru typu konta. Konto zakładają dopiero formularze rejestracji.
 */
async function startSocialRegistration(
  account: Account,
  profile: Profile,
  email: string
): Promise<string> {
  const nameParts = (profile.name ?? "").trim().split(/\s+/).filter(Boolean)

  await savePendingSocialRegistration({
    provider: account.provider,
    providerAccountId: account.providerAccountId,
    accountType: account.type,
    email,
    imie: profile.given_name || nameParts[0] || "",
    nazwisko: profile.family_name || nameParts.slice(1).join(" "),
    callbackPath: await readAuthCallbackPath(),
  })

  return "/rejestracja"
}

export const authOptions: NextAuthConfig = {
  // @ts-ignore - version mismatch between @auth/prisma-adapter and next-auth
  adapter: PrismaAdapter(prisma),
  trustHost: true,
  session: {
    strategy: "jwt",
  },
  pages: {
    signIn: "/logowanie",
    error: "/logowanie",
  },
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
    Facebook({
      clientId: process.env.AUTH_FACEBOOK_ID,
      clientSecret: process.env.AUTH_FACEBOOK_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
    Apple({
      clientId: process.env.AUTH_APPLE_ID,
      clientSecret: process.env.AUTH_APPLE_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
    LinkedIn({
      clientId: process.env.AUTH_LINKEDIN_ID,
      clientSecret: process.env.AUTH_LINKEDIN_SECRET,
      allowDangerousEmailAccountLinking: true,
    }),
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Brak wymaganych danych")
        }

        const user = await verifyCredentials(
          credentials.email as string,
          credentials.password as string,
          request
        )

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          image: user.image,
        }
      },
    }),
    CredentialsProvider({
      id: "impersonate",
      name: "impersonate",
      credentials: {
        token: { label: "Token", type: "text" },
      },
      // Logowanie "jako inny użytkownik" (impersonacja). Token jest podpisywany
      // serwerowo dopiero po weryfikacji sesji administratora w /api/admin/impersonate,
      // więc tutaj wystarczy zweryfikować jego podpis i wczytać konto docelowe.
      async authorize(credentials) {
        const rawToken = credentials?.token
        if (typeof rawToken !== "string") {
          throw new Error("Brak tokenu impersonacji")
        }

        const parsed = await verifyImpersonationToken(rawToken)
        if (!parsed) {
          throw new Error("Nieprawidłowy lub wygasły token impersonacji")
        }

        const targetUser = await prisma.user.findFirst({
          where: { id: parsed.targetUserId, deletedAt: null },
        })
        if (!targetUser) {
          throw new Error("Użytkownik docelowy nie istnieje")
        }

        // Powrót do konta administratora (impersonatorId === null) musi trafić
        // w faktyczne konto administratora.
        if (parsed.impersonatorId === null && targetUser.role !== "ADMIN") {
          throw new Error("Nieprawidłowy token powrotu")
        }

        return {
          id: targetUser.id,
          email: targetUser.email,
          name: targetUser.name,
          role: targetUser.role,
          image: targetUser.image,
          impersonatorId: parsed.impersonatorId ?? undefined,
        }
      },
    }),
    CredentialsProvider({
      id: "social-registration",
      name: "social-registration",
      credentials: {},
      // Zalogowanie zaraz po rejestracji przez Google. Tożsamość potwierdza zaszyfrowane
      // ciasteczko z logowania u dostawcy (httpOnly), więc klient nie przesyła żadnych danych.
      async authorize() {
        const pending = await getPendingSocialRegistration()
        if (!pending) return null

        const account = await prisma.account.findUnique({
          where: {
            provider_providerAccountId: {
              provider: pending.provider,
              providerAccountId: pending.providerAccountId,
            },
          },
          include: { user: true },
        })
        if (!account || blockedLoginError(account.user)) return null

        await prisma.user.update({
          where: { id: account.user.id },
          data: { lastLogin: new Date() },
        })
        await clearPendingSocialRegistration()

        return {
          id: account.user.id,
          email: account.user.email,
          name: account.user.name,
          role: account.user.role,
          image: account.user.image,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }: { token: JWT; user: User; trigger?: "signIn" | "signUp" | "update"; session?: any }) {
      // Podczas pierwszego logowania
      if (user) {
        token.role = user.role
        token.id = user.id as string
        token.picture = user.image

        // Impersonacja: zapamiętaj ID administratora, który się wcielił.
        // Wartość undefined (logowanie zwykłe lub powrót do admina) czyści stan.
        token.impersonatorId = user.impersonatorId ?? undefined

        // Fetch lawFirm or client data
        const dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          include: {
            lawFirm: { select: { id: true } },
            client: { select: { id: true, imie: true, nazwisko: true } }
          }
        })

        if (dbUser?.role === "CLIENT" && !dbUser.client) {
          const nameParts = user.name?.split(" ") || []
          const imie = nameParts[0] || "Użytkownik"
          const nazwisko = nameParts.slice(1).join(" ") || "Klient"

          try {
            const newClient = await prisma.client.create({
              data: {
                userId: dbUser.id,
                imie,
                nazwisko,
                zgodaRegulamin: true,
                zgodaNewsletter: false,
                zgodaMarketing: false,
              },
              select: { id: true, imie: true, nazwisko: true }
            })
            dbUser.client = newClient
          } catch (e) {
            console.error("Error auto-creating client profile in jwt callback:", e)
          }
        }

        if (dbUser?.lawFirm) {
          token.lawFirmId = dbUser.lawFirm.id
        }
        if (dbUser?.client) {
          token.clientId = dbUser.client.id
          token.clientImie = dbUser.client.imie
          token.clientNazwisko = dbUser.client.nazwisko
          token.clientTelefon = dbUser.numerTelefonu
        }
      }

      // Jeśli trigger to "update" i mamy dane sesji, użyj ich bezpośrednio
      if (trigger === "update" && session) {
        // Jeśli dane są przekazywane bezpośrednio do update()
        if (session.name !== undefined) {
          token.name = session.name
        }
        if (session.image !== undefined) {
          token.picture = session.image
        }
        token.lastRefresh = Date.now()
        return token
      }

      // Odśwież dane użytkownika z bazy jeśli sesja jest aktualizowana
      // lub okresowo (np. co 5 minut)
      const shouldRefresh = trigger === "update" ||
        !token.lastRefresh ||
        Date.now() - (token.lastRefresh as number) > 5 * 60 * 1000 // 5 minut

      if (shouldRefresh && token.id) {
        try {
          const freshUser = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: {
              id: true,
              email: true,
              name: true,
              role: true,
              image: true,
              numerTelefonu: true,
              deletedAt: true,
              lawFirm: { select: { id: true } },
              client: { select: { id: true, imie: true, nazwisko: true } }
            },
          })

          // Konto usunięte w trakcie trwania sesji — unieważnij token.
          if (freshUser?.deletedAt) {
            console.warn(`JWT refresh: user ${token.id} has been deleted, invalidating session`)
            return null
          }

          if (freshUser?.role === "CLIENT" && !freshUser.client) {
            const nameParts = freshUser.name?.split(" ") || []
            const imie = nameParts[0] || "Użytkownik"
            const nazwisko = nameParts.slice(1).join(" ") || "Klient"

            try {
              const newClient = await prisma.client.create({
                data: {
                  userId: freshUser.id,
                  imie,
                  nazwisko,
                  zgodaRegulamin: true,
                  zgodaNewsletter: false,
                  zgodaMarketing: false,
                },
                select: { id: true, imie: true, nazwisko: true }
              })
              freshUser.client = newClient
            } catch (e) {
              console.error("Error auto-creating client profile during token refresh:", e)
            }
          }

          if (freshUser) {
            token.name = freshUser.name
            token.email = freshUser.email
            token.picture = freshUser.image
            token.role = freshUser.role
            token.lawFirmId = freshUser.lawFirm?.id
            token.clientId = freshUser.client?.id
            token.clientImie = freshUser.client?.imie
            token.clientNazwisko = freshUser.client?.nazwisko
            token.clientTelefon = freshUser.numerTelefonu
            token.lastRefresh = Date.now()
          } else {
            // Użytkownik nie istnieje już w bazie (np. po reseedzie) —
            // unieważnij sesję zamiast zostawiać token z nieaktualnymi danymi
            console.warn(`JWT refresh: user ${token.id} not found in database, invalidating session`)
            return null
          }
        } catch (error) {
          console.error("Error refreshing user data in JWT:", error)
        }
      }

      return token
    },
    async session({ session, token }: { session: Session; token: JWT }) {
      if (session.user) {
        session.user.id = token.id as string
        session.user.role = token.role as any
        session.user.image = token.picture as string | null | undefined
        session.user.name = token.name as string | null | undefined

        if (token.lawFirmId) {
          session.user.lawFirm = { id: token.lawFirmId }
        }
        if (token.clientId) {
          session.user.client = {
            id: token.clientId,
            imie: token.clientImie || '',
            nazwisko: token.clientNazwisko || '',
            telefon: token.clientTelefon
          }
        }
      }
      if (token.impersonatorId) {
        session.impersonatorId = token.impersonatorId as string
      }
      return session
    },
    async signIn({ user, account, profile }: { user: User; account?: Account | null; profile?: Profile }) {
      // Logowanie hasłem, impersonacja i logowanie po rejestracji przez Google sprawdzają
      // konto we własnym `authorize()` — niżej obsługujemy wyłącznie OAuth.
      if (!account || account.type === "credentials") return true

      try {
        // Dla połączonego konta `user` pochodzi z bazy; dla nieznanego Auth.js podstawia
        // dane od dostawcy z losowym id, którego nie ma w bazie.
        let dbUser = await prisma.user.findUnique({
          where: { id: user.id },
          include: { client: true },
        })

        if (!dbUser) {
          // Pozostali dostawcy logują tylko konta połączone wcześniej w ustawieniach
          if (!profile || !supportsSocialRegistration(account.provider)) return false

          const email = user.email?.toLowerCase().trim()
          if (!email || profile.email_verified !== true) {
            return "/logowanie?error=UnverifiedSocialEmail"
          }

          dbUser = await prisma.user.findUnique({
            where: { email },
            include: { client: true },
          })

          if (!dbUser) {
            return await startSocialRegistration(account, profile, email)
          }

          // Konto z tym adresem już istnieje — Auth.js połączy je z kontem dostawcy. Adres musi
          // być potwierdzony także u nas: inaczej ktoś mógłby założyć konto na cudzy e-mail
          // i dostać się do niego swoim hasłem, gdy właściciel zaloguje się przez Google.
          if (!dbUser.emailVerified && !blockedLoginError(dbUser)) {
            return "/logowanie?error=EmailNotVerified"
          }
        }

        const blockedError = blockedLoginError(dbUser)
        if (blockedError) return `/logowanie?error=${blockedError}`

        // If user has CLIENT role but no Client profile, create one
        if (dbUser.role === "CLIENT" && !dbUser.client) {
          const nameParts = user.name?.split(" ") || []
          const imie = nameParts[0] || "Użytkownik"
          const nazwisko = nameParts.slice(1).join(" ") || "OAuth"

          await prisma.client.create({
            data: {
              userId: dbUser.id,
              imie,
              nazwisko,
              zgodaRegulamin: true, // Assumed consent via OAuth
              zgodaNewsletter: false,
              zgodaMarketing: false,
            },
          })
        }

        return true
      } catch (error) {
        // Nie przepuszczamy logowania: przy `true` Auth.js sam założyłby konto
        // z pominięciem formularza rejestracji.
        console.error("Error in signIn callback:", error)
        return "/logowanie?error=SocialLoginFailed"
      }
    },
    async redirect({ url, baseUrl }: { url: string; baseUrl: string }) {
      // Jeśli URL jest relatywny lub z tej samej domeny
      if (url.startsWith("/")) {
        return `${baseUrl}${url}`
      }
      if (url.startsWith(baseUrl)) {
        return url
      }
      // Domyślne przekierowanie
      return baseUrl
    },
  },
  events: {
    async signIn({ user }: { user: User }) {
      console.log(`User ${user.email} signed in`)
      if (user?.id) {
        await logLoginAttempt({ userId: user.id, success: true })
      }
    },
    async signOut() {
      console.log(`User signed out`)
    },
  },
}

export const { handlers, signIn, signOut, auth } = NextAuth(authOptions)
