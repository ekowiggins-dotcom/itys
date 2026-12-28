import { and, asc, count, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { listPreviewAllowed } from "./visibility";
import type { User } from "./auth";
import { nameSchema } from "./auth";
import { randomToken } from "./crypto";
import { availablePlace, declineRequests, waitForSpace, bindPlace, checkNames, placeChoices, checkNewGuest, moveMemberOption, queueExtraName, renewPlaces, reserveNames, sameRequestName, validateExtraName } from "./invite-places";
import { calls, groups, invitePlaces, joinRequests, members, notifications, users } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError, notFound } from "./errors";
import { emit, groupMemberIds } from "./notify";
import { hit, LIMITS } from "./rate-limit";
import { assertCanAddMember, groupPlan, MAX_WITH_PRO, type GroupPlan } from "./subscriptions";
import { faceColors, GROUP_COLOR_KEYS, GROUP_COLORS, groupColorKey, type GroupColor } from "@/lib/faces";

/** The most members any group can have (with Who'll Pro; free groups have fewer, see subscriptions.ts). */
export const MAX_MEMBERS = MAX_WITH_PRO;
/** 16 bytes = 128 bits: invite links can't be guessed. */
const newInviteToken = () => randomToken(16);

const groupNameSchema = z.string().trim().min(2, "Give the group a name.").max(40, "Keep it to 40 characters.");
const timeZoneSchema = z.string().refine(isTimeZone, "Unknown time zone.");
const uuidSchema = z.uuid();

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** What a member sees about a group. The invite link is included only for admins. */
export type GroupView = {
  id: string;
  name: string;
  timeZone: string;
  color: GroupColor;
  /** Each current member's face colour, by user id (join order, so friends never share one). */
  faces: Record<string, string>;
  me: { displayName: string; role: "admin" | "member" };
  members: { userId: string; displayName: string; role: "admin" | "member"; joinedAt: Date }[];
  inviteToken: string | null;
  namedInvites: boolean;
  pendingNames: string[];
  pendingInvites: number;
  mySelection: { ref: string; choices: { id: string; name: string }[] } | "locked" | null;
  /** Group coverage is independent of who administers it. */
  plan: GroupPlan;
};

export async function createGroup(
  db: Db,
  user: User,
  input: { name: string; timeZone: string; displayName: string; color?: string; names?: string[] },
  now = new Date(),
) {
  const name = groupNameSchema.parse(input.name);
  const timeZone = timeZoneSchema.parse(input.timeZone);
  const displayName = nameSchema.parse(input.displayName);
  const names = checkNames(input.names ?? [], displayName);
  const color = input.color && (GROUP_COLOR_KEYS as string[]).includes(input.color) ? input.color : null;
  await hit(db, LIMITS.createGroup, user.id, now);
  return db.transaction(async (tx) => {
    const [group] = await tx
      .insert(groups)
      .values({ name, timeZone, color, namedInvites: names.length > 0, inviteToken: newInviteToken(), createdBy: user.id, createdAt: now })
      .returning({ id: groups.id });
    await tx.insert(members).values({ groupId: group.id, userId: user.id, displayName, role: "admin", joinedAt: now });
    await reserveNames(tx, group.id, names);
    return group.id;
  });
}

/** The groups the user is an active member of, newest first. */
export async function myGroups(db: Db, user: User) {
  const memberCount = db
    .select({ groupId: members.groupId, n: count().as("n") })
    .from(members)
    .where(isNull(members.leftAt))
    .groupBy(members.groupId)
    .as("member_count");
  return db
    .select({
      id: groups.id,
      name: groups.name,
      color: groups.color,
      role: members.role,
      memberCount: memberCount.n,
    })
    .from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .innerJoin(memberCount, eq(memberCount.groupId, groups.id))
    .where(and(eq(members.userId, user.id), isNull(members.leftAt)))
    .orderBy(sql`${members.joinedAt} DESC`);
}

