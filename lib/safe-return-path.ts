const localOrigin = "https://actyl.invalid";

export function safeReturnPath(value: string | null | undefined, fallback: string): string {
  if (!value?.startsWith("/") || value.startsWith("//")) return fallback;

  try {
    const { origin, pathname, search, hash } = new URL(value, localOrigin);
    if (origin === localOrigin && pathname.startsWith("/") && !pathname.startsWith("//")) {
      return pathname + search + hash;
    }
  } catch {
    // Une destination invalide revient à la page par défaut.
  }
  return fallback;
}
