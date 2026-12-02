/**
 * Front page ("/") opened in iOS Safari: all animation is switched off.
 *
 * Detection exists in two places that must stay in sync:
 * - IOS_SAFARI_HOME_INLINE_SCRIPT runs before the first paint (first page load),
 * - isIosSafariDevice() / isIosSafariHome() are used by React code (client-side navigation).
 */

export const IOS_SAFARI_HOME_PATH = "/";
export const IOS_SAFARI_HOME_CLASS = "ios-safari-home-static";

export function isIosSafariDevice(userAgent: string, maxTouchPoints: number): boolean {
  // iPadOS in "request desktop website" mode reports a Macintosh UA, but a real Mac has no touch points.
  const isIos = /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  // Chrome, Firefox, Edge and Opera on iOS also use WebKit and contain "Safari/" — exclude them.
  const isSafari = /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent);
  return isIos && isSafari;
}

export function isIosSafariHome(pathname: string): boolean {
  if (typeof window === "undefined") return false;
  return pathname === IOS_SAFARI_HOME_PATH && isIosSafariDevice(navigator.userAgent, navigator.maxTouchPoints);
}

// Same rules as isIosSafariDevice() above, written as plain ES5 for an inline <script>.
export const IOS_SAFARI_HOME_INLINE_SCRIPT = String.raw`(function () {
  try {
    var ua = navigator.userAgent;
    var ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    var safari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
    if (ios && safari && location.pathname === "${IOS_SAFARI_HOME_PATH}") {
      document.documentElement.classList.add("${IOS_SAFARI_HOME_CLASS}");
    }
  } catch (e) {}
})();`;