/** Returns the active membership or throws "not found" (never reveals that a group exists to outsiders). */
export async function requireMember(db: Db | Tx, user: User, groupId: string) {
  if (!uuidSchema.safeParse(groupId).success) throw notFound("Group");
  const [m] = await db
    .select()
    .from(members)
    .where(and(eq(members.groupId, groupId), eq(members.userId, user.id), isNull(members.leftAt)));
  if (!m) throw notFound("Group");
  return m;
}

async function requireAdmin(db: Db | Tx, user: User, groupId: string) {
  const m = await requireMember(db, user, groupId);
  if (m.role !== "admin") throw new AppError("forbidden", "Only the group admin can do that.");
  return m;
}

export async function adminInvites(db: Db, user: User, groupId: string) {
  await requireAdmin(db, user, groupId);
  return db.select({ name: invitePlaces.name, token: invitePlaces.token })
    .from(invitePlaces).where(and(eq(invitePlaces.groupId, groupId), isNull(invitePlaces.claimedAt), availablePlace))
    .orderBy(invitePlaces.name);
}

/** Claim references guard against stale forms, including the same person picking a different name. */
export async function adminSelections(db: Db, admin: User, groupId: string) {
  await requireAdmin(db, admin, groupId);
  const rows = await db.select({ userId: users.id, profile: users.name, id: invitePlaces.id, at: invitePlaces.claimedAt })
    .from(invitePlaces).innerJoin(users, eq(invitePlaces.userId, users.id))
    .innerJoin(members, and(eq(members.userId, users.id), eq(members.groupId, groupId)))
    .where(and(eq(invitePlaces.groupId, groupId), eq(members.role, "member"), isNull(members.leftAt)));
  return Object.fromEntries(rows.map((r) => [r.userId, { profile: r.profile, ref: `${r.id}/${r.at?.toISOString()}` }]));
}

/** Release a single roster place. Group invitations, other accounts and their answers are kept. */
export async function resetSelection(db: Db, admin: User, groupId: string, target: string, ref: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const [group] = await tx.select().from(groups).where(eq(groups.id, uuidSchema.parse(groupId))).for("update");
    await requireAdmin(tx, admin, groupId);
    if (!group?.namedInvites || target === admin.id) throw new AppError("forbidden", "Choose a friend on your list.");
    await releaseSelection(tx, group, target, ref, now, "admin");
  });
}

/** The caller holds the group lock. Only the admin can release an answered membership. */
async function releaseSelection(tx: Tx, group: typeof groups.$inferSelect, target: string, ref: string,
  now: Date, mode: "admin" | "switch" | "request") {
  const groupId = group.id;
  const [member] = await tx.select().from(members).where(and(eq(members.groupId, groupId),
    eq(members.userId, uuidSchema.parse(target)), eq(members.role, "member"), isNull(members.leftAt),
    isNull(members.bannedAt))).for("update");
  if (!member) throw new AppError("conflict", "This selection is no longer available.");
  if (mode !== "admin" && member.hasAnswered) {
    throw new AppError("forbidden", "You’ve already answered. Ask the group admin to reset your name.");
  }
  const [place] = await tx.select().from(invitePlaces)
    .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.userId, target))).for("update");
  if (!place?.claimedAt || ref !== `${place.id}/${place.claimedAt.toISOString()}`) {
    throw new AppError("conflict", "This selection has changed. Refresh the group.");
  }
  if (mode !== "switch") {
    await tx.update(members).set({ leftAt: now, retryInvite: group.inviteToken })
      .where(and(eq(members.groupId, groupId), eq(members.userId, target)));
  }
  // Include questions tagged after the guest joined. They still refer to the name other friends saw.
  // Remember the account in the same update that releases the tag, even for closed calls.
  // Returning to a name and releasing it again must not create duplicate entries.
  await tx.update(calls).set({
    subjectPlaceId: place.id,
    previousSubjectIds: sql`array_append(array_remove(${calls.previousSubjectIds}, ${calls.subjectId}), ${calls.subjectId})`,
    subjectId: null,
  })
    .where(and(eq(calls.groupId, groupId), eq(calls.subjectId, target)));
  await moveMemberOption(tx, groupId, target, place.id);
  await tx.delete(notifications).where(and(eq(notifications.groupId, groupId),
    eq(notifications.userId, target), eq(notifications.type, "about_you")));
  await tx.update(invitePlaces).set({ userId: null, claimedAt: null, token: newInviteToken() })
    .where(eq(invitePlaces.id, place.id));
  return place.id;
}

