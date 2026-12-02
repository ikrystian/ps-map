import { GET as getLawFirm } from "@/app/api/law-firms/[id]/route"
import { NextRequest } from "next/server"

// Alias GET /api/law-firms/[id] (które przyjmuje też slug) — jedna odpowiedź publiczna w jednym miejscu.
// Dawny własny kod zwracał e-mail logowania i pełne rekordy User autorów opinii.
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  return getLawFirm(req, { params: params.then(({ slug }) => ({ id: slug })) })
}
