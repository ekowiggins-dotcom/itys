import { readFileSync } from "node:fs";
import { createPrivateKey, sign, X509Certificate } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { User } from "@/server/auth";
import { callInvitePreview, createCallInvite, joinWithCallInvite } from "@/server/call-invites";
import { createCall, pick } from "@/server/calls";
import { complimentaryPro, groups, subscriptions } from "@/server/db/schema";
import type { Db } from "@/server/db/types";
import { callsForMember } from "@/server/call-views";
import { startWithCallList } from "@/server/call-lists";
import { registerDevice } from "@/server/devices";
import { deliverOutbox } from "@/server/delivery";
import { removeMember } from "@/server/moderation";
import { inbox } from "@/server/notifications";
import { cancelJoinRequest, myJoinRequests } from "@/server/invite-places";
import { fillWaitingGroups } from "@/server/waiting";
import { adminInvites, adminJoinRequests, claimInvite, pendingApprovals, requestToJoin, resetInvite, reviewJoinRequest } from "@/server/groups";
import { createGroup, groupForMember, invitePreview, joinGroup, leaveGroup } from "@/server/groups";
import { verifyAppStoreJws, type TransactionPayload } from "@/server/storekit";
import { groupPlan, handleNotification, hasPro, proStatus, syncFromApp } from "@/server/subscriptions";
import { signUp, testDb } from "./helpers";

// A test certificate chain shaped like Apple's: root → intermediate (WWDR marker) → leaf (receipt-signing marker).
const fx = (f: string) => readFileSync(`tests/fixtures/storekit/${f}`, "utf8");
const root = new X509Certificate(fx("root.pem"));
const der = (pem: string) => new X509Certificate(pem).raw.toString("base64");
const CHAIN = [der(fx("leaf.pem")), der(fx("inter.pem")), der(fx("root.pem"))];
const LEAF_KEY = createPrivateKey(fx("leaf.key"));
const opts = { roots: [root] };