type Correction = { placeId: string } | { name: string };

/** Keep the same membership when switching places. The signed-in user is always the target. */
export async function correctMyName(db: Db, user: User, groupId: string, ref: string, choice: Correction, now = new Date()) {
  return db.transaction(async (tx) => {
    const [group] = await tx.select().from(groups).where(eq(groups.id, uuidSchema.parse(groupId))).for("update");
    const me = await requireMember(tx, user, groupId);
    if (!group?.namedInvites || me.role !== "member") throw new AppError("forbidden", "You don’t have a listed name to change.");
    const old = await releaseSelection(tx, group, user.id, ref, now, "name" in choice ? "request" : "switch");
    if ("name" in choice) {
      await hit(tx, LIMITS.requestPlace, user.id, now);
      await queueExtraName(tx, groupId, user, choice.name, now);
      return "waiting";
    }
    if (old === choice.placeId) throw new AppError("invalid", "Choose a different name.");
    const claim = await bindPlace(tx, groupId, user, choice.placeId, null, now);
    await tx.update(members).set({ displayName: claim.name })
      .where(and(eq(members.groupId, groupId), eq(members.userId, user.id)));
    await appendMemberOptions(tx, groupId, user, now);
    await notifyTagged(tx, groupId, user, claim.tagged, now);
    return "changed";
  });
}

export async function addInviteName(db: Db, user: User, groupId: string, raw: string) {
  const name = nameSchema.parse(raw);
  await db.transaction(async (tx) => {
    const [group] = await tx.select().from(groups).where(eq(groups.id, groupId)).for("update");
    const me = await requireAdmin(tx, user, groupId);
    if (!group.namedInvites) throw new AppError("invalid", "This group uses open invitations.");
    const current = await tx.select({ name: invitePlaces.name }).from(invitePlaces).where(eq(invitePlaces.groupId, groupId));
    checkNames([...current.map((p) => p.name), name], me.displayName);
    await reserveNames(tx, groupId, [name]);
    await declineRequests(tx, sameRequestName(groupId, name)!, new Date());
  });
}

export async function groupForMember(db: Db, user: User, groupId: string, now = new Date()): Promise<GroupView> {
  const me = await requireMember(db, user, groupId);
  const [group] = await db.select().from(groups).where(eq(groups.id, groupId));
  const list = await db
    .select({ userId: members.userId, displayName: members.displayName, role: members.role, joinedAt: members.joinedAt })
    .from(members)
    .where(and(eq(members.groupId, groupId), isNull(members.leftAt)))
    .orderBy(asc(members.joinedAt));
  const color = groupColorKey(group.color, group.id);
  const plan = await groupPlan(db, groupId, now);
  const choices = group.namedInvites ? await placeChoices(db, groupId, null, user) : null;
  // Include reserved names waiting for a space, even when they can't be selected.
  const pendingInvites = group.namedInvites
    ? (await db.select({ n: count() }).from(invitePlaces)
        .where(and(eq(invitePlaces.groupId, groupId), isNull(invitePlaces.claimedAt))))[0].n
    : 0;
  const mine = choices?.rejoining && me.role === "member" && !me.hasAnswered
    ? (await db.select({ id: invitePlaces.id, at: invitePlaces.claimedAt }).from(invitePlaces)
        .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.userId, user.id))))[0]
    : null;
  return {
    id: group.id,
    name: group.name,
    timeZone: group.timeZone,
    color,
    faces: faceColors(list.map((m) => m.userId), color),
    me: { displayName: me.displayName, role: me.role },
    members: list,
    inviteToken: me.role === "admin" ? group.inviteToken : null,
    namedInvites: group.namedInvites,
    pendingInvites,
    pendingNames: choices?.names.map((p) => p.name) ?? [],
    mySelection: mine?.at && choices ? { ref: `${mine.id}/${mine.at.toISOString()}`, choices: choices.names }
      : choices?.rejoining && me.role === "member" && me.hasAnswered ? "locked" : null,
    plan,
  };
}

