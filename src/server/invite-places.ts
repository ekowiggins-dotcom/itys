import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { nameSchema, type User } from "./auth";
import { randomToken } from "./crypto";
import { calls, groups, invitePlaces, joinRequests, members, picks, votes } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError } from "./errors";
import { MAX_WITH_PRO } from "./subscriptions";

export function checkNames(raw: string[], owner: string) {
  const names = z.array(nameSchema).max(MAX_WITH_PRO - 1).parse(raw);
  const keys = [owner, ...names].map((s) => s.trim().normalize("NFKC").toLowerCase());
  if (new Set(keys).size !== keys.length) {
    throw new AppError("invalid", "Give each friend a different name from yours and each other. Try a last initial.");
  }
  return names;
}

export async function reserveNames(tx: Tx, groupId: string, names: string[]) {
  if (names.length) await tx.insert(invitePlaces).values(names.map((name) => ({ groupId, name, token: randomToken(16) })));
}

export async function renewPlaces(tx: Tx, groupId: string) {
  const rows = await tx.select().from(invitePlaces).where(and(eq(invitePlaces.groupId, groupId), isNull(invitePlaces.claimedAt)));
  for (const row of rows) await tx.update(invitePlaces).set({ token: randomToken(16) }).where(eq(invitePlaces.id, row.id));
  await tx.delete(joinRequests).where(eq(joinRequests.groupId, groupId));
}

/** A signed-in visitor can see only the relevant available names. Never return personal tokens. */
export async function placeChoices(db: Db, groupId: string, personalToken: string | null, user: User) {
  const places = await db.select({ id: invitePlaces.id, name: invitePlaces.name, owner: invitePlaces.userId,
    claimed: invitePlaces.claimedAt }).from(invitePlaces)
    .where(and(eq(invitePlaces.groupId, groupId), personalToken ? eq(invitePlaces.token, personalToken) : undefined))
    .orderBy(invitePlaces.name);
  return {
    personal: !!personalToken,
    rejoining: places.some((p) => p.owner === user.id),
    names: places.filter((p) => !p.claimed).map(({ id, name }) => ({ id, name })),
  };
}

/** The name isn't reserved by the first requester. Each applicant sees only their own request. */
export async function myJoinRequests(db: Db, user: User) {
  return db.select({
    id: joinRequests.id, groupId: groups.id, group: groups.name, name: joinRequests.name, admin: members.displayName,
    icon: joinRequests.icon, declined: joinRequests.declinedAt,
  }).from(joinRequests)
    .innerJoin(groups, eq(groups.id, joinRequests.groupId))
    .leftJoin(members, and(eq(members.groupId, groups.id), eq(members.role, "admin"), isNull(members.leftAt)))
    .where(eq(joinRequests.userId, user.id)).orderBy(joinRequests.createdAt);
}

export async function cancelJoinRequest(db: Db, user: User, id: string) {
  await db.delete(joinRequests).where(and(eq(joinRequests.id, z.uuid().parse(id)), eq(joinRequests.userId, user.id)));
}

// A visual hint for the rare case when two signed-in accounts request the same name.
const symbols = ["🍋", "🍒", "🌵", "🐬", "🦊", "🌻", "🍉", "🚲", "⭐", "🍇", "🐙", "🦋"];

/** Both paths run under the group lock. A returning member must keep their original identity. */
export async function checkNewGuest(tx: Tx, groupId: string, user: User) {
  // A first-time guest can set a default name atomically when claiming or requesting a place.
  const [member] = await tx.select().from(members).where(and(eq(members.groupId, groupId), eq(members.userId, user.id)));
  const [own] = await tx.select({ id: invitePlaces.id }).from(invitePlaces)
    .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.userId, user.id)));
  if ((member && (!member.leftAt || !member.retryInvite || member.bannedAt)) || own) throw new AppError("forbidden", "You can’t claim another name in this group.");
}

export const sameRequestName = (groupId: string, name: string) =>
  and(eq(joinRequests.groupId, groupId), sql`lower(${joinRequests.name}) = lower(${name})`, isNull(joinRequests.declinedAt));

export async function validateExtraName(tx: Tx, groupId: string, raw: string) {
  const name = nameSchema.parse(raw.normalize("NFKC"));
  const [admin] = await tx.select({ name: members.displayName }).from(members)
    .where(and(eq(members.groupId, groupId), eq(members.role, "admin"), isNull(members.leftAt)));
  if (!admin) throw new AppError("invalid", "This group has no active host.");
  const places = await tx.select({ name: invitePlaces.name }).from(invitePlaces).where(eq(invitePlaces.groupId, groupId));
  if ([admin, ...places].some((p) => p.name.normalize("NFKC").toLowerCase() === name.toLowerCase())) {
    throw new AppError("conflict", "That name is already on the list or taken. Choose your name above or add a last initial.");
  }
  return name;
}

