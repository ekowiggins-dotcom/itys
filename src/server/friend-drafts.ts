import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth";
import { insertCall, validateNewCall, type NewCall } from "./calls";
import { friendDrafts } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError, notFound } from "./errors";
import { requireMember } from "./groups";
import { hit, LIMITS } from "./rate-limit";
import { assertNotFrozen } from "./subscriptions";

/** A friend who hasn't joined yet has no identity to protect. Keep this outside calls entirely. */
export async function saveFriendDraft(tx: Tx, user: User, groupId: string, input: NewCall, now: Date, list?: string) {
  await requireMember(tx, user, groupId);
  await assertNotFrozen(tx, user, groupId, now);
  const d = validateNewCall(input, now);
  if (d.subjectId || d.reservedName) throw new AppError("invalid", "Choose one friend before posting.");
  await hit(tx, LIMITS.createDraft, user.id, now);
  await tx.insert(friendDrafts).values({
    authorId: user.id, groupId, list, text: d.text, kind: d.kind,
    options: d.kind === "choice" ? d.options : null, lockAt: d.lockAt, eventAt: d.eventAt,
  });
}

const ownedBy = (groupId: string, user: User) =>
  and(eq(friendDrafts.authorId, user.id), eq(friendDrafts.groupId, groupId));

export async function myFriendDrafts(db: Db, user: User, groupId: string) {
  await requireMember(db, user, groupId);
  return db.select().from(friendDrafts).where(ownedBy(groupId, user)).orderBy(friendDrafts.lockAt);
}

/** Delete and post in one transaction. A failed check restores the draft, a double submit can't post twice. */
export async function finishFriendDraft(
  db: Db, user: User, groupId: string, id: string, subject: string | "discard", now = new Date(),
) {
  await db.transaction(async (tx) => {
    await requireMember(tx, user, groupId);
    const [d] = await tx.delete(friendDrafts)
      .where(and(ownedBy(groupId, user), eq(friendDrafts.id, z.uuid().parse(id)))).returning();
    if (!d) throw notFound("Draft");
    if (subject === "discard") return;
    const data = validateNewCall({
      text: d.text, kind: d.kind, options: d.options ?? undefined, subjectId: z.uuid().parse(subject),
      lockAt: d.lockAt, eventAt: d.eventAt,
    }, now);
    await insertCall(tx, user, groupId, data, now, { fewOptions: !!d.list, list: d.list ?? undefined });
  });
}