/**
 * What someone holding an invite link may see before joining: the group's name and size. If the group has a list
 * of calls open (the New Year list), also who started it and its questions, so the invite says what they're joining.
 * Rate-limited per IP so invite tokens can't be brute-forced.
 */
export async function invitePreview(db: Db, token: string, ip: string, user: User | null, now = new Date()) {
  await hit(db, LIMITS.invitePreviewByIp, ip, now);
  const group = await groupByInvite(db, token);
  if (!group) return null;
  const [{ n }] = await db
    .select({ n: count() })
    .from(members)
    .where(and(eq(members.groupId, group.id), isNull(members.leftAt)));
  let alreadyMember = false;
  if (user) {
    const [m] = await db
      .select({ userId: members.userId })
      .from(members)
      .where(and(eq(members.groupId, group.id), eq(members.userId, user.id), isNull(members.leftAt)));
    alreadyMember = !!m;
  }
  const color = GROUP_COLORS[groupColorKey(group.color, group.id)];
  // Past its free size without Pro (or paused): nobody new can join until a member subscribes or a space opens.
  const plan = await groupPlan(db, group.id, now);
  const needsPro = n < MAX_MEMBERS && !plan.canAddMember;
  const [waiting] = user ? await db.select({ id: joinRequests.id }).from(joinRequests)
    .where(and(eq(joinRequests.groupId, group.id), eq(joinRequests.userId, user.id),
      isNotNull(joinRequests.readyAt), isNull(joinRequests.declinedAt))) : [];
  const listCandidates = await db
    .select({ text: calls.text, lockAt: calls.lockAt, list: calls.list, subjectPlaceId: calls.subjectPlaceId, previousSubjectIds: calls.previousSubjectIds, authorId: calls.authorId, status: calls.status, moderation: calls.moderation, subjectId: calls.subjectId })
    .from(calls)
    .where(and(eq(calls.groupId, group.id), isNotNull(calls.list), eq(calls.status, "active"), eq(calls.moderation, "visible"), gt(calls.lockAt, now)))
    .orderBy(asc(calls.lockAt), asc(calls.createdAt));
  const listCalls = listCandidates.filter((c) => listPreviewAllowed(c, now));
  let list: { name: string; by: string | null; timeZone: string; questions: { text: string; lockAt: Date }[] } | null = null;
  if (listCalls.length > 0) {
    const [author] = listCalls[0].authorId
      ? await db
          .select({ displayName: members.displayName })
          .from(members)
          .where(and(eq(members.groupId, group.id), eq(members.userId, listCalls[0].authorId), isNull(members.leftAt)))
      : [];
    list = { name: listCalls[0].list!, by: author?.displayName ?? null, timeZone: group.timeZone, questions: listCalls.map((c) => ({ text: c.text, lockAt: c.lockAt })) };
  }
  const choices = group.namedInvites && user && !alreadyMember
    ? await placeChoices(db, group.id, token === group.inviteToken ? null : token, user)
    : null;
  return { groupId: group.id, name: group.name, color, ...(choices ? { choices } : {}), memberCount: n, full: n >= MAX_MEMBERS, needsPro, alreadyMember, list, ...(waiting ? { waiting: true } : {}) };
}

/** A first-time Apple sign-in may have no name. Only save a validated, successful selection. */
async function defaultInviteName(tx: Tx, user: User, name: string) {
  if (user.name) return;
  await tx.update(users).set({ name: nameSchema.parse(name) })
    .where(and(eq(users.id, user.id), isNull(users.name)));
}

