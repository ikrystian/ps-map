import { getSocialRegistrationInfo } from "@/lib/social-registration"
import { Metadata } from "next"
import LawFirmRegisterClientPage from "./LawFirmRegisterClientPage"

export const metadata: Metadata = {
  title: "Rejestracja dla Eksperta i Prawników",
  description: "Zarejestruj swój profil w portalu Prosta Sprawa. Zyskaj profil w wyszukiwarce i zacznij pozyskiwać wartościowych klientów.",
}

export default async function LawFirmRegisterPage() {
  const socialRegistration = await getSocialRegistrationInfo()

  return <LawFirmRegisterClientPage socialRegistration={socialRegistration} />
}
