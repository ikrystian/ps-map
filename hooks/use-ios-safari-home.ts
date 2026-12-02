"use client";

import { usePathname } from "next/navigation";
import { isIosSafariHome } from "@/lib/ios-safari-home";

/**
 * True on the front page opened in iOS Safari. Always false on the server, so only use it
 * where the markup is identical on server and client (effects, or conditionally mounted
 * client-only components).
 */
export function useIosSafariHome(): boolean {
  return isIosSafariHome(usePathname());
}
