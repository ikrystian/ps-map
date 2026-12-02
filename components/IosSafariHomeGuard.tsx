"use client";

import { usePathname } from "next/navigation";
import { MotionGlobalConfig } from "framer-motion";
import { useEffect } from "react";
import { IOS_SAFARI_HOME_CLASS, isIosSafariHome } from "@/lib/ios-safari-home";

let instantMotionApplied = false;

/**
 * Framer Motion reads MotionGlobalConfig.instantAnimations when an animation starts, so it is
 * set during render, before page content mounts. It is only written when the value changes.
 */
function setInstantMotion(instant: boolean) {
  if (instant === instantMotionApplied) return;
  instantMotionApplied = instant;
  MotionGlobalConfig.instantAnimations = instant;
}

/**
 * Global switch for the iOS Safari front page. Framer Motion animations become instant here;
 * CSS animations and transitions are disabled through the html class (see globals.css).
 * The class is also set before the first paint by IOS_SAFARI_HOME_INLINE_SCRIPT in app/layout.tsx.
 */
export function IosSafariHomeGuard() {
  const active = isIosSafariHome(usePathname());

  if (typeof window !== "undefined") setInstantMotion(active);

  useEffect(() => {
    document.documentElement.classList.toggle(IOS_SAFARI_HOME_CLASS, active);
  }, [active]);

  return null;
}
