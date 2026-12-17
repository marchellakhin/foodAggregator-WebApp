/**
 * Entry points for GoFood and GrabFood.
 *
 * These HTTPS URLs are intended to use the marketplace's app-link handling on
 * supported mobile devices. If the app cannot handle the link, the browser
 * opens the marketplace website instead.
 */
const PLATFORM_APP_LINKS = {
  gofood: "https://gofood.co.id/",
  grabfood: "https://food.grab.com/id/en/",
} as const;

export function getPlatformAppLink(platformCode: string): string | null {
  if (platformCode === "gofood" || platformCode === "grabfood") {
    return PLATFORM_APP_LINKS[platformCode];
  }

  return null;
}
