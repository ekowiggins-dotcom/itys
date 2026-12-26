/**
 * Who'll Pro: bigger groups.
 *
 * - Groups of up to 4 active members are free (`groups.free_members`; groups made before Pro keep the size they
 *   had then). One active member with Pro covers the whole group, regardless of role.
 * - Subscriptions and complimentary access each cover every group their owner belongs to.
 *   Billing and admin rights stay separate.
 * - If no active member has Pro and the group exceeds its free size, the group is paused ("frozen"):
 *   no new calls or members. Open calls carry on (picks, settling, disputes) and everyone stays.
 * - Points stay free: Pro only changes how many people a group can have.
 *
 * Subscriptions come from the App Store as signed data (see storekit.ts): the app sends StoreKit 2 transactions
 * after a purchase or restore, and Apple sends App Store Server Notifications v2 for renewals, expiry, billing
 * problems, refunds and revocation. The app sets `appAccountToken` to the buyer's user id, which links them.
 */
import { and, countDistinct, desc, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { renewalMessage, renewalTitle } from "@/lib/pro-renewal";
import type { User } from "./auth";
import { complimentaryPro, groups, members, subscriptions, users } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError } from "./errors";
import {
  verifyAppStoreJws,
  type JwsOptions,
  type NotificationPayload,
  type RenewalPayload,
  type TransactionPayload,
} from "./storekit";

/** The most members a group can have, even with Pro (groups.MAX_MEMBERS). */
export const MAX_WITH_PRO = 20;
export const FREE_MEMBERS = 4;

/**
 * The switch: limits apply only with PRO_LIMITS=on. Until then groups have no free-size limit (up to 20, like Pro) and Pro shows only
 * in app builds that can buy it, so the 1.0 app (which can't) never meets a paywall. Turn it on once 1.1 is out.
 */
export const proLimitsOn = () => process.env.PRO_LIMITS === "on";

