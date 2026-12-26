import { newYearSeason } from "./season";

export const renewalTitle = "Your predictions are safe.";

/** Use the upcoming year during the New Year campaign, then keep that year throughout play. */
export function renewalMessage(now: Date, payerName?: string) {
  const year = newYearSeason(now)?.year ?? now.getUTCFullYear();
  const action = payerName ? `${payerName} can renew` : "Renew";
  return `Keep playing and discover your ${year} results together. ${action} Who’ll Pro to create new questions or invite more friends.`;
}
