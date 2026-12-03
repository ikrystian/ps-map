import { getSocialRegistrationInfo } from "@/lib/social-registration"
import { Metadata } from "next"
import ClientRegisterClientPage from "./ClientRegisterClientPage"

export const metadata: Metadata = {
  title: "Rejestracja Konta Klienta",
  description: "Zarejestruj się jako klient, aby bezpłatnie opisywać swoje sprawy prawne i otrzymywać oferty pomocy prawnej od sprawdzonych ekspertów.",
}

export default async function ClientRegisterPage() {
  const socialRegistration = await getSocialRegistrationInfo()

  return <ClientRegisterClientPage socialRegistration={socialRegistration} />
}
