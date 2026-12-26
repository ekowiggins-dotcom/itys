import { describe, expect, it } from "vitest";
import { validateNewCall } from "@/server/calls";
import { findBlocked } from "@/server/content-filter";
import { presets } from "@/app/groups/[id]/NewCallForm";
import { LEAD_QUESTION, newYearList, newYearSeason, stageTimes } from "@/lib/season";

describe("New Year edition", () => {
  it("runs from 20 December to 6 January and names the right year", () => {
    expect(newYearSeason(new Date("2026-12-19T23:59:00Z"))).toBeNull();
    expect(newYearSeason(new Date("2026-12-20T00:00:00Z"))).toEqual({ year: 2027, before: true });
    expect(newYearSeason(new Date("2027-01-01T00:00:00Z"))).toEqual({ year: 2027, before: false });
    expect(newYearSeason(new Date("2027-01-06T23:59:00Z"))).toEqual({ year: 2027, before: false });
    expect(newYearSeason(new Date("2027-01-07T00:00:00Z"))).toBeNull();
    expect(newYearSeason(new Date("2027-06-01T00:00:00Z"))).toBeNull();
  });

  // Local times, as on a phone.
  const moments = [new Date(2026, 11, 20, 12), new Date(2026, 11, 28, 9), new Date(2026, 11, 31, 10), new Date(2026, 11, 31, 20, 30), new Date(2027, 0, 3, 12), new Date(2027, 0, 6, 20, 30)];
  const list = (now: Date) => newYearList(newYearSeason(now)!, now);

  it("starts with five 'who' questions ticked: two for the night, two for January, one for the year", () => {
    const all = list(moments[0]);
    expect(all.filter((q) => q.on).map((q) => q.stage)).toEqual(["night", "night", "january", "january", "year"]);
    expect(all.length).toBeGreaterThan(5);
    expect(new Set(all.map((q) => q.text)).size).toBe(all.length);
    for (const q of all) {
      expect(q.text).toMatch(/^Who’ll .+\?$/);
      expect(findBlocked(q.text)).toBeNull();
    }
    expect(all.find((q) => q.text === LEAD_QUESTION)).toMatchObject({ stage: "night", on: true });
  });

  it("only offers questions the server accepts, at any point in the season", () => {
    for (const now of moments) {
      const season = newYearSeason(now)!;
      for (const q of list(now)) {
        const t = stageTimes(q.stage, season, now)!;
        expect(t.event.getTime()).toBeGreaterThan(t.lock.getTime());
        expect(() => validateNewCall({ text: q.text, kind: "member", lockAt: t.lock.toISOString(), eventAt: t.event.toISOString() }, now)).not.toThrow();
      }
    }
  });

  it("drops the night questions once it's too late for them, and everything in the last hour", () => {
    expect(moments.map((now) => list(now).filter((q) => q.on).length)).toEqual([5, 5, 5, 3, 3, 0]);
    expect(moments.map((now) => list(now).some((q) => q.stage === "night"))).toEqual([true, true, true, false, false, false]);
  });

  it("shows only one shortcut for each deadline, including Fridays and Saturdays", () => {
    for (let day = 20; day <= 31; day++) {
      const times = presets(new Date(2026, 11, day, 12)).map((p) => p.date.getTime());
      expect(new Set(times).size).toBe(times.length);
    }
  });

  it("offers New Year's Eve as a deadline until the day itself", () => {
    const eve = (now: Date) => presets(now).some((p) => p.label === "New Year’s Eve");
    // On the day itself "Tonight" is the same time.
    expect(moments.map(eve)).toEqual([true, true, false, false, false, false]);
  });
});