/** One tap on a listed name is consent to join. Never claim on a preview or link unfurl. */
export async function claimInvite(db: Db, user: User, token: string, placeId: string, ip: string, now = new Date()) {
  await hit(db, LIMITS.joinByIp, ip, now);
  return db.transaction(async (tx) => {
    const group = await groupByInvite(tx, token, true);
    if (!group?.namedInvites) throw new AppError("invalid", "Ask the host for a current invite.");
    await checkNewGuest(tx, group.id, user);
    const personal = token === group.inviteToken ? null : token;
    const [place] = await tx.select({ name: invitePlaces.name }).from(invitePlaces)
      .where(and(eq(invitePlaces.groupId, group.id), eq(invitePlaces.id, uuidSchema.parse(placeId)),
        isNull(invitePlaces.claimedAt), personal ? eq(invitePlaces.token, personal) : undefined));
    if (!place) throw new AppError("conflict", "That name is already taken or the invite has changed.");
    if (await waitForSpace(tx, group.id, user, place.name, placeId, now)) {
      await defaultInviteName(tx, user, place.name);
      return { waiting: group.id };
    }
    const claim = await bindPlace(tx, group.id, user, placeId, personal, now);
    await addMember(tx, group.id, user, claim.name, now);
    await defaultInviteName(tx, user, claim.name);
    await notifyTagged(tx, group.id, user, claim.tagged, now);
    return group.id;
  });
}

/** Only a shared link offers an unlisted name. */
export async function requestToJoin(db: Db, user: User, token: string, name: string, ip: string, now = new Date()) {
  await hit(db, LIMITS.requestPlace, user.id, now);
  await hit(db, LIMITS.joinByIp, ip, now);
  return db.transaction(async (tx) => {
    const group = await groupByInvite(tx, token, true);
    if (!group?.namedInvites) throw new AppError("invalid", "Ask the host for a current invite.");
    if (token !== group.inviteToken) throw new AppError("invalid", "Use the shared link to add a name.");
    await queueExtraName(tx, group.id, user, name, now);
    await defaultInviteName(tx, user, name);
    return group.id;
  });
}

export async function adminJoinRequests(db: Db, user: User, groupId: string) {
  await requireAdmin(db, user, groupId);
  return db.select({
    id: joinRequests.id, name: joinRequests.name, profile: users.name, icon: joinRequests.icon, readyAt: joinRequests.readyAt,
  }).from(joinRequests)
    .innerJoin(users, eq(users.id, joinRequests.userId))
    .where(and(eq(joinRequests.groupId, groupId), isNull(joinRequests.declinedAt)))
    .orderBy(asc(joinRequests.readyAt), asc(joinRequests.name), asc(joinRequests.createdAt));
}

export async function pendingApprovals(db: Db, user: User) {
  return db.select({ groupId: members.groupId, name: groups.name, total: count() }).from(members)
    .innerJoin(groups, eq(groups.id, members.groupId))
    .innerJoin(joinRequests, eq(joinRequests.groupId, members.groupId))
    // Listed friends waiting for space already have an inbox alert and need no approval.
    .where(and(eq(members.userId, user.id), eq(members.role, "admin"), isNull(members.leftAt),
      isNull(joinRequests.declinedAt), isNull(joinRequests.readyAt)))
    .groupBy(members.groupId, groups.name);
}

