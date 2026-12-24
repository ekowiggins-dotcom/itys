/**
 * The New Year edition: from 20 December to 6 January the app offers calls about the year ahead ("Call 2027 before
 * it happens"). It turns itself on and off by date, so there is nothing to remove afterwards.
 */

export type NewYearSeason = {
  /** The year being called: 2027 from 20 December 2026 to 6 January 2027. */
  year: number;
  /** False once the new year has started. */
  before: boolean;
};

/** The season at an instant (UTC dates; being a few hours off at the edges doesn't matter), or null outside it. */
export function newYearSeason(now: Date): NewYearSeason | null {
  const [y, m, d] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  if (m === 11 && d >= 20) return { year: y + 1, before: true };
  if (m === 0 && d <= 6) return { year: y, before: false };
  return null;
}

/** 21:00 on New Year's Eve in the phone's local time: everyone has picked before the party. */
export const newYearsEve = (year: number) => new Date(year - 1, 11, 31, 21);

/** Picks for the January and year-long questions stay open until this evening, so friends who join late can play. */
export const listCloses = (year: number) => new Date(year, 0, 6, 21);

export const MIN_LIST = 2;
export const MAX_LIST = 10;

export type ListStage = "night" | "january" | "year";

export const STAGES: Record<ListStage, { title: string; closes: string; known: string }> = {
  night: { title: "New Year’s Eve", closes: "Picks close 31 Dec, 21:00", known: "You find out on New Year’s Day" },
  january: { title: "January", closes: "Picks close 6 Jan", known: "You find out on 1 February" },
  year: { title: "The whole year", closes: "Picks close 6 Jan", known: "You find out at the end of the year" },
};

/** When picks close and when the answer is known for a stage, in the phone's local time. Null once it's too late. */
export function stageTimes(stage: ListStage, { year }: NewYearSeason, now: Date): { lock: Date; event: Date } | null {
  const lock = stage === "night" ? newYearsEve(year) : listCloses(year);
  if (lock.getTime() - now.getTime() < 3_600_000) return null;
  const event = stage === "night" ? new Date(year, 0, 1, 12) : stage === "january" ? new Date(year, 1, 1, 12) : new Date(year, 11, 31, 12);
  return { lock, event };
}

export type ListQuestion = {
  text: string;
  stage: ListStage;
  /** Ticked to begin with. The rest are one tap away. */
  on: boolean;
};

const QUESTIONS: ListQuestion[] = [
  { text: "Who’ll get drunk first?", stage: "night", on: true },
  { text: "Who’ll get the first text after midnight?", stage: "night", on: true },
  { text: "Who’ll fall asleep before midnight?", stage: "night", on: false },
  { text: "Who’ll lose their phone?", stage: "night", on: false },
  { text: "Who’ll be the last one standing?", stage: "night", on: false },
  { text: "Who’ll last longest in Dry January?", stage: "january", on: true },
  { text: "Who’ll get laid first?", stage: "january", on: true },
  { text: "Who’ll break their resolution first?", stage: "january", on: false },
  { text: "Who’ll get married first?", stage: "year", on: true },
  { text: "Who’ll quit their job first?", stage: "year", on: false },
  { text: "Who’ll move abroad first?", stage: "year", on: false },
];

/**
 * The New Year list: "Who'll…?" questions answered by picking a friend. Whoever starts it chooses which ones go on
 * (and adds their own). Some are settled the morning after New Year's Eve, some at the end of January and some at
 * the end of the year, so the group gets a winner within days and something to argue about all year. Stages whose
 * deadline has passed are left out.
 */
export function newYearList(season: NewYearSeason, now: Date): ListQuestion[] {
  return QUESTIONS.filter((q) => stageTimes(q.stage, season, now));
}

/** The question that leads the invite message, when it's on the list. */
export const LEAD_QUESTION = QUESTIONS[1].text;

/** The name saved on the list's calls. */
export const listName = (season: NewYearSeason) => String(season.year);