/** The Pro products, set in App Store Connect. */
export function proProductIds() {
  return (process.env.IAP_PRODUCT_IDS ?? "app.wholl.ios.pro.monthly,app.wholl.ios.pro.yearly")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
const bundleId = () => process.env.IOS_BUNDLE_ID ?? "app.wholl.ios";

export type ProStatus = {
  active: boolean;
  complimentary: boolean;
  subscriptionActive: boolean;
  productId: string | null;
  /** End of the current period (or of the last one, if it has ended). */
  expiresAt: Date | null;
  autoRenew: boolean;
  inTrial: boolean;
  /** Apple is retrying a failed payment; Pro stays on until then. */
  graceUntil: Date | null;
  revoked: boolean;
};

// The account screen and group limits use the same entitlement, including trials and billing grace.
// Cancelling auto-renew does not shorten a paid period. A revocation ends access immediately.
const activeAt = (now: Date) => sql<boolean>`${and(
  isNull(subscriptions.revokedAt),
  or(gt(subscriptions.expiresAt, now), and(isNotNull(subscriptions.graceUntil), gt(subscriptions.graceUntil, now))),
)}`;

const grantFor = (userId: typeof users.id | typeof members.userId, now: Date) =>
  and(eq(complimentaryPro.userId, userId), lte(complimentaryPro.grantedAt, now));

/** Keep any Apple billing details visible to the owner alongside complimentary access. */
export async function proStatus(db: Db | Tx, userId: string, now = new Date()): Promise<ProStatus> {
  const active = activeAt(now);
  const [row] = await db.select({ subscription: subscriptions, active, grant: complimentaryPro.userId })
    .from(users)
    .leftJoin(complimentaryPro, grantFor(users.id, now))
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .where(eq(users.id, userId)).orderBy(desc(active), desc(subscriptions.expiresAt)).limit(1);
  const complimentary = !!row?.grant;
  if (!row?.subscription) {
    return { active: complimentary, complimentary, subscriptionActive: false, productId: null, expiresAt: null,
      autoRenew: false, inTrial: false, graceUntil: null, revoked: false };
  }
  const s = row.subscription;
  const inGrace = !!s.graceUntil && s.graceUntil > now && s.expiresAt <= now;
  return {
    active: complimentary || row.active,
    complimentary,
    subscriptionActive: row.active,
    productId: s.productId,
    expiresAt: s.expiresAt,
    autoRenew: s.autoRenew,
    inTrial: s.inTrial && s.expiresAt > now,
    graceUntil: inGrace ? s.graceUntil : null,
    revoked: !!s.revokedAt,
  };
}

export async function hasPro(db: Db | Tx, userId: string, now = new Date()) {
  return (await proStatus(db, userId, now)).active;
}

/** Only group-level coverage is shared. The subscriber and their billing details stay private. */
export type GroupPlan = {
  memberCount: number;
  freeMembers: number;
  hasAdmin: boolean;
  hasPro: boolean;
  limit: number;
  frozen: boolean;
  canAddMember: boolean;
  enforced: boolean;
};

/** Count people once even if a member has more than one active transaction. Only current members count.
 * The caller supplies groups from the user's memberships or a validated invitation. */
export async function groupPlans(db: Db | Tx, ids: string[], now: Date) {
  const plans = new Map<string, GroupPlan>();
  if (!ids.length) return plans;
  const rows = await db.select({
    id: groups.id,
    freeMembers: groups.freeMembers,
    memberCount: countDistinct(members.userId),
    hasAdmin: sql<boolean>`count(*) filter (where ${members.role} = 'admin') > 0`,
    hasPro: sql<boolean>`count(${subscriptions.userId}) > 0 or count(${complimentaryPro.userId}) > 0`,
  }).from(groups)
    .leftJoin(members, and(eq(members.groupId, groups.id), isNull(members.leftAt), isNull(members.bannedAt)))
    .leftJoin(complimentaryPro, grantFor(members.userId, now))
    .leftJoin(subscriptions, and(eq(subscriptions.userId, members.userId), activeAt(now)))
    .where(inArray(groups.id, ids)).groupBy(groups.id, groups.freeMembers);

  const enforced = proLimitsOn();
  for (const { id, memberCount, hasAdmin, hasPro, freeMembers: savedSize } of rows) {
    const freeMembers = Math.min(savedSize, MAX_WITH_PRO);
    const limit = hasPro || !enforced ? MAX_WITH_PRO : freeMembers;
    const frozen = enforced && memberCount > freeMembers && !hasPro;
    plans.set(id, {
      memberCount, freeMembers, hasAdmin, hasPro, limit, frozen, enforced,
      canAddMember: !frozen && memberCount < limit,
    });
  }
  return plans;
}

export async function groupPlan(db: Db | Tx, groupId: string, now = new Date()): Promise<GroupPlan> {
  const plan = (await groupPlans(db, [groupId], now)).get(groupId);
  if (!plan) throw new AppError("not_found", "Group doesn't exist or you don't have access.");
  return plan;
}

/** Throws unless someone new may join. Used by groups.addMember (group invite links and call invites). */
export async function assertCanAddMember(tx: Tx, groupId: string, now: Date) {
  const plan = await groupPlan(tx, groupId, now);
  if (plan.canAddMember) {
    // While the switch is off, a group that grows past its free size keeps that size for free.
    if (!plan.enforced && !plan.hasPro && plan.memberCount + 1 > plan.freeMembers) {
      await tx.update(groups).set({ freeMembers: sql`GREATEST(${groups.freeMembers}, ${plan.memberCount + 1})` }).where(eq(groups.id, groupId));
    }
    return plan;
  }
  if (plan.hasPro) throw new AppError("conflict", `This group is full (${plan.limit} people).`);
  if (plan.frozen) {
    throw new AppError("conflict", "Any current member can unlock this group with Who’ll Pro.");
  }
  throw new AppError(
    "conflict",
    `Free groups have up to ${plan.freeMembers} people. Any current member can unlock this group with Who’ll Pro.`,
  );
}

/** Throws if the group is paused. Used before making a call. */
export async function assertNotFrozen(tx: Tx, groupId: string, now: Date) {
  const plan = await groupPlan(tx, groupId, now);
  if (!plan.frozen) return;
  throw new AppError("forbidden", `${renewalTitle} ${renewalMessage(now)}`);
}

// ---------------------------------------------------------------------------------------------------------------
// Keeping subscriptions up to date from signed App Store data

const uuid = z.uuid();

/** Applies one verified transaction (and renewal info, if any). Returns the subscription's owner. */
async function applyTransaction(
  tx: Tx,
  t: TransactionPayload,
  renewal: RenewalPayload | null,
  owner: { userId: string; force: boolean } | null,
  now: Date,
) {
  if (t.bundleId !== bundleId()) throw new AppError("invalid", "That purchase is for a different app.");
  if (!proProductIds().includes(t.productId) || t.type !== "Auto-Renewable Subscription" || !t.expiresDate) {
    throw new AppError("invalid", "That isn’t a Who’ll Pro subscription.");
  }
  if (renewal && renewal.originalTransactionId !== t.originalTransactionId) renewal = null;

  // The app puts the buyer's user id in appAccountToken. Trust it only if that account exists.
  let tokenUser: string | null = null;
  if (t.appAccountToken && uuid.safeParse(t.appAccountToken).success) {
    const [u] = await tx.select({ id: users.id }).from(users).where(eq(users.id, t.appAccountToken.toLowerCase()));
    tokenUser = u?.id ?? null;
  }

  const [existing] = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.originalTransactionId, t.originalTransactionId))
    .for("update");

  // Who it belongs to: the signed-in person restoring or buying it, else whoever it was linked to, else the token's.
  let userId = existing?.userId ?? tokenUser;
  if (owner && (owner.force || !userId || userId === owner.userId || tokenUser === owner.userId)) userId = owner.userId;

  const period = {
    productId: t.productId,
    transactionId: t.transactionId,
    environment: t.environment,
    purchasedAt: new Date(t.purchaseDate),
    expiresAt: new Date(t.expiresDate),
    revokedAt: t.revocationDate ? new Date(t.revocationDate) : null,
    // offerType 1 = introductory offer; our only one is the free trial.
    inTrial: t.offerType === 1,
  };
  const renewalFields = renewal
    ? {
        autoRenew: renewal.autoRenewStatus !== 0,
        graceUntil: renewal.gracePeriodExpiresDate ? new Date(renewal.gracePeriodExpiresDate) : null,
      }
    : {};

  if (!existing) {
    await tx.insert(subscriptions).values({
      originalTransactionId: t.originalTransactionId,
      userId,
      ...period,
      ...renewalFields,
      updatedAt: now,
      createdAt: now,
    });
    return userId;
  }
  // Notifications can arrive out of order: only the latest period (or news about the same transaction) counts.
  const sameOrNewer = t.transactionId === existing.transactionId || period.expiresAt >= existing.expiresAt;
  await tx
    .update(subscriptions)
    .set({
      userId,
      ...(sameOrNewer ? period : {}),
      // A new period clears an old grace period unless the renewal info says otherwise.
      ...(sameOrNewer && period.expiresAt > existing.expiresAt ? { graceUntil: null } : {}),
      ...renewalFields,
      updatedAt: now,
    })
    .where(eq(subscriptions.originalTransactionId, t.originalTransactionId));
  return userId;
}

