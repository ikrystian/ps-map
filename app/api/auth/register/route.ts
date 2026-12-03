import { findAccountManagerIdForVoivodeship } from "@/lib/account-managers"
import { isReferralUsable } from "@/lib/case-referrals"
import { cleanCityName } from "@/lib/city-name"
import { generateEmailVerificationEmail, sendEmailWithTemplate } from "@/lib/email"
import { consumePhoneVerificationToken, PHONE_VERIFICATION_MESSAGES } from "@/lib/phone-verification"
import { prisma } from "@/lib/prisma"

import { getClientIp, rateLimit, tooManyRequestsResponse } from "@/lib/rate-limit"
import { recordRegistrationAudit } from "@/lib/rodo-audit"
import { getPendingSocialRegistration, SOCIAL_REGISTRATION_EXPIRED_MESSAGE } from "@/lib/social-registration"
import { EmailType, UserRole } from "@prisma/client"
import bcrypt from "bcryptjs"
import crypto from "crypto"
import { NextRequest, NextResponse } from "next/server"

// Formularze wysyłają w tym polu raz rzeczywiste `Voivodeship.id` (np. wybór
// z listy w /rejestracja/klient i /rejestracja/ekspert), a raz slug (kreator
// /dodaj-sprawe, który dzieli stan z `POST /api/cases` — tam pole `voivodeshipId`
// zawsze oznacza slug). Bez tego rozróżnienia slug trafiał wprost do FK i
// `prisma.user.update` padał na naruszeniu klucza obcego (P2003).
async function resolveVoivodeshipId(value: string | null | undefined): Promise<string | null> {
  if (!value) return null
  const voivodeship = await prisma.voivodeship.findFirst({
    where: { OR: [{ id: value }, { slug: value }] },
    select: { id: true },
  })
  return voivodeship?.id ?? null
}

