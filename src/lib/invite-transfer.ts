/** Only these relative paths can travel from the paste control into sign-in. */
const groupInvite = /^\/join\/[A-Za-z0-9_-]{22}$/;
export function invitePath(value: string): string | null {
  return value.length === 28 && groupInvite.test(value) ? value : null;
}

/** The web fallback accepts the same exact link as the native button. */
export function pastedPath(value: string, origin: string): string | null {
  const text = value.trim();
  if (value.length > 2048 || !text.startsWith(origin)) return null;
  return invitePath(text.slice(origin.length));
}

export const pasteSuffix = "?via=paste";
export function isPasteDestination(next: string) {
  return next.endsWith(pasteSuffix) && !!invitePath(next.slice(0, -pasteSuffix.length));
}

/** A named invite can collect a missing display name when the friend chooses their place. */
export function afterSignIn(next: string, name: string | null) {
  return name || isPasteDestination(next) ? next : "/welcome?next=" + encodeURIComponent(next);
}