/**
 * Called by the app with StoreKit 2 signed transactions: after a purchase, when it starts (current entitlements
 * and updates), and on "Restore purchases". A restore moves the subscription to the signed-in account, so it
 * works after signing in with a different account on the same Apple ID. Returns the person's Pro status.
 */
export async function syncFromApp(
  db: Db,
  user: User,
  input: { transactions: string[]; renewals?: string[]; restore?: boolean },
  now = new Date(),
  opts: JwsOptions = {},
): Promise<ProStatus> {
  const list = z.array(z.string().max(20_000)).max(20).parse(input.transactions);
  const verified = list.map((jws) => verifyAppStoreJws<TransactionPayload>(jws, { now, ...opts }));
  const renewals = z
    .array(z.string().max(20_000))
    .max(20)
    .parse(input.renewals ?? [])
    .map((jws) => verifyAppStoreJws<RenewalPayload>(jws, { now, ...opts }));
  await db.transaction(async (tx) => {
    for (const t of verified) {
      const renewal = renewals.find((r) => r.originalTransactionId === t.originalTransactionId) ?? null;
      // A purchase made by another Who'll account on this phone stays theirs unless this is a restore.
      const theirs = t.appAccountToken && t.appAccountToken.toLowerCase() !== user.id && !input.restore;
      await applyTransaction(tx, t, renewal, theirs ? null : { userId: user.id, force: !!input.restore }, now);
    }
  });
  const status = await proStatus(db, user.id, now);
  if (status.active) {
    const { fillWaitingGroups } = await import("./waiting");
    await fillWaitingGroups(db, now, user.id);
  }
  return status;
}

/**
 * App Store Server Notifications v2 (POST /api/app-store/notifications). Every notification carries the latest
 * signed transaction and renewal info, so we just apply them: renewals (DID_RENEW, SUBSCRIBED), cancelling and
 * resuming auto-renew (DID_CHANGE_RENEWAL_STATUS), billing problems (DID_FAIL_TO_RENEW, GRACE_PERIOD_EXPIRED),
 * expiry (EXPIRED), refunds (REFUND, REFUND_REVERSED) and revocation (REVOKE, e.g. leaving Family Sharing).
 */
export async function handleNotification(db: Db, signedPayload: string, now = new Date(), opts: JwsOptions = {}) {
  const n = verifyAppStoreJws<NotificationPayload>(signedPayload, { now, ...opts });
  if (n.data?.bundleId && n.data.bundleId !== bundleId()) throw new AppError("invalid", "Wrong app.");
  const signedTx = n.data?.signedTransactionInfo;
  if (!signedTx) return { type: n.notificationType, applied: false };
  const t = verifyAppStoreJws<TransactionPayload>(signedTx, { now, ...opts });
  const renewal = n.data?.signedRenewalInfo ? verifyAppStoreJws<RenewalPayload>(n.data.signedRenewalInfo, { now, ...opts }) : null;
  if (!proProductIds().includes(t.productId)) return { type: n.notificationType, applied: false };
  const owner = await db.transaction((tx) => applyTransaction(tx, t, renewal, null, now));
  if (owner) {
    const { fillWaitingGroups } = await import("./waiting");
    await fillWaitingGroups(db, now, owner);
  }
  return { type: n.notificationType, applied: true };
}
