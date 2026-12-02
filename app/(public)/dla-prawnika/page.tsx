import { SITE_OG_IMAGE, SITE_TWITTER_IMAGE } from "@/lib/og-image"
import { Metadata } from "next"
import ForLawyersClientPage from "./ForLawyersClientPage"

const title = "Platforma dla prawników bez prowizji"
const description =
  "Łatwy dostęp do spraw, które pasują do Ciebie. Sprawnie przeglądaj zgłoszenia, wybieraj sprawy zgodne z Twoją specjalizacją i pracuj na własnych warunkach."

// `openGraph` i `twitter` na podstronie zastępują całe obiekty z app/layout.tsx,
// więc trzeba tu podać także adres i obrazek.
export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "Prosta Sprawa",
    url: "/dla-prawnika",
    images: [SITE_OG_IMAGE],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: [SITE_TWITTER_IMAGE],
  },
}

export default function ForLawyersPage() {
  return <ForLawyersClientPage />
}