function jws(payload: object, { chain = CHAIN, key = LEAF_KEY } = {}) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = `${b64({ alg: "ES256", x5c: chain })}.${b64(payload)}`;
  return `${head}.${sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}

const T0 = new Date("2026-12-01T09:00:00Z");
const DAY = 86400_000;
const at = (d: number) => new Date(T0.getTime() + d * DAY);
let n = 0;
const ip = () => `10.7.${Math.floor(++n / 250)}.${n % 250}`;

let txN = 0;
function transaction(user: User | null, o: Partial<TransactionPayload> & { original?: string } = {}): TransactionPayload {
  const id = `${2000000000 + ++txN}`;
  return {
    transactionId: id,
    originalTransactionId: o.original ?? id,
    bundleId: "app.wholl.ios",
    productId: "app.wholl.ios.pro.monthly",
    type: "Auto-Renewable Subscription",
    purchaseDate: T0.getTime(),
    expiresDate: at(30).getTime(),
    environment: "Sandbox",
    signedDate: T0.getTime(),
    ...(user ? { appAccountToken: user.id } : {}),
    ...o,
  };
}
const notification = (type: string, t: TransactionPayload, renewal?: object, subtype?: string) =>
  jws({
    notificationType: type,
    subtype,
    notificationUUID: crypto.randomUUID(),
    signedDate: t.signedDate,
    data: {
      bundleId: "app.wholl.ios",
      environment: "Sandbox",
      signedTransactionInfo: jws(t),
      ...(renewal ? { signedRenewalInfo: jws({ originalTransactionId: t.originalTransactionId, signedDate: t.signedDate, ...renewal }) } : {}),
    },
  });

let db: Db;
beforeAll(async () => {
  db = await testDb();
});

describe("App Store signatures", () => {
  it("accepts data signed by a chain that ends in a trusted root", () => {
    const t = transaction(null);
    expect(verifyAppStoreJws<TransactionPayload>(jws(t), opts).transactionId).toBe(t.transactionId);
  });

  it("rejects anything not from Apple: other roots, tampering, missing markers, short chains", () => {
    const t = transaction(null);
    // Apple's real root is the default: the test chain isn't trusted.
    expect(() => verifyAppStoreJws(jws(t))).toThrow(/couldn.t be verified/);
    // Payload changed after signing.
    const [h, , s] = jws(t).split(".");
    const forged = `${h}.${Buffer.from(JSON.stringify({ ...t, expiresDate: at(999).getTime() })).toString("base64url")}.${s}`;
    expect(() => verifyAppStoreJws(forged, opts)).toThrow();
    // A leaf without the App Store receipt-signing marker (same intermediate).
    const plain = jws(t, { chain: [der(fx("plain.pem")), CHAIN[1], CHAIN[2]], key: createPrivateKey(fx("plain.key")) });
    expect(() => verifyAppStoreJws(plain, opts)).toThrow();
    // Signed by a key that isn't the leaf's.
    expect(() => verifyAppStoreJws(jws(t, { key: createPrivateKey(fx("plain.key")) }), opts)).toThrow();
    // The leaf presented as its own issuer.
    expect(() => verifyAppStoreJws(jws(t, { chain: [CHAIN[0], CHAIN[0], CHAIN[2]] }), opts)).toThrow();
    expect(() => verifyAppStoreJws(jws(t, { chain: [CHAIN[0], CHAIN[2]] }), opts)).toThrow();
    expect(() => verifyAppStoreJws("not.a.jws", opts)).toThrow();
  });
});

describe("buying and restoring in the app", () => {
  it("links a purchase to the buyer and turns Pro on until the period ends", async () => {
    const { user } = await signUp(db, "Buyer");
    expect(await hasPro(db, user.id, T0)).toBe(false);
    const status = await syncFromApp(db, user, { transactions: [jws(transaction(user, { offerType: 1 }))] }, T0, opts);
    expect(status).toMatchObject({ active: true, productId: "app.wholl.ios.pro.monthly", inTrial: true, autoRenew: true });
    expect(await hasPro(db, user.id, at(29))).toBe(true);
    expect(await hasPro(db, user.id, at(31))).toBe(false);
  });

  it("refuses other apps' purchases and other products", async () => {
    const { user } = await signUp(db, "Other");
    await expect(syncFromApp(db, user, { transactions: [jws(transaction(user, { bundleId: "com.example" }))] }, T0, opts)).rejects.toThrow(
      /different app/,
    );
    await expect(syncFromApp(db, user, { transactions: [jws(transaction(user, { productId: "coins" }))] }, T0, opts)).rejects.toThrow(
      /isn.t a Who.ll Pro/,
    );
  });

  it("keeps another account's purchase theirs, unless this account restores it", async () => {
    const a = (await signUp(db, "PhoneA")).user;
    const b = (await signUp(db, "PhoneB")).user;
    const signed = jws(transaction(a));
    await syncFromApp(db, a, { transactions: [signed] }, T0, opts);
    // B signs in on the same phone: the app's start-up sync doesn't move A's subscription.
    expect((await syncFromApp(db, b, { transactions: [signed] }, at(1), opts)).active).toBe(false);
    expect(await hasPro(db, a.id, at(1))).toBe(true);
    // "Restore purchases" does.
    expect((await syncFromApp(db, b, { transactions: [signed], restore: true }, at(1), opts)).active).toBe(true);
    expect(await hasPro(db, a.id, at(1))).toBe(false);
  });

  it("records a cancelled auto-renew from the renewal info", async () => {
    const { user } = await signUp(db, "Canceller");
    const t = transaction(user);
    const renewal = jws({ originalTransactionId: t.originalTransactionId, autoRenewStatus: 0, signedDate: T0.getTime() });
    const s = await syncFromApp(db, user, { transactions: [jws(t)], renewals: [renewal] }, T0, opts);
    expect(s).toMatchObject({ active: true, autoRenew: false });
  });
});

describe("App Store Server Notifications", () => {
  it("renews, keeps Pro through a billing grace period, and expires", async () => {
    const { user } = await signUp(db, "Renewer");
    const first = transaction(user);
    await handleNotification(db, notification("SUBSCRIBED", first, { autoRenewStatus: 1 }, "INITIAL_BUY"), T0, opts);
    expect(await hasPro(db, user.id, T0)).toBe(true); // linked by appAccountToken before the app synced

    const renewed = transaction(user, { original: first.originalTransactionId, purchaseDate: at(30).getTime(), expiresDate: at(60).getTime(), signedDate: at(30).getTime() });
    await handleNotification(db, notification("DID_RENEW", renewed, { autoRenewStatus: 1 }), at(30), opts);
    expect(await hasPro(db, user.id, at(45))).toBe(true);

    // The older renewal arriving late changes nothing.
    await handleNotification(db, notification("DID_RENEW", first), at(45), opts);
    expect((await proStatus(db, user.id, at(45))).expiresAt).toEqual(at(60));

    // Payment fails at the end of the period: Apple retries, Pro stays on for the grace period.
    await handleNotification(
      db,
      notification("DID_FAIL_TO_RENEW", renewed, { autoRenewStatus: 1, gracePeriodExpiresDate: at(66).getTime() }, "GRACE_PERIOD"),
      at(60),
      opts,
    );
    expect(await proStatus(db, user.id, at(62))).toMatchObject({ active: true, graceUntil: at(66) });
    expect(await hasPro(db, user.id, at(67))).toBe(false);
  });

  it("turns Pro off at once on a refund, and back on if the refund is reversed", async () => {
    const { user } = await signUp(db, "Refunded");
    const t = transaction(user);
    await syncFromApp(db, user, { transactions: [jws(t)] }, T0, opts);
    await handleNotification(db, notification("REFUND", { ...t, revocationDate: at(3).getTime(), signedDate: at(3).getTime() }), at(3), opts);
    expect(await proStatus(db, user.id, at(3))).toMatchObject({ active: false, revoked: true });
    await handleNotification(db, notification("REFUND_REVERSED", { ...t, signedDate: at(4).getTime() }), at(4), opts);
    expect(await hasPro(db, user.id, at(4))).toBe(true);
  });

  it("keeps a subscription nobody is linked to yet until the app syncs, and ignores test pings", async () => {
    const t = transaction(null);
    await handleNotification(db, notification("SUBSCRIBED", t), T0, opts);
    const [row] = await db.select().from(subscriptions).where(eq(subscriptions.originalTransactionId, t.originalTransactionId));
    expect(row.userId).toBeNull();
    const { user } = await signUp(db, "Later");
    expect((await syncFromApp(db, user, { transactions: [jws(t)] }, T0, opts)).active).toBe(true);
    const test = jws({ notificationType: "TEST", notificationUUID: crypto.randomUUID(), data: { bundleId: "app.wholl.ios" } });
    expect(await handleNotification(db, test, T0, opts)).toEqual({ type: "TEST", applied: false });
    await expect(handleNotification(db, "junk", T0, opts)).rejects.toThrow();
  });
});

describe("group size and paused groups", () => {
  /** Ada makes a group with Bo, Cem and Dee (4 people: the free size). Eve and Fay aren't in it. */
  async function four() {
    const u: Record<string, User> = {};
    for (const name of ["Ada", "Bo", "Cem", "Dee", "Eve", "Fay"]) u[name] = (await signUp(db, name)).user;
    const groupId = await createGroup(db, u.Ada, { name: "Four", timeZone: "UTC", displayName: "Ada" }, T0);
    const invite = (await groupForMember(db, u.Ada, groupId, T0)).inviteToken!;
    for (const name of ["Bo", "Cem", "Dee"]) await joinGroup(db, u[name], invite, name, ip(), T0);
    return { u, groupId, invite };
  }
  const buy = (user: User, now: Date, expires: Date) =>
    syncFromApp(db, user, { transactions: [jws(transaction(user, { purchaseDate: now.getTime(), expiresDate: expires.getTime(), signedDate: now.getTime() }))] }, now, opts);
  const newCall = (user: User, groupId: string, now: Date) =>
    createCall(db, user, groupId, { text: "Will it snow this week?", kind: "yes_no", lockAt: new Date(now.getTime() + 2 * DAY), eventAt: new Date(now.getTime() + 3 * DAY) }, now);

  it("accepts seven named friends with complimentary Pro and keeps other accounts free", async () => {
    const { user: host } = await signUp(db, "Host");
    const { user: other } = await signUp(db, "Host");
    const names = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
    const profile = { name: "Night", displayName: "Host", timeZone: "UTC" };
    const id = await createGroup(db, host, { ...profile, names }, T0);
    const otherId = await createGroup(db, other, profile, T0);
    const invite = (await groupForMember(db, host, id, T0)).inviteToken!;
    await db.insert(complimentaryPro).values({ userId: host.id, grantedAt: at(1) });
    expect(await hasPro(db, host.id, T0)).toBe(false);
    expect((await groupPlan(db, id, T0)).limit).toBe(4);
    expect(await syncFromApp(db, host, { transactions: [] }, at(2))).toMatchObject({
      active: true, complimentary: true, subscriptionActive: false, productId: null, expiresAt: null, autoRenew: false, inTrial: false,
    });
    expect(await db.select().from(subscriptions).where(eq(subscriptions.userId, host.id))).toHaveLength(0);
    expect(await hasPro(db, other.id, at(2))).toBe(false);
    expect((await groupPlan(db, otherId, at(2))).limit).toBe(4);
    for (const name of names) {
      const { user } = await signUp(db, name);
      const preview = await invitePreview(db, invite, ip(), user, at(2));
      const place = preview!.choices!.names.find(p => p.name === name)!;
      expect(await claimInvite(db, user, invite, place.id, ip(), at(2))).toBe(id);
      expect(await hasPro(db, user.id, at(2))).toBe(false);
    }
    const view = await groupForMember(db, host, id, at(400));
    expect(view.plan).toMatchObject({ hasPro: true, limit: 20, memberCount: 8, frozen: false });
    expect(view.me.role).toBe("admin");
    await newCall(host, id, at(400));
    await db.delete(complimentaryPro).where(eq(complimentaryPro.userId, host.id));
    expect(await hasPro(db, host.id, at(401))).toBe(false);
    expect(await groupPlan(db, id, at(401))).toMatchObject({ hasPro: false, memberCount: 8, limit: 4, frozen: true });
  });

  it("preserves Apple billing and covers only active memberships independently of Apple expiry", async () => {
    const { u, groupId } = await four();
    await db.insert(complimentaryPro).values({ userId: u.Bo.id, grantedAt: T0 });
    const paid = await buy(u.Bo, at(1), at(31));
    expect(paid).toMatchObject({ active: true, complimentary: true, subscriptionActive: true, expiresAt: at(31) });
    expect(await groupPlan(db, groupId, at(2))).toMatchObject({ hasPro: true, memberCount: 4 });
    expect(await proStatus(db, u.Bo.id, at(32))).toMatchObject({ active: true, complimentary: true, subscriptionActive: false });
    expect((await groupPlan(db, groupId, at(32))).hasPro).toBe(true);
    await leaveGroup(db, u.Bo, groupId, at(33));
    expect((await groupPlan(db, groupId, at(33))).hasPro).toBe(false);
    expect(await hasPro(db, u.Bo.id, at(33))).toBe(true);
  });

  async function listedFour() {
    const { user: host, sessionToken } = await signUp(db, "Ada");
    const { user: guest } = await signUp(db, "AnotherName");
    const { user: other } = await signUp(db, "Other");
    const { groupId, callIds } = await startWithCallList(db, host, {
      groupName: "Weekend crew", timeZone: "UTC", names: ["Bo", "Cem", "Dee", "Maya"], list: "2027",
      items: [
        { text: "Will Maya run a marathon?", kind: "yes_no", reservedName: "Maya", lockAt: at(2), eventAt: at(3) },
        { text: "Will it snow before Sunday?", kind: "yes_no", lockAt: at(2), eventAt: at(3) },
      ],
    }, T0);
    const shared = (await groupForMember(db, host, groupId, T0)).inviteToken!;
    const names = (await invitePreview(db, shared, ip(), guest, T0))!.choices!.names;
    const place = names.find(p => p.name === "Maya")!.id;
    const personal = (await adminInvites(db, host, groupId)).find(p => p.name === "Maya")!.token!;
    for (const n of names.filter(p => p.id !== place)) {
      const { user } = await signUp(db, n.name);
      expect(await claimInvite(db, user, shared, n.id, ip(), T0)).toBe(groupId);
    }
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(4);
    return { host, sessionToken, guest, other, shared, personal, groupId, place, callId: callIds[0] };
  }

  it("holds the fifth name, notifies the host once and binds private calls before trial admission", async () => {
    const { host, sessionToken, guest, other, shared, personal, groupId, place, callId } = await listedFour();
    await registerDevice(db, host, sessionToken, "b".repeat(64));
    expect((await invitePreview(db, shared, ip(), null, T0))?.needsPro).toBe(true);
    expect(await adminJoinRequests(db, host, groupId)).toHaveLength(0);
    for (const token of [shared, personal]) {
      expect(await claimInvite(db, guest, token, place, ip(), T0)).toEqual({ waiting: groupId });
    }
    expect((await invitePreview(db, shared, ip(), guest, T0))?.waiting).toBe(true);
    expect((await invitePreview(db, shared, ip(), other, T0))?.choices?.names).toHaveLength(0);
    await expect(claimInvite(db, other, shared, place, ip(), T0)).rejects.toThrow(/taken/);
    await expect(callsForMember(db, guest, groupId, T0)).rejects.toThrow();
    await expect(adminJoinRequests(db, other, groupId)).rejects.toThrow();
    expect(await adminJoinRequests(db, host, groupId)).toMatchObject([{ name: "Maya", readyAt: T0 }]);
    expect(await pendingApprovals(db, host)).toEqual([]);
    const alerts = async () => (await inbox(db, host)).filter(n => n.type === "friend_waiting");
    const href = `/groups/${groupId}/group`;
    expect(await alerts()).toMatchObject([{ text: "Maya is waiting to join Weekend crew. Any member can unlock the group with Who’ll Pro.", href }]);
    const pushes: { body: string; href: string }[] = [];
    await deliverOutbox(db, { email: async () => {}, push: async (devices, push) => {
      pushes.push(push);
      return devices.map(d => ({ token: d.token, ok: true, environment: "sandbox" as const }));
    } }, at(0.01));
    expect(pushes).toMatchObject([{ body: "Maya is waiting to join Weekend crew.", href }]);
    await buy(guest, T0, at(7));
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(4);
    const trial = jws(transaction(host, { offerType: 1, expiresDate: at(7).getTime() }));
    await syncFromApp(db, host, { transactions: [trial] }, T0, opts);
    await syncFromApp(db, host, { transactions: [trial] }, T0, opts);
    expect(await alerts()).toEqual([]);
    expect(await myJoinRequests(db, guest)).toEqual([]);
    expect((await groupForMember(db, guest, groupId, T0)).me.displayName).toBe("Maya");
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(5);
    expect((await callsForMember(db, guest, groupId, T0)).find(c => c.id === callId))
      .toMatchObject({ isAboutMe: true, text: "", canPick: false });
  });

  it("keeps unlisted names pending until approved, even if Apple activates Pro", async () => {
    const { host, guest, other, shared, groupId } = await listedFour();
    await requestToJoin(db, guest, shared, "Alex", ip(), T0);
    await requestToJoin(db, other, shared, "Robin", ip(), T0);
    const [alex, robin] = await adminJoinRequests(db, host, groupId);
    await reviewJoinRequest(db, host, groupId, alex.id, "approve", T0);
    expect((await myJoinRequests(db, guest))[0].readyAt).toEqual(T0);
    expect(await pendingApprovals(db, host)).toMatchObject([{ groupId, total: 1 }]);
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(4);
    await handleNotification(db, notification("SUBSCRIBED", transaction(host)), T0, opts);
    expect((await groupForMember(db, guest, groupId, T0)).me.displayName).toBe("Alex");
    await expect(groupForMember(db, other, groupId, T0)).rejects.toThrow();
    expect(await adminJoinRequests(db, host, groupId)).toMatchObject([{ id: robin.id, readyAt: null }]);
    await reviewJoinRequest(db, host, groupId, robin.id, "approve", T0);
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(6);
  });

  it("releases the reservation and alert on cancellation, host removal or invite replacement", async () => {
    const { host, guest, other, shared, personal, groupId, place } = await listedFour();
    await claimInvite(db, guest, personal, place, ip(), T0);
    await cancelJoinRequest(db, guest, (await myJoinRequests(db, guest))[0].id);
    await claimInvite(db, other, shared, place, ip(), T0);
    await reviewJoinRequest(db, host, groupId, (await myJoinRequests(db, other))[0].id, "decline", T0);
    await claimInvite(db, guest, shared, place, ip(), T0);
    await resetInvite(db, host, groupId);
    await buy(host, T0, at(7));
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(4);
    expect((await inbox(db, host)).filter(n => n.type === "friend_waiting")).toEqual([]);
  });

  it("fills a free vacancy in order and never admits more than four without Pro", async () => {
    const { u, groupId, invite } = await four();
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await joinGroup(db, u.Fay, invite, "Fay", ip(), at(0.001));
    await leaveGroup(db, u.Bo, groupId, at(0.1));
    await fillWaitingGroups(db, at(0.1));
    expect((await groupForMember(db, u.Eve, groupId, at(0.1))).members).toHaveLength(4);
    await expect(groupForMember(db, u.Fay, groupId, at(0.1))).rejects.toThrow();
  });

  it("keeps a 5th person out of a free group, by group link and by call invite", async () => {
    const { u, groupId, invite } = await four();
    expect((await invitePreview(db, invite, ip(), null, T0))?.needsPro).toBe(true);
    await expect(joinGroup(db, u.Eve, invite, "Eve", ip(), T0)).resolves.toEqual({ waiting: groupId });

    const callId = await newCall(u.Bo, groupId, T0);
    const token = await createCallInvite(db, u.Bo, callId, T0);
    expect((await callInvitePreview(db, token, null, null, T0))?.needsPro).toBe(true);
    await expect(joinWithCallInvite(db, u.Eve, token, "Eve", "yes", ip(), T0)).resolves.toEqual({ waiting: groupId });

    const view = await groupForMember(db, u.Bo, groupId, T0);
    expect(view.plan).toMatchObject({ memberCount: 4, limit: 4, hasPro: false, frozen: false, canAddMember: false });
  });

  it("automatically covers current and future groups for a non-admin, without sharing roles or billing", async () => {
    const { u, groupId, invite } = await four();
    const second = await createGroup(db, u.Dee, { name: "Another group", displayName: "Dee", timeZone: "UTC" }, T0);
    const otherLink = (await groupForMember(db, u.Dee, second, T0)).inviteToken!;
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await buy(u.Bo, T0, at(30));
    const host = await groupForMember(db, u.Ada, groupId, T0);
    const friend = await groupForMember(db, u.Bo, groupId, T0);
    expect(host.plan).toMatchObject({ memberCount: 5, hasPro: true, limit: 20, frozen: false });
    expect(friend.plan).toEqual(host.plan);
    expect(host.me.role).toBe("admin");
    expect(host.inviteToken).toBe(invite);
    expect(friend.me.role).toBe("member");
    expect(friend.inviteToken).toBeNull();
    await expect(resetInvite(db, u.Bo, groupId)).rejects.toThrow(/admin/);
    await expect(removeMember(db, u.Bo, groupId, u.Dee.id, T0)).rejects.toThrow(/admin/);
    expect(await hasPro(db, u.Ada.id, T0)).toBe(false);
    expect(await myJoinRequests(db, u.Eve)).toHaveLength(0);
    expect((await groupPlan(db, second, T0)).hasPro).toBe(false);
    await joinGroup(db, u.Bo, otherLink, "Bo", ip(), T0);
    expect((await groupPlan(db, second, T0)).hasPro).toBe(true);
    await leaveGroup(db, u.Bo, second, at(1));
    expect((await groupPlan(db, second, at(1))).hasPro).toBe(false);
    expect((await groupPlan(db, groupId, at(1))).hasPro).toBe(true);
  });

  it("counts multiple plans once and retains coverage until the last Pro member leaves", async () => {
    const { u, groupId, invite } = await four();
    await buy(u.Bo, T0, at(7));
    await buy(u.Bo, T0, at(10));
    await buy(u.Dee, T0, at(30));
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(4);
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await joinGroup(db, u.Fay, invite, "Fay", ip(), T0);
    expect(await groupPlan(db, groupId, at(10))).toMatchObject({ memberCount: 6, hasPro: true, frozen: false });
    await newCall(u.Eve, groupId, at(10));
    await leaveGroup(db, u.Dee, groupId, at(11));
    expect(await groupPlan(db, groupId, at(11))).toMatchObject({ memberCount: 5, hasPro: false, frozen: true });
    expect(await hasPro(db, u.Dee.id, at(11))).toBe(true);
    await expect(newCall(u.Eve, groupId, at(11))).rejects.toThrow(/predictions are safe/);
    await leaveGroup(db, u.Fay, groupId, at(12));
    await newCall(u.Ada, groupId, at(12));
  });

  it("honors a friend's trial, cancellation, grace, refund and removal without relying on the admin", async () => {
    const { u, groupId, invite } = await four();
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    const t = transaction(u.Cem, { offerType: 1, expiresDate: at(7).getTime() });
    await handleNotification(db, notification("SUBSCRIBED", t, { autoRenewStatus: 0 }), T0, opts);
    expect(await groupPlan(db, groupId, at(6))).toMatchObject({ memberCount: 5, hasPro: true });
    expect((await groupPlan(db, groupId, at(7))).frozen).toBe(true);
    await handleNotification(db, notification("DID_FAIL_TO_RENEW", t, { gracePeriodExpiresDate: at(9).getTime() }), at(7), opts);
    expect((await groupPlan(db, groupId, at(8))).hasPro).toBe(true);
    expect((await groupPlan(db, groupId, at(9))).hasPro).toBe(false);
    await handleNotification(db, notification("REFUND", { ...t, revocationDate: at(8).getTime() }), at(8), opts);
    expect((await groupPlan(db, groupId, at(8))).hasPro).toBe(false);
    await buy(u.Cem, at(9), at(39));
    await joinGroup(db, u.Fay, invite, "Fay", ip(), at(9));
    await removeMember(db, u.Ada, groupId, u.Cem.id, at(10));
    expect(await groupPlan(db, groupId, at(10))).toMatchObject({ hasPro: false, memberCount: 5, frozen: true });
    await expect(joinGroup(db, u.Cem, invite, "Cem", ip(), at(10))).rejects.toThrow(/removed/);
  });

  it("activates coverage on a member's restore and moves it away with the subscription", async () => {
    const { u, groupId, invite } = await four();
    const transactions = [jws(transaction(u.Fay))];
    await syncFromApp(db, u.Fay, { transactions }, T0, opts);
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    expect((await groupPlan(db, groupId, T0)).hasPro).toBe(false);
    await syncFromApp(db, u.Bo, { transactions, restore: true }, T0, opts);
    expect(await groupPlan(db, groupId, T0)).toMatchObject({ memberCount: 5, hasPro: true });
    await syncFromApp(db, u.Fay, { transactions, restore: true }, at(1), opts);
    expect((await groupPlan(db, groupId, at(1))).frozen).toBe(true);
  });

  it("lets the group grow once its creator has Pro, whoever sends the invite", async () => {
    const { u, groupId, invite } = await four();
    await buy(u.Ada, T0, at(30));
    expect((await invitePreview(db, invite, ip(), null, T0))?.needsPro).toBe(false);
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    const callId = await newCall(u.Cem, groupId, T0);
    await joinWithCallInvite(db, u.Fay, await createCallInvite(db, u.Cem, callId, T0), "Fay", "no", ip(), T0);
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(6);
  });

  it("pauses a 5+ group when the creator's Pro ends: open calls carry on, nothing new until they renew", async () => {
    const { u, groupId, invite } = await four();
    await buy(u.Ada, T0, at(30));
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    const open = await newCall(u.Bo, groupId, at(29));

    const later = at(30.5);
    expect((await groupPlan(db, groupId, later)).frozen).toBe(true);
    const message = "Your predictions are safe. Keep playing and discover your 2027 results together. Anyone in this group can unlock new questions and invites with Who’ll Pro.";
    for (const member of [u.Bo, u.Ada]) await expect(newCall(member, groupId, later)).rejects.toThrow(message);
    await expect(joinGroup(db, u.Fay, invite, "Fay", ip(), later)).resolves.toEqual({ waiting: groupId });
    await pick(db, u.Cem, open, "yes", later); // open calls still take picks
    expect((await groupForMember(db, u.Eve, groupId, later)).members).toHaveLength(5); // nobody removed

    // A friend can restart the group without becoming admin or renewing the creator's subscription.
    await buy(u.Cem, at(32), at(62));
    expect(await groupPlan(db, groupId, at(32))).toMatchObject({ frozen: false, memberCount: 6 });
    expect((await groupForMember(db, u.Cem, groupId, at(32))).me.role).toBe("member");
    expect((await groupForMember(db, u.Ada, groupId, at(32))).me.role).toBe("admin");
    expect(await hasPro(db, u.Ada.id, at(32))).toBe(false);
    await newCall(u.Bo, groupId, at(32));
  });

  it("isn't paused once it's back to the free size", async () => {
    const { u, groupId, invite } = await four();
    await buy(u.Ada, T0, at(30));
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await leaveGroup(db, u.Eve, groupId, at(31));
    expect((await groupPlan(db, groupId, at(31))).frozen).toBe(false);
    await newCall(u.Bo, groupId, at(31));
  });

  it("lets groups made before Pro keep their size for free", async () => {
    const { u, groupId, invite } = await four();
    await db.update(groups).set({ freeMembers: 5 }).where(eq(groups.id, groupId));
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await expect(joinGroup(db, u.Fay, invite, "Fay", ip(), T0)).resolves.toEqual({ waiting: groupId });
    await newCall(u.Eve, groupId, T0);
  });

  it("changes nothing while the switch is off, and lets groups that grew keep their size", async () => {
    const { u, groupId, invite } = await four();
    process.env.PRO_LIMITS = "off";
    try {
      expect((await invitePreview(db, invite, ip(), null, T0))?.needsPro).toBe(false);
      await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
      expect(await groupPlan(db, groupId, T0)).toMatchObject({ memberCount: 5, frozen: false, canAddMember: true, enforced: false });
    } finally {
      process.env.PRO_LIMITS = "on";
    }
    // Switched on later: not paused (it grew while free), but nobody else joins without Pro.
    expect(await groupPlan(db, groupId, T0)).toMatchObject({ freeMembers: 5, frozen: false, canAddMember: false });
    await newCall(u.Eve, groupId, T0);
    await expect(joinGroup(db, u.Fay, invite, "Fay", ip(), T0)).resolves.toEqual({ waiting: groupId });
  });

  it("looks to the admin's Pro once the creator has left", async () => {
    const { u, groupId, invite } = await four();
    await leaveGroup(db, u.Ada, groupId, T0);
    expect((await groupPlan(db, groupId, T0)).hasPro).toBe(false);
    await buy(u.Bo, T0, at(30));
    await joinGroup(db, u.Eve, invite, "Eve", ip(), T0);
    await joinGroup(db, u.Fay, invite, "Fay", ip(), T0);
    expect((await groupPlan(db, groupId, T0)).memberCount).toBe(5);
  });
});
