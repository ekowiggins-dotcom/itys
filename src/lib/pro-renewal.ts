import { newYearSeason } from "./season";

export const renewalTitle = "Your predictions are safe.";

/** Use the upcoming year during the New Year campaign, then keep that year throughout play. */
export function renewalMessage(now: Date) {
  const year = newYearSeason(now)?.year ?? now.getUTCFullYear();
  return `Keep playing and discover your ${year} results together. Anyone in this group can unlock new questions and invites with Who’ll Pro.`;
}
