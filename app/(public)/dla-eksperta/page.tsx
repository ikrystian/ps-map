import { Metadata } from "next"
import { JsonLd } from "@/components/JsonLd"
import { SITE_OG_IMAGE, SITE_TWITTER_IMAGE } from "@/lib/og-image"
import { EXPERT_FAQ } from "./content"
import ForExpertsClientPage from "./ForExpertsClientPage"

const title = "Dla eksperta: sprawy z Twojej dziedziny"
const description =
  "Rzeczoznawcy, geodeci, doradcy podatkowi, tłumacze przysięgli i inni eksperci. Odpowiadasz na sprawy ze swojej dziedziny. Konto za darmo, 0% prowizji."

// `openGraph` i `twitter` na podstronie zastępują całe obiekty z app/layout.tsx,
// więc trzeba tu podać także adres i obrazek.
export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    siteName: "Prosta Sprawa",
    url: "/dla-eksperta",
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

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: EXPERT_FAQ.map(({ question, answer }) => ({
    "@type": "Question",
    name: question,
    acceptedAnswer: { "@type": "Answer", text: answer },
  })),
}

export default function ForExpertsPage() {
  return (
    <>
      <JsonLd data={faqJsonLd} />
      <ForExpertsClientPage />
    </>
  )
}