/** The host decides on an immutable request ID. Neither identity comes from the review form. */
export async function reviewJoinRequest(
  db: Db, admin: User, groupId: string, requestId: string, decision: "approve" | "decline", now = new Date(),
) {
  await db.transaction(async (tx) => {
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, z.uuid().parse(groupId))).for("update");
    await requireAdmin(tx, admin, groupId);
    const [request] = await tx.select().from(joinRequests)
      .where(and(eq(joinRequests.id, z.uuid().parse(requestId)), eq(joinRequests.groupId, groupId),
        isNull(joinRequests.declinedAt))).for("update");
    if (!request) throw new AppError("conflict", "This request is no longer pending.");
    if (decision === "decline") {
      await declineRequests(tx, eq(joinRequests.id, request.id), now);
      return;
    }
    if (request.readyAt) throw new AppError("conflict", "This friend is already waiting for space.");
    if (decision !== "approve") throw new AppError("invalid", "Choose Approve or Decline.");
    const [user] = await tx.select({ id: users.id, email: users.email, name: users.name })
      .from(users).where(eq(users.id, request.userId));
    if (!user || admin.id === user.id) throw new AppError("forbidden", "You can’t approve this request.");
    await checkNewGuest(tx, groupId, user);
    const name = await validateExtraName(tx, groupId, request.name);
    const plan = await groupPlan(tx, groupId, now);
    if (plan.memberCount >= MAX_MEMBERS) throw new AppError("conflict", "This group is full.");
    await declineRequests(tx, and(sameRequestName(groupId, name), ne(joinRequests.id, request.id))!, now);
    if (!plan.canAddMember) {
      await tx.update(joinRequests).set({ readyAt: now }).where(eq(joinRequests.id, request.id));
      return;
    }
    await tx.insert(invitePlaces).values({ groupId, name, userId: user.id, claimedAt: now });
    await addMember(tx, groupId, user, name, now);
  });
}

export async function joinGroup(
  db: Db,
  user: User,
  token: string,
  rawDisplayName: string,
  ip: string,
  now = new Date(),
) {
  await hit(db, LIMITS.joinByIp, ip, now);
  return db.transaction(async (tx) => {
    const group = await groupByInvite(tx, token, true);
    if (!group) throw new AppError("invalid", "This invite link is no longer valid. Ask for a new one.");
    if (group.namedInvites) {
      const [own] = await tx.select({ name: invitePlaces.name, id: invitePlaces.id }).from(invitePlaces)
        .where(and(eq(invitePlaces.groupId, group.id), eq(invitePlaces.userId, user.id)));
      if (!own || token !== group.inviteToken) throw new AppError("forbidden", "Choose your name from the invite.");
      if (await waitForSpace(tx, group.id, user, own.name, own.id, now)) return { waiting: group.id };
      await addMember(tx, group.id, user, own.name, now);
    } else {
      const name = nameSchema.parse(rawDisplayName);
      if (await waitForSpace(tx, group.id, user, name, null, now)) return { waiting: group.id };
      await addMember(tx, group.id, user, name, now);
    }
    return group.id;
  });
}

/**
 * Adds the user to the group (or brings them back), the same way for every kind of invite. Call it inside a
 * transaction that has locked the group row, so two joins can't both take the last place.
 */
export async function addMember(tx: Tx, groupId: string, user: User, displayName: string, now: Date) {
  const [existing] = await tx
    .select()
    .from(members)
    .where(and(eq(members.groupId, groupId), eq(members.userId, user.id)));
  if (existing && !existing.leftAt) return;
  // Enforce at the common admission boundary so a call invite can't bypass the list.
  const [group] = await tx.select({ named: groups.namedInvites }).from(groups).where(eq(groups.id, groupId));
  if (group.named) {
    const [place] = await tx.select({ name: invitePlaces.name }).from(invitePlaces)
      .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.userId, user.id)));
    if (!place || place.name !== displayName) throw new AppError("forbidden", "Choose your name from the invite.");
  }
  if (existing?.bannedAt) throw new AppError("forbidden", "The admin removed you from this group, so you can't rejoin.");

  const [{ n }] = await tx
    .select({ n: count() })
    .from(members)
    .where(and(eq(members.groupId, groupId), isNull(members.leftAt)));
  if (n >= MAX_MEMBERS) throw new AppError("conflict", `This group is full (${MAX_MEMBERS} people).`);
  // Free groups have up to 4 people; larger groups need a member with Who’ll Pro, and a paused group takes nobody new.
  await assertCanAddMember(tx, groupId, now);

  const [taken] = await tx
    .select({ userId: members.userId })
    .from(members)
    .where(
      and(
        eq(members.groupId, groupId),
        isNull(members.leftAt),
        ne(members.userId, user.id),
        sql`lower(${members.displayName}) = lower(${displayName})`,
      ),
    );
  if (taken) throw new AppError("conflict", `Someone in this group is already called "${displayName}". Pick another name.`);

  if (existing) {
    await tx
      .update(members)
      .set({ leftAt: null, retryInvite: null, displayName, role: "member", joinedAt: now })
      .where(and(eq(members.groupId, groupId), eq(members.userId, user.id)));
  } else {
    await tx.insert(members).values({ groupId, userId: user.id, displayName, role: "member", joinedAt: now });
  }
  await tx.delete(joinRequests).where(and(eq(joinRequests.groupId, groupId), eq(joinRequests.userId, user.id)));
  await appendMemberOptions(tx, groupId, user, now);
  const others = await groupMemberIds(tx, groupId, [user.id]);
  await emit(tx, { type: "member_joined", groupId, actorId: user.id, userIds: others, now });
}

