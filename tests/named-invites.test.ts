import { changeComment } from "@/server/comments";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { signUp, testDb } from "./helpers";
import { deleteAccount } from "@/server/account";
import { startWithCallList } from "@/server/call-lists";
import { startWithFirstCall } from "@/server/first-call";
import { callsForMember } from "@/server/call-views";
import { createCallInvite } from "@/server/call-invites";
import { rankingFor } from "@/server/rankings";
import { createShareLink, publicResult } from "@/server/sharing";
import { cancelJoinRequest, myJoinRequests, myNameResets } from "@/server/invite-places";
import { correctMyName, adminSelections, resetSelection, claimInvite, adminJoinRequests, requestToJoin, reviewJoinRequest, pendingApprovals, addInviteName, addMember, adminInvites, groupForMember, invitePreview, joinGroup, leaveGroup, myGroups, resetInvite } from "@/server/groups";
import { calls, notifications } from "@/server/db/schema";
import { createCall, pick, unpick } from "@/server/calls";
import { reportCall, reviewQueue } from "@/server/moderation";
import { inbox, renderNotifications } from "@/server/notifications";
import { disputeResult, proposeResult, runDueCalls, voteOnResult } from "@/server/lifecycle";
import type { Db } from "@/server/db/types";

let db: Db;
beforeAll(async () => { db = await testDb(); });
const at = (h: number) => new Date(Date.UTC(2026, 11, 24, 12 + h));
let n = 0;
const ip = () => `10.2.0.${++n}`;
const item = { text: "Will Maya finish a marathon?", kind: "yes_no" as const,
  reservedName: "Maya", lockAt: at(2), eventAt: at(2) };
const plain = { text: "Will it snow this year?", kind: "yes_no" as const, lockAt: at(4), eventAt: at(5) };

async function setup() {
  const { user: host } = await signUp(db, "Ada");
  const { user: maya } = await signUp(db, "AnotherName");
  const { user: leo } = await signUp(db, "Leo");
  const { groupId: id, callIds } = await startWithCallList(db, host, {
    groupName: "Uni", timeZone: "UTC", names: ["Maya", "Leo"], items: [item, plain], list: "2027",
  }, at(0));
  const group = await groupForMember(db, host, id);
  const shared = group.inviteToken!;
  const places = await adminInvites(db, host, id);
  const invite = async (name: string) => {
    const place = places.find((p) => p.name === name)!;
    const preview = await invitePreview(db, shared, ip(), maya, at(0));
    const placeId = preview!.choices!.names.find((p) => p.name === name)!.id;
    return { link: place.token!, placeId };
  };
  return { host, maya, leo, id, callIds, shared, M: await invite("Maya"), L: await invite("Leo") };
}

