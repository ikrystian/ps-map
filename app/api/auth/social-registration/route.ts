import { clearPendingSocialRegistration } from "@/lib/social-registration"
import { NextResponse } from "next/server"

// Rezygnacja z rejestracji przez Google — formularze wracają do zwykłej rejestracji e-mailem.
export async function DELETE() {
  await clearPendingSocialRegistration()
  return NextResponse.json({ success: true })
}