export async function notifyTagged(tx: Tx, groupId: string, user: User, tagged: Awaited<ReturnType<typeof bindPlace>>["tagged"], now: Date) {
  for (const c of tagged) {
    if (c.moderation === "visible" && c.status !== "cancelled") {
      await emit(tx, { type: "about_you", groupId, callId: c.id, actorId: c.authorId, userIds: [user.id], now });
    }
  }
}

async function appendMemberOptions(tx: Tx, groupId: string, user: User, now: Date) {
  // "Who'll…?" calls that are still open get the newcomer as an answer too (except calls about them), so a call
  // made before friends joined grows with the group. Closed calls keep the answers people picked from.
  await tx
    .update(calls)
    .set({ options: sql`${calls.options} || ${JSON.stringify([{ key: user.id, label: "" }])}::jsonb` })
    .where(
      and(
        eq(calls.groupId, groupId),
        eq(calls.kind, "member"),
        eq(calls.status, "active"),
        gt(calls.lockAt, now),
        sql`${calls.subjectId} IS DISTINCT FROM ${user.id}`,
        sql`NOT ${calls.options} @> ${JSON.stringify([{ key: user.id }])}::jsonb`,
      ),
    );
}

/** Makes the old invite link stop working and returns the new token. */
export async function resetInvite(db: Db, user: User, groupId: string) {
  return db.transaction(async (tx) => {
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");
    await requireAdmin(tx, user, groupId);
    const inviteToken = newInviteToken();
    await tx.update(groups).set({ inviteToken }).where(eq(groups.id, groupId));
    await renewPlaces(tx, groupId);
    return inviteToken;
  });
}

/** Leaves a group. If the admin leaves, the longest-standing remaining member becomes admin. */
export async function leaveGroup(db: Db, user: User, groupId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    // Lock the group so two admins can't hand over at the same moment.
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");
    const me = await requireMember(tx, user, groupId);
    await tx
      .update(members)
      .set({ leftAt: now, role: "member" })
      .where(and(eq(members.groupId, groupId), eq(members.userId, user.id)));
    if (me.role !== "admin") return;
    const [next] = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(and(eq(members.groupId, groupId), isNull(members.leftAt)))
      .orderBy(asc(members.joinedAt))
      .limit(1);
    if (next) {
      await tx
        .update(members)
        .set({ role: "admin" })
        .where(and(eq(members.groupId, groupId), eq(members.userId, next.userId)));
    }
  });
}

async function groupByInvite(db: Db | Tx, token: string, lock = false) {
  // Tokens are 22 base64url characters; reject anything else without touching the index.
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return null;
  const q = db.select().from(groups).where(eq(groups.inviteToken, token));
  const [group] = lock ? await q.for("update") : await q;
  if (group) return group;
  const [place] = await db.select({ groupId: invitePlaces.groupId }).from(invitePlaces).where(eq(invitePlaces.token, token));
  if (!place) return null;
  const query = db.select().from(groups).where(eq(groups.id, place.groupId));
  const [personal] = lock ? await query.for("update") : await query;
  return personal?.namedInvites ? personal : null;
}