export async function POST(request: NextRequest) {
  try {
    const rl = rateLimit(`register:${getClientIp(request)}`, { limit: 5, windowMs: 60 * 60 * 1000 })
    if (!rl.success) return tooManyRequestsResponse(rl.retryAfterSeconds)

    const body = await request.json()
    const { password, isSocialRegistration, role: requestedRole, userData = {}, phoneVerificationToken } = body

    // Rejestracja przez Google: tożsamość i adres e-mail pochodzą wyłącznie z ciasteczka
    // wystawionego po zalogowaniu u dostawcy — sama flaga z formularza niczego nie dowodzi.
    const pendingSocial = isSocialRegistration ? await getPendingSocialRegistration() : null
    if (isSocialRegistration && !pendingSocial) {
      return NextResponse.json(
        { error: SOCIAL_REGISTRATION_EXPIRED_MESSAGE, socialRegistrationExpired: true },
        { status: 401 }
      )
    }
    const email = pendingSocial?.email ?? body.email

    // Bezpieczeństwo: rola NIE może być ustawiana dowolnie z publicznego endpointu.
    // Dozwolona jest wyłącznie rejestracja jako CLIENT lub LAW_FIRM — nigdy ADMIN.
    const role: UserRole =
      requestedRole === "LAW_FIRM" ? UserRole.LAW_FIRM : UserRole.CLIENT

    // Kreator /dodaj-sprawe (opisz sprawę → załóż konto na końcu) wysyła tę flagę.
    // Konto NIE jest logowalne, dopóki użytkownik nie kliknie linku w mailu
    // (auth.ts: authorize() wymaga emailVerified) — mimo weryfikacji SMS telefonu.
    // Żeby mimo to dało się od razu utworzyć sprawę bez logowania, wydajemy
    // jednorazowy bilet (CaseCreationTicket), który POST /api/cases przyjmuje
    // zamiast sesji NextAuth. Nie dotyczy rejestracji społecznościowej ani
    // /rejestracja/klient i /rejestracja/ekspert, które tej flagi nigdy nie wysyłają.
    const issueCaseCreationTicket =
      body.issueCaseCreationTicket === true && role === UserRole.CLIENT && !pendingSocial

    // Walidacja
    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "Adres email jest wymagany" },
        { status: 400 }
      )
    }

    // Normalizacja emai/l
    const normalizedEmail = email.toLowerCase().trim()
    if (!email || (!password && !pendingSocial)) {
      return NextResponse.json(
        { error: "Email i hasło są wymagane" },
        { status: 400 }
      )
    }

    // Rejestracja z linku polecającego eksperta — sprawdzamy token ZANIM zużyjemy
    // jednorazowy kod SMS, żeby niezgodny adres nie kosztował użytkownika weryfikacji telefonu.
    const referralToken = typeof body.referralToken === "string" ? body.referralToken.trim() : ""
    let referralId: string | null = null

    if (referralToken) {
      const referral = await prisma.caseReferral.findUnique({
        where: { token: referralToken },
        select: { id: true, email: true, status: true, expiresAt: true, caseId: true },
      })

      const usability = isReferralUsable(referral)
      if (!usability.ok) {
        return NextResponse.json({ error: usability.message }, { status: 400 })
      }

      if (referral!.email !== normalizedEmail) {
        return NextResponse.json(
          { error: "Ten link polecający został wysłany na inny adres e-mail." },
          { status: 400 }
        )
      }

      referralId = referral!.id
    }

    // Sprawdzamy zajęty e-mail PRZED konsumpcją kodu SMS (niżej) — inaczej zajęty
    // adres paliłby użytkownikowi jednorazową weryfikację telefonu na darmo.
    const existingUser = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    })

    if (existingUser) {
      return NextResponse.json(
        { error: "Użytkownik o tym adresie email już istnieje" },
        { status: 400 }
      )
    }

    // Weryfikacja numeru telefonu kodem SMS — MUSI przejść zanim powstanie konto
    // i zanim wyjdzie mail potwierdzający. Token pochodzi z /api/auth/phone-verification/verify
    // i jest jednorazowy; sprawdzamy też, czy dotyczy numeru podanego w formularzu.
    const submittedPhone =
      (body.client || userData.client)?.telefon ?? userData.lawFirm?.numerTelefonu ?? null

    const phoneCheck = await consumePhoneVerificationToken(phoneVerificationToken, submittedPhone)
    if (!phoneCheck.success) {
      return NextResponse.json(
        {
          error:
            PHONE_VERIFICATION_MESSAGES[phoneCheck.error || ""] ||
            "Numer telefonu nie został zweryfikowany.",
          phoneVerificationRequired: true,
        },
        { status: 400 }
      )
    }

    // Konto z Google nie ma hasła (można je ustawić przez „Zapomniałeś hasła?”), a jego adres
    // potwierdził już dostawca. Przy zwykłej rejestracji emailVerified zostaje null aż do
    // kliknięcia linku z maila.
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        password: pendingSocial ? null : await bcrypt.hash(password, 10),
        role,
        name: userData.name || null,
        ...(pendingSocial
          ? {
              emailVerified: new Date(),
              accounts: {
                create: {
                  type: pendingSocial.accountType,
                  provider: pendingSocial.provider,
                  providerAccountId: pendingSocial.providerAccountId,
                },
              },
            }
          : {}),
      },
    })

    // Bilet na jednorazowe utworzenie sprawy bez logowania — patrz komentarz przy
    // `issueCaseCreationTicket` wyżej. Ważny 30 minut, wystarczająco na dokończenie
    // kreatora wraz z ewentualnym retry przy weryfikacji OTP e-mail.
    let caseCreationToken: string | null = null
    if (issueCaseCreationTicket) {
      caseCreationToken = crypto.randomBytes(32).toString('hex')
      await prisma.caseCreationTicket.create({
        data: {
          token: caseCreationToken,
          userId: user.id,
          expires: new Date(Date.now() + 30 * 60 * 1000),
        },
      })
    }

    // Generowanie tokenu weryfikacyjnego (tylko dla rejestracji e-mailem i hasłem)
    if (!pendingSocial) {
      const verificationCode = Math.floor(100000 + Math.random() * 900000).toString()
      const verificationToken = crypto.randomBytes(32).toString('hex')
      const verificationExpiry = new Date()
      verificationExpiry.setHours(verificationExpiry.getHours() + 24) // Token ważny 24 godziny

      // Zapisz token weryfikacyjny
      await prisma.verificationToken.create({
        data: {
          identifier: user.email,
          token: verificationToken,
          expires: verificationExpiry,
        },
      })

      // Wyślij email weryfikacyjny
      const verificationUrl = `${process.env.NEXTAUTH_URL}/api/auth/verify-email?token=${verificationToken}`
      const isLawFirm = user.role === "LAW_FIRM"

      try {
        await sendEmailWithTemplate({
          to: user.email,
          templateType: EmailType.POTWIERDZENIE_EMAIL,
          variables: {
            "{imie}": userData.name || "w Prostej Sprawie",
            "{email}": user.email,
            "{linkPotwierdzenia}": verificationUrl,
            "{kod}": verificationCode,
          },
          fallbackProvider: () => {
            const emailContent = generateEmailVerificationEmail(
              verificationUrl,
              userData.name || user.email,
              isLawFirm
            )
            return {
              subject: emailContent.subject,
              html: emailContent.html,
              text: emailContent.text,
            }
          }
        })
        console.log(`Verification email sent to: ${user.email}`)
      } catch (emailError) {
        console.error('Failed to send verification email:', emailError)
      }
    }

    // Jeśli CLIENT, utwórz profil klienta
    const clientData = body.client || userData.client
    if (user.role === "CLIENT" && clientData) {
      const clientType = clientData.clientType || "INDIVIDUAL"

      const createdClient = await prisma.client.create({
        data: {
          userId: user.id,
          clientType,
          imie: clientData.imie,
          nazwisko: clientData.nazwisko,
          nazwa: clientType === "BUSINESS" ? (clientData.nazwa || null) : null,
          nip: clientType === "BUSINESS" ? (clientData.nip || null) : null,
          regon: clientType === "BUSINESS" ? (clientData.regon || null) : null,
          krs: clientType === "BUSINESS" ? (clientData.krs || null) : null,
          zgodaRegulamin: clientData.zgodaRegulamin || false,
          zgodaNewsletter: clientData.zgodaNewsletter || false,
          zgodaMarketing: clientData.zgodaMarketing || false,
        },
      })

      // Telefon i adres należą do użytkownika (model User)
      await prisma.user.update({
        where: { id: user.id },
        data: {
          imie: clientData.imie || null,
          nazwisko: clientData.nazwisko || null,
          // Numer w postaci znormalizowanej (E.164) — dokładnie ten, który przeszedł weryfikację SMS.
          numerTelefonu: phoneCheck.phone || clientData.telefon || null,
          telefonZweryfikowany: new Date(),
          adres: clientData.adres || null,
          voivodeshipId: await resolveVoivodeshipId(clientData.voivodeshipId),
          miasto: cleanCityName(clientData.miasto) || null,
          kodPocztowy: clientData.kodPocztowy || null,
        },
      })

      // Synchronizacja nazwy użytkownika
      const targetName = clientType === "BUSINESS"
        ? (clientData.nazwa || `${clientData.imie} ${clientData.nazwisko}`)
        : `${clientData.imie} ${clientData.nazwisko}`

      await prisma.user.update({
        where: { id: user.id },
        data: { name: targetName },
      })

      // Wyślij e-mail powitalny dla klienta
      const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:4000"
      try {
        await sendEmailWithTemplate({
          to: user.email,
          templateType: EmailType.REJESTRACJA_KLIENT,
          variables: {
            "{imie}": clientData.imie,
            "{nazwisko}": clientData.nazwisko,
            "{email}": user.email,
            "{linkDodajSprawa}": `${baseUrl}/dodaj-sprawe`,
          }
        })
      } catch (emailError) {
        console.error('Failed to send client welcome email:', emailError)
      }

      // Powiąż polecenie z nowym kontem (token zwalidowany wyżej, przed weryfikacją SMS).
      // Konto już istnieje, więc błąd tutaj może tylko trafić do logów.
      if (referralId) {
        try {
          await prisma.caseReferral.update({
            where: { id: referralId },
            data: {
              clientId: createdClient.id,
              status: "ZAREJESTROWANO",
              zarejestrowanoAt: new Date(),
            },
          })
        } catch (referralError) {
          console.error('Failed to link case referral on registration:', referralError)
        }
      }
    }

    // Jeśli LAW_FIRM, utwórz profil eksperta
    if (user.role === "LAW_FIRM" && userData.lawFirm) {
      // Pobierz pierwsze województwo mazowieckie jako domyślne
      const defaultVoivodeship = await prisma.voivodeship.findFirst({
        where: { nazwa: "mazowieckie" }
      })

      if (!defaultVoivodeship) {
        throw new Error("Nie znaleziono domyślnego województwa")
      }

      const nip = userData.lawFirm.nip || `TEMP${Date.now()}`
      const slug = userData.lawFirm.nazwa
        .toLowerCase()
        .replace(/[ąćęłńóśźż]/g, (char: string) => {
          const map: Record<string, string> = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' }
          return map[char] || char
        })
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') + '-' + nip.slice(-4)

      // Sprawdź czy istnieje pakiet oznaczony jako podstawowy
      const primaryPackage = await prisma.subscriptionPlan.findFirst({
        where: { isPrimary: true, aktywny: true }
      })

      let subPackage: any = null
      let pkgStart: Date | null = null
      let pkgEnd: Date | null = null

      if (primaryPackage) {
        // Pobierz typ pakietu z nazwy (PODSTAWOWY, STANDARD, PREMIUM, BIZNES)
        const packageTypeMap: Record<string, string> = {
          "PODSTAWOWY": "PODSTAWOWY",
          "STANDARD": "STANDARD",
          "PREMIUM": "PREMIUM",
          "BIZNES": "BIZNES"
        }

        subPackage = packageTypeMap[primaryPackage.typ] || null
        if (subPackage) {
          pkgStart = new Date()
          // Pakiet podstawowy przyznawany automatycznie przy rejestracji ma
          // nieograniczony czas trwania (brak daty końcowej = bezterminowo).
          pkgEnd = null
        }
      }

      const voivodeshipId = (await resolveVoivodeshipId(userData.lawFirm.voivodeshipId)) || defaultVoivodeship.id

      // Dane kontaktowe i adresowe należą do użytkownika (model User)
      await prisma.user.update({
        where: { id: user.id },
        data: {
          imie: userData.lawFirm.imieKontakt || null,
          nazwisko: userData.lawFirm.nazwiskoKontakt || null,
          numerTelefonu: phoneCheck.phone || userData.lawFirm.numerTelefonu || null,
          telefonZweryfikowany: new Date(),
          numerTelefonu2: userData.lawFirm.numerTelefonu2 || null,
          adres: userData.lawFirm.adres,
          kodPocztowy: userData.lawFirm.kodPocztowy || null,
          miasto: cleanCityName(userData.lawFirm.miasto) || userData.lawFirm.miasto,
          voivodeshipId,
        },
      })

      await prisma.lawFirm.create({
        data: {
          userId: user.id,
          // Specjalizację niesie `expertiseCategoryId`.
          expertiseCategoryId: userData.lawFirm.expertiseCategoryId || null,
          nazwa: userData.lawFirm.nazwa || userData.lawFirm.nazwa,
          slug,
          nip, // Tymczasowy NIP dla MVP
          regon: userData.lawFirm.regon || null,
          krs: userData.lawFirm.krs || null,
          pakietSubskrypcji: subPackage as any,
          dataPakietuOd: pkgStart,
          dataPakietuDo: pkgEnd,
          zgodaRegulamin: userData.lawFirm.zgodaRegulamin || false,
          zgodaPrzetwarzanie: userData.lawFirm.zgodaPrzetwarzanie || false,
          // Opiekun przypisany automatycznie na podstawie województwa siedziby
          accountManagerId: await findAccountManagerIdForVoivodeship(voivodeshipId),
        },
      })

      // Wyślij e-mail powitalny dla ekspertów
      const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:4000"
      try {
        await sendEmailWithTemplate({
          to: user.email,
          templateType: EmailType.REJESTRACJA_KANCELARIA,
          variables: {
            "{email}": user.email,
            "{nip}": nip,
            "{linkDoPanelu}": `${baseUrl}/panel-eksperta`,
          }
        })
      } catch (emailError) {
        console.error('Failed to send law firm welcome email:', emailError)
      }
    }

    // Zapis audytu rejestracji i zgód RODO
    const telemetry = body.telemetry || body.clientTelemetry || {}
    const consents = {
      zgodaRegulamin: clientData?.zgodaRegulamin ?? userData.lawFirm?.zgodaRegulamin ?? false,
      zgodaNewsletter: clientData?.zgodaNewsletter ?? false,
      zgodaMarketing: clientData?.zgodaMarketing ?? false,
      zgodaPrzetwarzanie: userData.lawFirm?.zgodaPrzetwarzanie ?? false,
    }

    await recordRegistrationAudit({
      userId: user.id,
      role: user.role,
      request,
      telemetry,
      consents,
    })

    return NextResponse.json(
      {
        message: pendingSocial
          ? "Rejestracja zakończona pomyślnie."
          : issueCaseCreationTicket
            ? "Konto zostało utworzone. Sprawdź skrzynkę email i potwierdź adres, aby móc się zalogować."
            : "Rejestracja zakończona pomyślnie. Sprawdź swoją skrzynkę email, aby potwierdzić adres.",
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
        requiresEmailVerification: !pendingSocial,
        ...(caseCreationToken ? { caseCreationToken } : {}),
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("Registration error:", error)
    return NextResponse.json(
      { error: "Wystąpił błąd podczas rejestracji" },
      { status: 500 }
    )
  }
}