/** A new name stays private to the applicant and host until accepted. */
export async function queueExtraName(tx: Tx, groupId: string, user: User, raw: string, now: Date) {
  await checkNewGuest(tx, groupId, user);
  const name = await validateExtraName(tx, groupId, raw);
  const [existing] = await tx.select().from(joinRequests)
    .where(and(eq(joinRequests.groupId, groupId), eq(joinRequests.userId, user.id)));
  if (existing && !existing.declinedAt) {
    if (existing.name === name) return;
    throw new AppError("conflict", "Cancel your current request in Groups before asking for another name.");
  }
  if (existing) await tx.delete(joinRequests).where(eq(joinRequests.id, existing.id));
  const pending = await tx.select({ icon: joinRequests.icon }).from(joinRequests).where(sameRequestName(groupId, name));
  const used = new Set(pending.map((r) => r.icon));
  let next = 0;
  let icon = symbols[0];
  while (used.has(icon)) {
    next++;
    icon = symbols[next] ?? `🌈${next - symbols.length + 1}`;
  }
  await tx.insert(joinRequests).values({ groupId, name, userId: user.id, createdAt: now, icon });
}

/** Attach even settled questions before admission. Personal links are restricted to their own place. */
export async function bindPlace(tx: Tx, groupId: string, user: User, placeId: string, personal: string | null, now: Date) {
  const [place] = await tx.update(invitePlaces)
    .set({ userId: user.id, claimedAt: now, token: null })
    .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.id, z.uuid().parse(placeId)), isNull(invitePlaces.claimedAt),
      personal ? eq(invitePlaces.token, personal) : undefined))
    .returning({ name: invitePlaces.name });
  if (!place) throw new AppError("conflict", "That name is already taken.");
  await moveMemberOption(tx, groupId, placeId, user.id);
  const tagged = await tx.update(calls).set({ subjectId: user.id,
    settlerId: sql`case when ${calls.settlerId} = ${user.id} and ${calls.status} = 'active' then null else ${calls.settlerId} end`,
  })
    .where(and(eq(calls.groupId, groupId), eq(calls.subjectPlaceId, placeId), isNull(calls.subjectId)))
    .returning({ id: calls.id, status: calls.status, moderation: calls.moderation, authorId: calls.authorId });
  // A corrected account may have played before the host noticed the mix-up.
  const live = tagged.filter((c) => ["active", "proposed", "disputed"].includes(c.status)).map((c) => c.id);
  if (live.length) {
    await tx.delete(picks).where(and(eq(picks.userId, user.id), inArray(picks.callId, live)));
    await tx.delete(votes).where(and(eq(votes.userId, user.id), inArray(votes.callId, live)));
  }
  return { name: place.name, tagged };
}

/** Preserve the name everyone picked. While it is unclaimed the option uses the roster id.
 * The owner of each pick/vote, its timestamp and any scores stay unchanged. */
export async function moveMemberOption(tx: Tx, groupId: string, from: string, to: string) {
  const affected = await tx.select({ id: calls.id, options: calls.options, result: calls.result, proposed: calls.proposedResult })
    .from(calls).where(and(eq(calls.groupId, groupId), eq(calls.kind, "member"),
      sql`${calls.options} @> ${JSON.stringify([{ key: from }])}::jsonb`)).for("update");
  if (!affected.length) return;
  for (const c of affected) {
    await tx.update(calls).set({
      options: c.options.map((o) => o.key === from ? { ...o, key: to } : o),
      result: c.result === from ? to : c.result,
      proposedResult: c.proposed === from ? to : c.proposed,
    }).where(eq(calls.id, c.id));
  }
  const ids = affected.map((c) => c.id);
  await tx.update(picks).set({ optionKey: to }).where(and(inArray(picks.callId, ids), eq(picks.optionKey, from)));
  await tx.update(votes).set({ optionKey: to }).where(and(inArray(votes.callId, ids), eq(votes.optionKey, from)));
}

/** Only the account the host reset can retrieve its previous invitation. Rotated links stay revoked. */
export async function myNameResets(db: Db, user: User) {
  return db.select({ groupId: members.groupId, group: groups.name, token: groups.inviteToken })
    .from(members).innerJoin(groups, and(eq(groups.id, members.groupId), eq(groups.inviteToken, members.retryInvite)))
    .where(and(eq(members.userId, user.id), isNotNull(members.leftAt), isNull(members.bannedAt)));
}