describe("reserved names and private votes", () => {
  it("admits a listed friend on the first tap and binds the tag to the account before access", async () => {
    const { host, maya, leo, id, shared, M, L, callIds } = await setup();
    const publicPage = await invitePreview(db, shared, ip(), null, at(0));
    expect(publicPage?.list?.questions.map((q) => q.text)).toEqual([plain.text]);
    expect(publicPage?.choices).toBeUndefined();
    const personal = await invitePreview(db, M.link, ip(), maya, at(0));
    expect(personal?.choices?.names.map((p) => p.name)).toEqual(["Maya"]);
    for (const v of [publicPage, personal, await invitePreview(db, shared, ip(), maya, at(0))]) {
      for (const secret of [item.text, M.link, L.link]) expect(JSON.stringify(v)).not.toContain(secret);
    }
    await expect(joinGroup(db, maya, shared, "Leo", ip(), at(0))).rejects.toThrow(/Choose/);
    await expect(claimInvite(db, maya, M.link, L.placeId, ip(), at(0))).rejects.toThrow();
    await expect(db.transaction((tx) => addMember(tx, id, maya, "Leo", at(0)))).rejects.toThrow();
    await expect(callsForMember(db, maya, id, at(0))).rejects.toThrow();
    await expect(createCallInvite(db, host, callIds[1], at(0))).rejects.toThrow();
    await expect(claimInvite(db, maya, shared, M.placeId, ip(), at(0))).resolves.toBe(id);
    expect(await pendingApprovals(db, host)).toEqual([]);
    const privateCard = (await callsForMember(db, maya, id, at(0))).find((c) => c.id === callIds[0]);
    expect(privateCard).toMatchObject({ list: "2027", listPosition: 0, text: "", canPick: false, isAboutMe: true });
    expect(await myJoinRequests(db, maya)).toEqual([]);
    expect((await groupForMember(db, maya, id)).me.displayName).toBe("Maya");
    await expect(adminInvites(db, maya, id)).rejects.toThrow();
    await expect(claimInvite(db, maya, L.link, L.placeId, ip(), at(0))).rejects.toThrow();
    await expect(claimInvite(db, leo, shared, M.placeId, ip(), at(0))).rejects.toThrow();
    expect(await invitePreview(db, M.link, ip(), leo, at(0))).toBeNull();
    await expect(pick(db, maya, callIds[0], "yes", at(1))).rejects.toThrow(/about you/);
    await leaveGroup(db, maya, id, at(1));
    await joinGroup(db, maya, shared, "", ip(), at(1));
    expect((await callsForMember(db, maya, id, at(1))).find((c) => c.id === callIds[0])).toMatchObject({ isAboutMe: true, text: "", canHide: true });
  });

  it("keeps new names off the list and shows the current admin while waiting", async () => {
    const { host, maya, leo, id, shared, M, L, callIds } = await setup();
    await expect(requestToJoin(db, maya, M.link, "Jules", ip(), at(0))).rejects.toThrow();
    for (const taken of [" mAYa ", "Leo", "Ada"]) {
      await expect(requestToJoin(db, maya, shared, taken, ip(), at(0))).rejects.toThrow(/already/);
    }
    await requestToJoin(db, maya, shared, "Jules", ip(), at(0));
    await requestToJoin(db, maya, shared, "Jules", ip(), at(0));
    expect(await pendingApprovals(db, host)).toEqual([{ groupId: id, name: "Uni", total: 1 }]);
    expect(await myGroups(db, maya)).toEqual([]);
    expect((await myJoinRequests(db, maya))[0]).toMatchObject({ admin: "Ada", name: "Jules" });
    expect((await invitePreview(db, shared, ip(), leo))?.choices?.names.map(p => p.name)).toEqual(["Leo", "Maya"]);
    const [request] = await adminJoinRequests(db, host, id);
    expect(request).toMatchObject({ name: "Jules", profile: "AnotherName" });
    await expect(adminJoinRequests(db, maya, id)).rejects.toThrow();
    await expect(reviewJoinRequest(db, maya, id, request.id, "approve")).rejects.toThrow();
    await expect(callsForMember(db, maya, id, at(0))).rejects.toThrow();
    await expect(pick(db, maya, callIds[0], "yes", at(1))).rejects.toThrow();
    await claimInvite(db, leo, shared, L.placeId, ip(), at(1));
    await leaveGroup(db, host, id, at(1));
    expect((await myJoinRequests(db, maya))[0].admin).toBe("Leo");
    await reviewJoinRequest(db, leo, id, request.id, "approve", at(1));
    expect((await groupForMember(db, maya, id)).me.displayName).toBe("Jules");
    expect(await myJoinRequests(db, maya)).toEqual([]);
    await expect(claimInvite(db, maya, shared, M.placeId, ip(), at(1))).rejects.toThrow();
  });

  it("clears pending requests when the guest takes a listed name instead", async () => {
    const { host, maya, id, shared, M } = await setup();
    await requestToJoin(db, maya, shared, "Extra", ip(), at(0));
    const [request] = await adminJoinRequests(db, host, id);
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    expect(await adminJoinRequests(db, host, id)).toEqual([]);
    await expect(reviewJoinRequest(db, host, id, request.id, "approve")).rejects.toThrow();
  });

  it("holds the split until the last listed friend joins and all eligible friends pick", async () => {
    const { host, maya, leo, id, shared, M, L, callIds: [tagged, open] } = await setup();
    await claimInvite(db, leo, shared, L.placeId, ip(), at(0));
    for (const callId of [tagged, open]) {
      await pick(db, host, callId, "yes", at(1));
      await pick(db, leo, callId, "yes", at(1));
    }
    const lookup = async (callId: string) => (await callsForMember(db, host, id, at(1))).find(c => c.id === callId);
    for (const callId of [tagged, open]) {
      expect(await lookup(callId)).toMatchObject({ pickCount: 2, pendingInvites: 1, split: null });
    }
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    expect(await lookup(tagged)).toMatchObject({ pendingInvites: 0, split: { yes: 2 } });
    expect(await lookup(open)).toMatchObject({ pendingInvites: 0, split: null });
    await pick(db, maya, open, "no", at(1));
    expect((await lookup(open))?.split).toEqual({ yes: 2, no: 1 });
    await resetSelection(db, host, id, maya.id, (await adminSelections(db, host, id))[maya.id].ref, at(1));
    expect(await lookup(tagged)).toMatchObject({ pendingInvites: 1, split: null });
  });

  it("withholds a settled answer, points, alerts and shares until the list is complete", async () => {
    const { host, maya, leo, id, shared, M, L, callIds: [, open] } = await setup();
    await claimInvite(db, leo, shared, L.placeId, ip(), at(0));
    await pick(db, host, open, "yes", at(1));
    await pick(db, leo, open, "no", at(1));
    await runDueCalls(db, at(4));
    const view = async (h: number) => (await callsForMember(db, host, id, at(h))).find(c => c.id === open);
    expect(await view(4)).toMatchObject({ locked: true, split: null });
    const [c] = await db.select().from(calls).where(eq(calls.id, open));
    await proposeResult(db, c.settlerId === host.id ? host : leo, open, "yes", at(6));
    await runDueCalls(db, at(31));
    expect(await view(31)).toMatchObject({ status: "settled", result: null, proposedResult: null, split: null,
      rightCount: null, myPoints: null, counted: null, canShare: false });
    expect((await inbox(db, host)).some(r => r.type === "settled")).toBe(false);
    expect((await rankingFor(db, host, id, "all-time")).calls).toBe(0);
    await expect(createShareLink(db, host, open, at(31))).rejects.toThrow(/invite list/);
    await claimInvite(db, maya, M.link, M.placeId, ip(), at(32));
    expect(await view(32)).toMatchObject({ result: "yes", split: { yes: 1, no: 1 }, canShare: true });
    const token = await createShareLink(db, host, open, at(32));
    expect(await publicResult(db, token, null, at(32))).not.toBeNull();
    await addInviteName(db, host, id, "Sam");
    expect(await publicResult(db, token, null, at(33))).toBeNull();
  });

  it("lets confirmed friends answer before Maya joins, then conceals even an already settled result", async () => {
    const { host, maya, leo, id, shared, M, L, callIds: [callId] } = await setup();
    await claimInvite(db, leo, shared, L.placeId, ip(), at(0));
    expect((await callsForMember(db, leo, id, at(0))).find((c) => c.id === callId)).toMatchObject({ text: item.text, subject: "Maya", canPick: true });
    await pick(db, host, callId, "yes", at(1));
    await pick(db, leo, callId, "no", at(1));
    await changeComment(db, leo, callId, { op: "comment", body: "Training for the marathon!" }, at(1));
    await runDueCalls(db, at(2));
    const [c] = await db.select().from(calls).where(eq(calls.id, callId));
    await proposeResult(db, c.settlerId === host.id ? host : leo, callId, "yes", at(3));
    await runDueCalls(db, at(28));
    await expect(createShareLink(db, host, callId, at(28))).rejects.toThrow();
    await claimInvite(db, maya, M.link, M.placeId, ip(), at(29));
    const view = (await callsForMember(db, maya, id, at(29))).find((x) => x.id === callId)!;
    expect(view).toMatchObject({ isAboutMe: true, canHide: true, status: "settled", text: "", result: null, proposedResult: null,
      options: [], split: null, comments: [], voteTally: null, canVote: false, canPick: false });
    expect(JSON.stringify([view, await inbox(db, maya)])).not.toContain("marathon");
    expect((await callsForMember(db, leo, id, at(29))).find((x) => x.id === callId)?.result).toBe("yes");
    await reportCall(db, maya, callId, "about_me", at(29));
    expect((await callsForMember(db, host, id, at(29))).some((x) => x.id === callId)).toBe(false);
  });

  it("keeps competing claims separate and only admits the approved account", async () => {
    const { host, maya, leo, id, shared } = await setup();
    await requestToJoin(db, leo, shared, "New name", ip(), at(0));
    await requestToJoin(db, maya, shared, "New name", ip(), at(0));
    const list = await adminJoinRequests(db, host, id);
    expect(list).toHaveLength(2);
    expect(new Set(list.map((r) => r.icon)).size).toBe(2);
    const [right] = await myJoinRequests(db, maya);
    const [wrong] = await myJoinRequests(db, leo);
    await cancelJoinRequest(db, leo, right.id);
    await reviewJoinRequest(db, host, id, right.id, "approve", at(0));
    await expect(reviewJoinRequest(db, host, id, wrong.id, "approve", at(0))).rejects.toThrow();
    expect((await myJoinRequests(db, leo))[0].declined).toBeTruthy();
    await expect(groupForMember(db, leo, id)).rejects.toThrow();
    expect(await adminJoinRequests(db, host, id)).toEqual([]);
    await requestToJoin(db, leo, shared, "Other name", ip(), at(0));
    const [next] = await myJoinRequests(db, leo);
    expect(next.id).not.toBe(wrong.id);
    await cancelJoinRequest(db, leo, next.id);
    await expect(reviewJoinRequest(db, host, id, next.id, "approve", at(0))).rejects.toThrow();
  });

  it("rejects stale approvals, wrong groups and cancelled or declined requests", async () => {
    const { host, maya, id, shared } = await setup();
    const other = await setup();
    await requestToJoin(db, maya, shared, "Jules", ip(), at(0));
    const [request] = await adminJoinRequests(db, host, id);
    await expect(reviewJoinRequest(db, other.host, other.id, request.id, "approve", at(0))).rejects.toThrow();
    await reviewJoinRequest(db, host, id, request.id, "decline", at(0));
    await expect(reviewJoinRequest(db, host, id, request.id, "approve", at(1))).rejects.toThrow();
    expect(await myGroups(db, maya)).toEqual([]);
    await requestToJoin(db, maya, shared, "Jules", ip(), at(1));
    const [retry] = await adminJoinRequests(db, host, id);
    expect(retry.id).not.toBe(request.id);
  });

  it("rotates unused links and withdraws outstanding requests", async () => {
    const { host, maya, leo, id, shared, M } = await setup();
    await expect(addInviteName(db, leo, id, "Tom")).rejects.toThrow();
    await addInviteName(db, host, id, "Tom");
    await requestToJoin(db, maya, shared, "Jules", ip(), at(0));
    const [pending] = await adminJoinRequests(db, host, id);
    const fresh = await resetInvite(db, host, id);
    expect(await invitePreview(db, shared, ip(), maya)).toBeNull();
    expect(await invitePreview(db, M.link, ip(), maya)).toBeNull();
    await expect(reviewJoinRequest(db, host, id, pending.id, "approve")).rejects.toThrow();
    expect(await myJoinRequests(db, maya)).toEqual([]);
    await requestToJoin(db, maya, fresh, "Jules", ip(), at(1));
    const places = await adminInvites(db, host, id);
    expect(places).toHaveLength(3);
    expect(places.find((p) => p.name === "Maya")?.token).not.toBe(M.link);
  });

  it("lets only the current guest change an unanswered selection, keeping other picks and private tags with the name", async () => {
    const { host, leo, maya, id, shared, M, L, callIds } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const before = await groupForMember(db, leo, id);
    const ref = (await adminSelections(db, host, id))[leo.id].ref;
    expect(before.mySelection).toEqual({ ref, choices: [{ id: L.placeId, name: "Leo" }] });
    expect((await groupForMember(db, host, id)).mySelection).toBeNull();
    await expect(correctMyName(db, host, id, ref, { placeId: L.placeId })).rejects.toThrow();
    await expect(correctMyName(db, maya, id, ref, { placeId: L.placeId })).rejects.toThrow();
    await expect(pick(db, leo, callIds[0], "yes", at(1))).rejects.toThrow(/about you/);
    await expect(pick(db, leo, callIds[1], "bogus", at(1))).rejects.toThrow();
    const who = await createCall(db, host, id, { ...plain, text: "Who will sing?", kind: "member" }, at(0));
    await pick(db, host, who, leo.id, at(0));
    const aboutLeo = await createCall(db, host, id, { ...plain, text: "Will Leo move?", reservedName: "Leo" }, at(0));
    await expect(correctMyName(db, leo, id, ref, { placeId: L.placeId }, at(1))).resolves.toBe("changed");
    const corrected = await groupForMember(db, leo, id);
    expect(corrected.me.displayName).toBe("Leo");
    expect(corrected.members.map((m) => m.joinedAt)).toEqual(before.members.map((m) => m.joinedAt));
    expect((await callsForMember(db, leo, id, at(1))).find((c) => c.id === aboutLeo)).toMatchObject({ isAboutMe: true, text: "" });
    expect((await callsForMember(db, host, id, at(1))).find((c) => c.id === who)?.myPick).toBe(M.placeId);
    await expect(correctMyName(db, leo, id, ref, { placeId: M.placeId }, at(1))).rejects.toThrow(/changed/);
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    const real = await callsForMember(db, maya, id, at(1));
    expect(real.find(c => c.id === callIds[0])).toMatchObject({ text: "", canPick: false });
    expect((await callsForMember(db, host, id, at(1))).find((c) => c.id === who)?.myPick).toBe(maya.id);
    const current = (await adminSelections(db, host, id))[leo.id].ref;
    await expect(correctMyName(db, leo, id, current, { placeId: M.placeId }, at(1))).rejects.toThrow();
    expect((await groupForMember(db, leo, id)).me.displayName).toBe("Leo");
  });

  it("keeps a released tag private through rejoin, reassignment, settlement and review", async () => {
    const { id, host, shared, leo, maya, M, L, callIds: [secret, other] } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const held = await db.select().from(notifications).where(eq(notifications.userId, leo.id));
    const ref = (await adminSelections(db, host, id))[leo.id].ref;
    await correctMyName(db, leo, id, ref, { placeId: L.placeId }, at(1));
    const before = await callsForMember(db, leo, id, at(1));
    expect(before.map(c => c.id)).toEqual([other]);
    await expect(pick(db, leo, secret, "yes", at(1))).rejects.toMatchObject({ code: "not_found" });
    await expect(reportCall(db, leo, secret, "about_me", at(1))).rejects.toMatchObject({ code: "not_found" });
    // An invalid pick must not prevent correcting a genuine mistake.
    expect((await groupForMember(db, leo, id)).mySelection).not.toBeNull();
    await leaveGroup(db, leo, id, at(1));
    await joinGroup(db, leo, shared, "", ip(), at(1));
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    expect((await callsForMember(db, leo, id, at(1))).map(c => c.id)).toEqual([other]);
    expect((await callsForMember(db, host, id, at(1))).find(c => c.id === secret)).toMatchObject({
      text: item.text, eligibleCount: 1, canPick: true,
    });
    await pick(db, host, secret, "yes", at(1));
    await runDueCalls(db, at(2));
    const [row] = await db.select().from(calls).where(eq(calls.id, secret));
    expect(row.settlerId).toBe(host.id);
    await expect(proposeResult(db, leo, secret, "no", at(3))).rejects.toMatchObject({ code: "not_found" });
    await proposeResult(db, host, secret, "yes", at(3));
    await expect(disputeResult(db, leo, secret, "no", at(3))).rejects.toMatchObject({ code: "not_found" });
    await expect(voteOnResult(db, leo, secret, "no", at(3))).rejects.toMatchObject({ code: "not_found" });
    await runDueCalls(db, at(28));
    expect((await callsForMember(db, host, id, at(28))).find(c => c.id === secret)?.result).toBe("yes");
    await leaveGroup(db, leo, id, at(29));
    await joinGroup(db, leo, shared, "", ip(), at(29));
    expect((await callsForMember(db, leo, id, at(29))).some(c => c.id === secret)).toBe(false);
    expect((await callsForMember(db, maya, id, at(29))).find(c => c.id === secret))
      .toMatchObject({ text: "", result: null, isAboutMe: true });
    const pending = held.filter(r => r.callId === secret);
    expect(pending.length).toBeGreaterThan(0);
    expect(await renderNotifications(db, leo.id, pending.map(r => ({ ...r, type: "settled" })))).toEqual([]);
    await expect(createShareLink(db, leo, secret, at(29))).rejects.toThrow();
    await reportCall(db, maya, secret, "about_me", at(29));
    expect(await reviewQueue(db, leo)).toEqual([]);
  });

  it("keeps a previously settled question hidden across repeated corrections", async () => {
    const { host, id, shared, leo, M, L, callIds: [secret] } = await setup();
    await pick(db, host, secret, "yes", at(1));
    await runDueCalls(db, at(2));
    await proposeResult(db, host, secret, "yes", at(3));
    await runDueCalls(db, at(28));
    await claimInvite(db, leo, shared, M.placeId, ip(), at(29));
    for (const [index, place] of [L, M, L].entries()) {
      const ref = (await adminSelections(db, host, id))[leo.id].ref;
      await correctMyName(db, leo, id, ref, { placeId: place.placeId }, at(30 + index));
      const card = (await callsForMember(db, leo, id, at(34))).find(c => c.id === secret);
      if (place === M) expect(card).toMatchObject({ text: "", result: null, isAboutMe: true });
      else expect(card).toBeUndefined();
    }
    const [saved] = await db.select().from(calls).where(eq(calls.id, secret));
    expect(saved.previousSubjectIds).toEqual([leo.id]);
    expect(saved.result).toBe("yes");
  });

  it("keeps each prior account private independently and clears only a deleted account", async () => {
    const { host, maya, leo, id, shared, M, L, callIds: [secret] } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const first = (await adminSelections(db, host, id))[leo.id].ref;
    await correctMyName(db, leo, id, first, { placeId: L.placeId }, at(1));
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    const second = (await adminSelections(db, host, id))[maya.id].ref;
    await resetSelection(db, host, id, maya.id, second, at(1));
    const history = async () => (await db.select().from(calls).where(eq(calls.id, secret)))[0].previousSubjectIds;
    expect(await history()).toEqual([leo.id, maya.id]);
    await deleteAccount(db, maya, at(1));
    expect(await history()).toEqual([leo.id]);
    expect((await callsForMember(db, leo, id, at(1))).some(c => c.id === secret)).toBe(false);
  });

  it("locks at the first successful answer, even for a stale form, a withdrawn pick, or a rejoin", async () => {
    const { host, leo, id, shared, M, L, callIds } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const ref = (await adminSelections(db, host, id))[leo.id].ref;
    await pick(db, leo, callIds[1], "yes", at(1));
    expect((await groupForMember(db, leo, id)).mySelection).toBe("locked");
    await expect(correctMyName(db, leo, id, ref, { placeId: L.placeId }, at(1))).rejects.toThrow(/already answered/);
    await unpick(db, leo, callIds[1], at(1));
    await leaveGroup(db, leo, id, at(1));
    await joinGroup(db, leo, shared, "Other", ip(), at(1));
    await expect(correctMyName(db, leo, id, ref, { name: "Extra" }, at(1))).rejects.toThrow(/already answered/);
    expect(await myJoinRequests(db, leo)).toEqual([]);
    await resetSelection(db, host, id, leo.id, ref, at(1));
    await claimInvite(db, leo, shared, L.placeId, ip(), at(1));
    expect((await groupForMember(db, leo, id)).mySelection).toBe("locked");
    expect((await groupForMember(db, leo, id)).me.displayName).toBe("Leo");
    const other = await setup();
    await claimInvite(db, leo, other.shared, other.M.placeId, ip(), at(1));
    expect((await groupForMember(db, leo, other.id)).mySelection).toMatchObject({ choices: [{ name: "Leo" }] });
  });

  it("requires admin approval for an unlisted correction and rolls back invalid requests", async () => {
    const { id, host, shared, leo, M, callIds } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const ref = (await adminSelections(db, host, id))[leo.id].ref;
    await expect(correctMyName(db, leo, id, ref, { name: "Leo" }, at(1))).rejects.toThrow();
    expect((await groupForMember(db, leo, id)).me.displayName).toBe("Maya");
    expect(await correctMyName(db, leo, id, ref, { name: "Leon" }, at(1))).toBe("waiting");
    await expect(callsForMember(db, leo, id, at(1))).rejects.toThrow();
    const [request] = await myJoinRequests(db, leo);
    expect(request).toMatchObject({ name: "Leon", admin: "Ada" });
    await reviewJoinRequest(db, host, id, request.id, "approve", at(1));
    expect((await groupForMember(db, leo, id)).me.displayName).toBe("Leon");
    expect((await callsForMember(db, leo, id, at(1))).some(c => c.id === callIds[0])).toBe(false);
  });

  it("reopens just the mistaken selection, preserves other votes by name and reattaches private questions", async () => {
    const { id, shared, host, leo, maya, M, L, callIds } = await setup();
    const { user: sam } = await signUp(db, "Sam");
    await addInviteName(db, host, id, "Sam");
    const samPlace = (await invitePreview(db, shared, ip(), sam))!.choices!.names.find(p => p.name === "Sam")!;
    await claimInvite(db, sam, shared, samPlace.id, ip(), at(0));
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const [direct, who, aboutLeo] = [
      await createCall(db, host, id, { ...plain, text: "Will Maya move?", subjectId: leo.id }, at(0)),
      await createCall(db, host, id, { ...plain, text: "Who will run?", kind: "member" }, at(0)),
      await createCall(db, host, id, { ...plain, text: "Will Leo travel?", reservedName: "Leo" }, at(0)),
    ];
    await pick(db, sam, who, leo.id, at(1));
    await pick(db, sam, callIds[0], "no", at(1));
    await pick(db, leo, aboutLeo, "yes", at(1));
    await pick(db, leo, callIds[1], "yes", at(1));
    const { ref } = (await adminSelections(db, host, id))[leo.id];
    await expect(adminSelections(db, sam, id)).rejects.toThrow();
    await expect(resetSelection(db, sam, id, leo.id, ref)).rejects.toThrow();
    await expect(resetSelection(db, host, id, host.id, ref)).rejects.toThrow();
    await expect(resetSelection(db, host, id, sam.id, ref)).rejects.toThrow();
    await resetSelection(db, host, id, leo.id, ref, at(1));
    expect(await myNameResets(db, leo)).toEqual([{ groupId: id, group: "Uni", token: shared }]);
    expect(await myNameResets(db, sam)).toEqual([]);
    await expect(callsForMember(db, leo, id, at(1))).rejects.toThrow();
    await expect(pick(db, leo, who, sam.id, at(1))).rejects.toThrow();
    await expect(joinGroup(db, leo, shared, "Maya", ip(), at(1))).rejects.toThrow();
    const after = await callsForMember(db, sam, id, at(1));
    expect(after.find(c => c.id === who)).toMatchObject({ myPick: M.placeId });
    expect(after.find(c => c.id === who)!.options).toContainEqual({ key: M.placeId, label: "Maya" });
    expect(after.find(c => c.id === callIds[0])?.myPick).toBe("no");
    expect((await adminInvites(db, host, id)).find(p => p.name === "Leo")?.token).toBe(L.link);
    expect((await invitePreview(db, shared, ip(), maya))?.choices?.names.map(p => p.name)).toEqual(["Leo", "Maya"]);
    await claimInvite(db, leo, shared, L.placeId, ip(), at(1));
    await expect(resetSelection(db, host, id, leo.id, ref, at(1))).rejects.toThrow();
    expect(await myNameResets(db, leo)).toEqual([]);
    const corrected = await callsForMember(db, leo, id, at(1));
    expect(corrected.find(c => c.id === callIds[1])?.myPick).toBe("yes");
    expect(corrected.find(c => c.id === aboutLeo)).toMatchObject({ text: "", isAboutMe: true, canPick: false });
    expect(corrected.some(c => c.id === direct || c.id === callIds[0])).toBe(false);
    await claimInvite(db, maya, shared, M.placeId, ip(), at(1));
    const real = await callsForMember(db, maya, id, at(1));
    for (const callId of [callIds[0], direct]) {
      expect(real.find(c => c.id === callId)).toMatchObject({ text: "", isAboutMe: true, canPick: false });
    }
    expect(real.find(c => c.id === aboutLeo)?.pickCount).toBe(0);
    const memberVote = (await callsForMember(db, sam, id, at(1))).find(c => c.id === who)!;
    expect(memberVote.myPick).toBe(maya.id);
    expect(memberVote.options.filter(o => o.label === "Maya")).toEqual([{ key: maya.id, label: "Maya" }]);
    expect(memberVote.options.filter(o => o.label === "Leo")).toEqual([{ key: leo.id, label: "Leo" }]);
    expect((await groupForMember(db, host, id)).inviteToken).toBe(shared);
  });

  it("does not let a reset reveal a replacement link or let someone return without approval under an extra name", async () => {
    const { id, shared, host, leo, M } = await setup();
    await claimInvite(db, leo, shared, M.placeId, ip(), at(0));
    const { ref } = (await adminSelections(db, host, id))[leo.id];
    await resetSelection(db, host, id, leo.id, ref, at(1));
    const fresh = await resetInvite(db, host, id);
    expect(await myNameResets(db, leo)).toEqual([]);
    await expect(claimInvite(db, leo, shared, M.placeId, ip(), at(1))).rejects.toThrow();
    await requestToJoin(db, leo, fresh, "Luis", ip(), at(1));
    await expect(groupForMember(db, leo, id)).rejects.toThrow();
    const [request] = await adminJoinRequests(db, host, id);
    await reviewJoinRequest(db, host, id, request.id, "approve", at(1));
    expect((await groupForMember(db, leo, id)).me.displayName).toBe("Luis");
  });

  it("supports a single question and rolls back invalid or ambiguous names", async () => {
    const { user } = await signUp(db, "Host");
    const first = (names: string[]) => startWithFirstCall(db, user, { groupName: "Uni", timeZone: "UTC", call: item, names }, at(0));
    for (const names of [["Maya","maya"], ["Host"], ["Leo"]]) await expect(first(names)).rejects.toThrow();
    expect(await myGroups(db, user)).toHaveLength(0);
    const { groupId } = await first(["Maya"]);
    expect((await callsForMember(db, user, groupId, at(0)))[0].subject).toBe("Maya");
  });
});
