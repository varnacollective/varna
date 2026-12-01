/**
 * Where to go after signing in, from a `?next=` value. Only a path on this
 * site is accepted (never another site), and only the OAuth consent page for
 * now, so a link can't send a user somewhere unexpected.
 */
const ALLOWED = ["/oauth/consent"];

export function safeNextPath(value: string | null | undefined): string | null {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(value, "https://varna.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://varna.invalid" || !ALLOWED.includes(url.pathname)) return null;
  return url.pathname + url.search;
}
