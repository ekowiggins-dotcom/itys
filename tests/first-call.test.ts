import { beforeAll, describe, expect, it } from "vitest";
import { callsForMember } from "@/server/call-views";
import type { Db } from "@/server/db/types";
import { startWithFirstCall } from "@/server/first-call";
import { groupForMember, myGroups } from "@/server/groups";
import { signUp, testDb } from "./helpers";

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

const T0 = new Date("2026-06-01T12:00:00Z");
const inHours = (h: number) => new Date(T0.getTime() + h * 3600_000).toISOString();

describe("first call", () => {
  it("makes the group with you as admin and posts the call, which you can pick and send", async () => {
    const { user } = await signUp(db, "Ada");
    const { groupId, callId } = await startWithFirstCall(
      db,
      user,
      { groupName: "Uni crew", timeZone: "Europe/Istanbul", call: { text: "Will we book the trip?", kind: "yes_no", lockAt: inHours(48), eventAt: inHours(48) } },
      T0,
    );
    const group = await groupForMember(db, user, groupId);
    expect(group.name).toBe("Uni crew");
    expect((await myGroups(db, user)).map((g) => g.role)).toEqual(["admin"]);
    const [call] = await callsForMember(db, user, groupId, T0);
    expect(call.id).toBe(callId);
    expect(call.canPick).toBe(true);
    expect(call.canInvite).toBe(true);
  });

  it("checks the call before making the group, so a bad call leaves nothing behind", async () => {
    const { user } = await signUp(db, "Bo");
    const tooSoon = { text: "Will it rain?", kind: "yes_no" as const, lockAt: inHours(0.5), eventAt: inHours(0.5) };
    await expect(startWithFirstCall(db, user, { groupName: "Flat", timeZone: "UTC", call: tooSoon }, T0)).rejects.toThrow(/at least an hour/);
    await expect(
      startWithFirstCall(db, user, { groupName: "Flat", timeZone: "UTC", call: { ...tooSoon, text: "Hi", lockAt: inHours(24), eventAt: inHours(24) } }, T0),
    ).rejects.toThrow();
    expect(await myGroups(db, user)).toEqual([]);
  });
});
