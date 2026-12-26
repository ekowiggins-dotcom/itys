import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { groups, invitePlaces, joinRequests, members, users } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError } from "./errors";
import { reportError, summarise } from "./error-report";
import { addMember, notifyTagged } from "./groups";
import { bindPlace, checkNewGuest, declineRequests, validateExtraName } from "./invite-places";
import { groupPlan } from "./subscriptions";

type Request = typeof joinRequests.$inferSelect;

/** The group and request are locked. A stale request must never acquire a different place. */
async function admit(tx: Tx, group: typeof groups.$inferSelect, request: Request, now: Date) {
  const [user] = await tx.select({ id: users.id, email: users.email, name: users.name })
    .from(users).where(eq(users.id, request.userId));
  if (!user) return;
  // Release the reservation inside this savepoint before using the normal admission path.
  await tx.delete(joinRequests).where(eq(joinRequests.id, request.id));
  if (group.namedInvites) {
    if (request.placeId) {
      const [place] = await tx.select().from(invitePlaces).where(and(eq(invitePlaces.id, request.placeId),
        eq(invitePlaces.groupId, group.id))).for("update");
      if (!place || place.name !== request.name) throw new AppError("invalid", "That name has changed.");
      if (!place.claimedAt) {
        await checkNewGuest(tx, group.id, user);
        const claim = await bindPlace(tx, group.id, user, place.id, null, now);
        await addMember(tx, group.id, user, claim.name, now);
        await notifyTagged(tx, group.id, user, claim.tagged, now);
        return;
      }
      if (place.userId !== user.id) throw new AppError("conflict", "That name is already taken.");
    } else {
      // Only an explicit approval from the host sets readyAt for a new name.
      await checkNewGuest(tx, group.id, user);
      const name = await validateExtraName(tx, group.id, request.name);
      await tx.insert(invitePlaces).values({ groupId: group.id, userId: user.id, name, claimedAt: now });
    }
  }
  await addMember(tx, group.id, user, request.name, now);
}

async function fillGroup(db: Db, groupId: string, now: Date) {
  return db.transaction(async tx => {
    const [group] = await tx.select().from(groups).where(eq(groups.id, groupId)).for("update");
    if (!group) return 0;
    const plan = await groupPlan(tx, groupId, now);
    if (!plan.hasAdmin || !plan.canAddMember) return 0;
    const requests = await tx.select().from(joinRequests).where(and(eq(joinRequests.groupId, groupId),
      isNotNull(joinRequests.readyAt), isNull(joinRequests.declinedAt)))
      .orderBy(asc(joinRequests.readyAt), asc(joinRequests.id)).limit(20).for("update");
    let added = 0;
    for (const request of requests) {
      if (added >= plan.limit - plan.memberCount) break;
      try {
        await tx.transaction(inner => admit(inner, group, request, now));
        added++;
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        // A ban or a name that is no longer valid must not block everyone else.
        await declineRequests(tx, eq(joinRequests.id, request.id), now);
      }
    }
    return added;
  });
}

/** A purchase or Apple notification triggers immediate processing for the owner.
 * The background job retries interrupted syncs and fills newly vacant free spots. */
export async function fillWaitingGroups(db: Db, now: Date, ownerId?: string) {
  const candidates = await db.selectDistinct({ id: joinRequests.groupId }).from(joinRequests)
    .innerJoin(members, and(eq(members.groupId, joinRequests.groupId), isNull(members.leftAt),
      ownerId ? eq(members.userId, ownerId) : eq(members.role, "admin")))
    .where(and(isNotNull(joinRequests.readyAt), isNull(joinRequests.declinedAt)));
  let total = 0;
  for (const { id } of candidates) {
    try {
      total += await fillGroup(db, id, now);
    } catch (error) {
      await reportError(summarise(error, { method: "JOB", path: "/jobs/waiting" }));
    }
  }
  return total;
}
