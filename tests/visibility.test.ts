import { describe, expect, it } from "vitest";
import { callInviteAllowed, callVisibility, publicShareAllowed, type CallState, type CallVisibility } from "@/server/visibility";

const now = new Date("2026-06-01T12:00:00Z");
const before = new Date(now.getTime() + 3600_000); // picks still open
const after = new Date(now.getTime() - 3600_000); // picks closed

const ME = "me";
const SUBJECT = "subject";

type Row = [string, Partial<CallState>, { userId: string | null; isMember: boolean }, Partial<CallVisibility>];

/**
 * Every role × state, and what they may see. When a leak is found, add the row that would have caught it.
 * Fields not listed in a row must be false.
 */
const table: Row[] = [
  ["released name, open and unclaimed", { lockAt: before, subjectPlaceId: "spot", previousSubjectIds: [ME] }, { userId: ME, isMember: true }, {}],
  ["released name, new owner, dispute", { lockAt: after, status: "disputed", subjectId: SUBJECT, previousSubjectIds: [ME] }, { userId: ME, isMember: true }, {}],
  ["released name, final result", { lockAt: after, status: "settled", subjectId: SUBJECT, previousSubjectIds: [ME], result: "yes" }, { userId: ME, isMember: true }, {}],
  ["reclaimed name, still private", { lockAt: after, status: "settled", subjectId: ME, previousSubjectIds: [ME] }, { userId: ME, isMember: true }, { canSeePlaceholder: true }],
  ["still inviting, all current members picked", { pendingInvites: true, namedInvites: true, allPicked: true }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canPick: true }],
  ["still inviting, settled", { pendingInvites: true, namedInvites: true, status: "settled", lockAt: after }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true }],
  ["everyone picked", { lockAt: before, allPicked: true }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canPick: true, canInvite: true }],
  ["member, open", { lockAt: before }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canPick: true, canInvite: true }],
  ["member, open call about someone else", { lockAt: before, subjectId: SUBJECT }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canPick: true }],
  ["member, locked", { lockAt: after }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true }],
  ["member, settled", { lockAt: after, status: "settled" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canSeeVoteTally: true, canShare: true }],
  ["member, cancelled", { lockAt: before, status: "cancelled" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeeOwnPick: true }],
  ["member, void", { lockAt: after, status: "void" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeVoteTally: true }],
  ["member, result proposed", { lockAt: after, status: "proposed" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true }],
  ["member, vote running", { lockAt: after, status: "disputed" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true }],
  ["pending friend, active", { lockAt: before, subjectPlaceId: "place" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canPick: true }],
  ["pending friend, settled", { lockAt: after, subjectPlaceId: "place", status: "settled" }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canSeeVoteTally: true }],
  ["subject, proposed", { lockAt: after, subjectId: SUBJECT, status: "proposed" }, { userId: SUBJECT, isMember: true }, { canSeePlaceholder: true }],
  ["subject, disputed", { lockAt: after, subjectId: SUBJECT, status: "disputed" }, { userId: SUBJECT, isMember: true }, { canSeePlaceholder: true }],
  ["subject, left group", { lockAt: before, subjectId: SUBJECT }, { userId: SUBJECT, isMember: false }, {}],
  ["subject, open", { lockAt: before, subjectId: SUBJECT }, { userId: SUBJECT, isMember: true }, { canSeePlaceholder: true }],
  ["subject, locked", { lockAt: after, subjectId: SUBJECT }, { userId: SUBJECT, isMember: true }, { canSeePlaceholder: true }],
  ["non-member, open", { lockAt: before }, { userId: ME, isMember: false }, {}],
  ["non-member, settled", { lockAt: after, status: "settled" }, { userId: ME, isMember: false }, {}],
  ["member, hidden for review", { lockAt: before, moderation: "hidden" }, { userId: ME, isMember: true }, {}],
  ["member, removed after settling", { lockAt: after, status: "settled", moderation: "removed" }, { userId: ME, isMember: true }, {}],
  ["subject, hidden", { lockAt: after, subjectId: SUBJECT, moderation: "hidden" }, { userId: SUBJECT, isMember: true }, {}],
  ["member, settled call about someone else", { lockAt: after, status: "settled", subjectId: SUBJECT }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canSeeVoteTally: true }],
  ["subject, settled call about them", { lockAt: after, status: "settled", subjectId: SUBJECT }, { userId: SUBJECT, isMember: true }, { canSeePlaceholder: true }],
  ["member, settled 'who' call naming someone else", { lockAt: after, status: "settled", kind: "member", result: SUBJECT }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canSeeVoteTally: true }],
  ["member named by a settled 'who' call", { lockAt: after, status: "settled", kind: "member", result: ME }, { userId: ME, isMember: true }, { canSeeCall: true, canSeePickCount: true, canSeeOwnPick: true, canSeeSplit: true, canSeeVoteTally: true, canShare: true }],
  ["signed out, settled", { lockAt: after, status: "settled" }, { userId: null, isMember: false }, {}],
];

const NONE: CallVisibility = {
  canSeePlaceholder: false,
  canSeeCall: false,
  canSeePickCount: false,
  canSeeOwnPick: false,
  canSeeSplit: false,
  canSeeVoteTally: false,
  canPick: false,
  canShare: false,
  canInvite: false,
};

describe("callVisibility", () => {
  it.each(table)("%s", (_name, call, viewer, expected) => {
    const state: CallState = { lockAt: before, status: "active", subjectId: null, moderation: "visible", ...call };
    expect(callVisibility(state, viewer, now)).toEqual({ ...NONE, ...expected });
  });

  it("rejects an old result link even if it was originally created by the tagged member", () => {
    expect(publicShareAllowed({
      lockAt: after, status: "settled", moderation: "visible", subjectId: SUBJECT,
      sharedBy: SUBJECT, sharerIsMember: true,
    })).toBe(false);
  });

  it("closes exactly at lock time", () => {
    const v = callVisibility({ lockAt: now, status: "active", subjectId: null, moderation: "visible" }, { userId: ME, isMember: true }, now);
    expect(v.canPick).toBe(false);
    expect(v.canSeeSplit).toBe(true);
  });
});

describe("callInviteAllowed", () => {
  type InviteCall = Parameters<typeof callInviteAllowed>[0];
  const base: InviteCall = { lockAt: before, status: "active", subjectId: null, moderation: "visible", sharedBy: ME, sharerIsMember: true };
  it.each<[string, Partial<InviteCall>, boolean]>([
    ["open call shared by a member", {}, true],
    ["picks closed", { lockAt: after }, false],
    ["closes exactly at lock time", { lockAt: now }, false],
    ["cancelled", { status: "cancelled" }, false],
    ["settled", { status: "settled", lockAt: after }, false],
    ["hidden for review", { moderation: "hidden" }, false],
    ["sharer left the group", { sharerIsMember: false }, false],
    ["pending friend", { subjectPlaceId: "place" }, false],
    ["group with named invites", { namedInvites: true }, false],
    ["call about someone else", { subjectId: SUBJECT }, false],
    ["call about the sharer", { subjectId: SUBJECT, sharedBy: SUBJECT }, false],
  ])("%s", (_name, change, expected) => {
    expect(callInviteAllowed({ ...base, ...change }, now)).toBe(expected);
  });
});
