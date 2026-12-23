"use client";

import { NewYearBanner } from "../../components/NewYearBanner";
import type { NewYearSeason } from "@/lib/season";

/** Tells GroupChrome to open the New Year list sheet. */
export const NEW_LIST_EVENT = "wholl-new-list";

/** On the Calls tab during the New Year edition, until the group has the list: opens it, ready to post. */
export function NewYearCard({ season }: { season: NewYearSeason }) {
  return (
    <NewYearBanner season={season}>
      <button type="button" className="new-year-go" onClick={() => window.dispatchEvent(new Event(NEW_LIST_EVENT))}>
        Start our {season.year} list
      </button>
    </NewYearBanner>
  );
}
