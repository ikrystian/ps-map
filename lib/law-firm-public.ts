/**
 * Publiczny widok profilu eksperta (GET /api/law-firms/[id]).
 *
 * Zapytanie pobiera całe `LawFirm` razem z `user` i `companyData`, bo ten sam endpoint obsługuje
 * też panel eksperta. Dla kogokolwiek poza właścicielem profilu odpowiedź przechodzi przez
 * białą listę poniżej — nowe kolumny w modelu nie trafiają więc do publicznego JSON-a same
 * z siebie. Dodając pole do profilu publicznego, dopisz je tutaj.
 */

/** Pola kancelarii pokazywane na profilu publicznym (po spłaszczeniu danych kontaktowych z User). */
const PUBLIC_LAW_FIRM_FIELDS = [
  "id",
  "slug",
  "nazwa",
  "opis",
  "logo",
  "zdjecieGlowne",
  "galeriaZdjec",
  "filmYouTube",
  "statusGodzinyOtwarcia",
  "godzinyOtwarcia",
  "linkLinkedIn",
  "linkFacebook",
  "linkInstagram",
  "linkTwitter",
  "stronaWww",
  "edukacja",
  "oirpMiasto",
  "oirpWpis",
  "oirpStatus",
  "oraMiasto",
  "oraWpis",
  "oraStatus",
  "unikatowyOpisUslugi",
  "slowaKluczowe",
  "bieglySadowy",
  "bieglySadowyNazwaSadu",
  "calaPolska",
  "onlineOnly",
  "wyswietleniaProfilu",
  "zweryfikowana",
  "pakietSubskrypcji",
  "expertiseCategoryId",
  "expertiseCategory",
  // Dane kontaktowe i adres z User (po flattenLawFirmUser) — bez e-maila logowania
  "numerTelefonu",
  "numerTelefonu2",
  "adres",
  "kodPocztowy",
  "miasto",
  "voivodeshipId",
  "voivodeship",
  // Relacje
  "voivodeships",
  "cities",
  "categories",
  "services",
  "certificates",
  "blogPosts",
  "consultationAvailabilities",
  "badges",
  // Wyliczane w route
  "avgRating",
  "reviewCount",
  "skillLawFocusActive",
  "przyjmujeBezposrednieZapytania",
  "naUrlopie",
] as const

type AnyRecord = Record<string, any>

/**
 * Opinia na profilu: tylko pola, które widzi odwiedzający. Dla opinii anonimowej nie wysyłamy
 * danych autora (UI je ukrywa, ale odpowiedź API byłaby wtedy jedynym miejscem, gdzie widać kto ją napisał).
 */
function toPublicReview(review: AnyRecord) {
  return {
    id: review.id,
    ocenaOgolna: review.ocenaOgolna,
    profesjonalizm: review.profesjonalizm,
    komunikacja: review.komunikacja,
    terminowosc: review.terminowosc,
    stosunekJakosci: review.stosunekJakosci,
    tytulOpinii: review.tytulOpinii,
    trescOpinii: review.trescOpinii,
    polecam: review.polecam,
    anonimowa: review.anonimowa,
    odpowiedz: review.odpowiedz,
    dataOdpowiedzi: review.dataOdpowiedzi,
    createdAt: review.createdAt,
    client: review.anonimowa
      ? { imie: "", nazwisko: "", user: { image: null } }
      : {
          imie: review.client?.imie ?? "",
          nazwisko: review.client?.nazwisko ?? "",
          user: { image: review.client?.user?.image ?? null },
        },
  }
}

export function toPublicLawFirm(lawFirm: AnyRecord) {
  const result: AnyRecord = {}
  for (const field of PUBLIC_LAW_FIRM_FIELDS) {
    if (field in lawFirm) result[field] = lawFirm[field]
  }
  result.reviews = Array.isArray(lawFirm.reviews) ? lawFirm.reviews.map(toPublicReview) : []
  return result
}
