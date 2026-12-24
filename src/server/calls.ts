import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth";
import { calls, invitePlaces, members, picks, type CallOption } from "./db/schema";
import type { Db, Tx } from "./db/types";
import { AppError, notFound } from "./errors";
import { requireMember } from "./groups";
import { checkCallText } from "./content-filter";
import { hasBlocked } from "./moderation";
import { emit, groupMemberIds } from "./notify";
import { REMINDER_BEFORE_LOCK_MS } from "./timing";
import { assertNotFrozen } from "./subscriptions";
import { hit, LIMITS } from "./rate-limit";
import { callVisibility, isLocked, isPreviousSubject } from "./visibility";

/** Picks must stay open for at least this long after a call is made, so friends have time to see it. */
export const MIN_LOCK_LEAD_MS = 60 * 60_000;
export const MAX_LOCK_AHEAD_MS = 90 * 86400_000;
/** Long enough for "by the end of the year", made in early January. */
export const MAX_EVENT_AFTER_LOCK_MS = 366 * 86400_000;

const YES_NO: CallOption[] = [
  { key: "yes", label: "Yes" },
  { key: "no", label: "No" },
];

export const newCallSchema = z
  .object({
    text: z.string().trim().min(5, "Write the call (at least 5 characters).").max(200, "Keep it to 200 characters."),
    kind: z.enum(["yes_no", "choice", "member"]),
    /** Only for "choice". */
    options: z.array(z.string().trim().max(40, "Keep each option to 40 characters.")).optional(),
    subjectId: z.uuid().optional(),
    reservedName: z.string().trim().min(1).max(30).optional(),
    lockAt: z.coerce.date(),
    eventAt: z.coerce.date(),
  })
  .refine((c) => c.eventAt.getTime() >= c.lockAt.getTime(), {
    message: "The result can't be known before picks close.",
    path: ["eventAt"],
  });
export type NewCall = z.input<typeof newCallSchema>;

/** Checks a new call's wording and times (everything that doesn't need the group). Returns the parsed call. */
export function validateNewCall(input: NewCall, now = new Date()) {
  const data = newCallSchema.parse(input);
  if (data.subjectId && data.reservedName) throw new AppError("invalid", "Choose one friend.");
  checkCallText(data.text, ...(data.options ?? []));
  // A list must reject bad answers before creating the group.
  if (data.kind === "choice") {
    const labels = (data.options ?? []).filter((o) => o.length > 0);
    const unique = new Set(labels.map((l) => l.toLowerCase()));
    if (labels.length < 2 || labels.length > 4) throw new AppError("invalid", "Give 2 to 4 options.");
    if (unique.size !== labels.length) throw new AppError("invalid", "Options must be different from each other.");
    data.options = labels;
  }
  if (data.lockAt.getTime() < now.getTime() + MIN_LOCK_LEAD_MS) {
    throw new AppError("invalid", "Picks need to stay open for at least an hour.");
  }
  if (data.lockAt.getTime() > now.getTime() + MAX_LOCK_AHEAD_MS) {
    throw new AppError("invalid", "Picks can close at most 90 days from now.");
  }
  if (data.eventAt.getTime() > data.lockAt.getTime() + MAX_EVENT_AFTER_LOCK_MS) {
    throw new AppError("invalid", "The result should be known within a year of picks closing.");
  }
  return data;
}

/** Creates a call. Returns its id. */
export async function createCall(db: Db, user: User, groupId: string, input: NewCall, now = new Date()) {
  const data = validateNewCall(input, now);
  return db.transaction((tx) => insertCall(tx, user, groupId, data, now));
}

export type InsertCallOptions = {
  /** A "who" call may start with fewer than two people to choose from: friends are added as they join. */
  fewOptions?: boolean;
  /** Don't notify the group (a list of calls announces itself once, not once per call). */
  quiet?: boolean;
  /** The list this call is posted with (call-lists.ts). */
  list?: string;
  listPosition?: number;
};

/** Saves an already validated call inside the caller's transaction. Returns its id. */
export async function insertCall(tx: Tx, user: User, groupId: string, data: ReturnType<typeof validateNewCall>, now: Date, opts: InsertCallOptions = {}) {
  {
    await requireMember(tx, user, groupId);
    // A group past its free size whose payer's Pro has ended is paused: no new calls until they renew.
    await assertNotFrozen(tx, user, groupId, now);
    let subjectPlaceId: string | null = null;
    if (data.reservedName) {
      const [place] = await tx.select().from(invitePlaces)
        .where(and(eq(invitePlaces.groupId, groupId), eq(invitePlaces.name, data.reservedName))).for("update");
      if (!place || (place.claimedAt && !place.userId)) throw new AppError("invalid", "Choose a friend from your list.");
      subjectPlaceId = place.id;
      data = { ...data, subjectId: place.userId ?? undefined };
    }
    const active = await tx
      .select({ userId: members.userId })
      .from(members)
      .where(and(eq(members.groupId, groupId), isNull(members.leftAt)))
      .orderBy(asc(members.joinedAt));
    const activeIds = new Set(active.map((m) => m.userId));

    if (data.subjectId === user.id) throw new AppError("invalid", "Choose a friend from your group.");
    if (data.subjectId && !activeIds.has(data.subjectId)) {
      throw new AppError("invalid", "The person this call is about must be in the group.");
    }
    if (data.subjectId && (await hasBlocked(tx, data.subjectId, user.id))) {
      throw new AppError("forbidden", "You can't make calls about this person.");
    }

    let options: CallOption[];
    if (data.kind === "yes_no") options = YES_NO;
    else if (data.kind === "member") {
      // "Who will…?": every current member except the subject. Names are looked up when shown.
      options = active.filter((m) => m.userId !== data.subjectId).map((m) => ({ key: m.userId, label: "" }));
      if (options.length < 2 && !opts.fewOptions) throw new AppError("invalid", "A 'who' call needs at least two people to choose from.");
    } else {
      options = (data.options ?? []).map((label, i) => ({ key: `o${i + 1}`, label }));
    }

    await hit(tx, LIMITS.createCall, user.id, now);
    // Calls that close within 3 hours don't get a separate "closing soon" reminder.
    const skipReminder = data.lockAt.getTime() - now.getTime() < 3 * 3600_000;
    const [call] = await tx
      .insert(calls)
      .values({
        groupId,
        authorId: user.id,
        subjectId: data.subjectId ?? null,
        subjectPlaceId,
        text: data.text,
        kind: data.kind,
        options,
        lockAt: data.lockAt,
        eventAt: data.eventAt,
        list: opts.list ?? null,
        listPosition: opts.listPosition ?? null,
        remindedAt: skipReminder ? now : null,
        // First job: the "picks close soon" reminder, or lock if there's none.
        nextActionAt: skipReminder ? data.lockAt : new Date(data.lockAt.getTime() - REMINDER_BEFORE_LOCK_MS),
        createdAt: now,
      })
      .returning({ id: calls.id });
    const others = opts.quiet ? [] : await groupMemberIds(tx, groupId, [user.id, data.subjectId]);
    await emit(tx, { type: "call_created", groupId, callId: call.id, actorId: user.id, userIds: others, now });
    if (data.subjectId) {
      await emit(tx, { type: "about_you", groupId, callId: call.id, actorId: user.id, userIds: [data.subjectId], now });
    }
    return call.id;
  }
}

/** Loads a call the user can act on, locked for update. Non-members get "not found". */
export async function callForUpdate(tx: Tx, user: User, callId: string) {
  if (!z.uuid().safeParse(callId).success) throw notFound("Call");
  const [call] = await tx.select().from(calls).where(eq(calls.id, callId)).for("update");
  if (!call) throw notFound("Call");
  await requireMember(tx, user, call.groupId);
  // A saved URL or stale form cannot restore access after switching names.
  if (isPreviousSubject(call, user.id)) throw notFound("Call");
  return call;
}

/** Makes or changes your pick. Allowed until picks close. */
export async function pick(db: Db, user: User, callId: string, optionKey: string, now = new Date()) {
  await db.transaction(async (tx) => {
    if (!z.uuid().safeParse(callId).success) throw notFound("Call");
    // Serialize with a name correction. Both lock membership before touching calls.
    // A failed pick rolls this back. Taking a pick back never clears the flag.
    const group = tx.select({ id: calls.groupId }).from(calls).where(eq(calls.id, callId));
    await tx.update(members).set({ hasAnswered: true }).where(and(eq(members.groupId, group),
      eq(members.userId, user.id), isNull(members.leftAt), eq(members.hasAnswered, false)));
    const call = await callForUpdate(tx, user, callId);
    const v = callVisibility(call, { userId: user.id, isMember: true }, now);
    if (!v.canPick) {
      if (call.subjectId === user.id) throw new AppError("forbidden", "This call is about you, so you can't pick.");
      if (call.status !== "active") throw new AppError("conflict", "This call is no longer open.");
      throw new AppError("conflict", "Picks are closed for this call.");
    }
    if (!call.options.some((o) => o.key === optionKey)) throw new AppError("invalid", "That isn't one of the options.");
    await tx
      .insert(picks)
      .values({ callId, userId: user.id, optionKey, updatedAt: now })
      .onConflictDoUpdate({ target: [picks.callId, picks.userId], set: { optionKey, updatedAt: now } });
  });
}

/** Takes your pick back. Allowed until picks close. */
export async function unpick(db: Db, user: User, callId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const call = await callForUpdate(tx, user, callId);
    if (!callVisibility(call, { userId: user.id, isMember: true }, now).canPick) {
      throw new AppError("conflict", "Picks are closed for this call.");
    }
    await tx.delete(picks).where(and(eq(picks.callId, callId), eq(picks.userId, user.id)));
  });
}

/**
 * Cancels a call before picks close. Only its author or the group admin can. Calls can't be edited:
 * changing the wording after people picked would be unfair, so the fix is to cancel and make a new one.
 */
export async function cancelCall(db: Db, user: User, callId: string, now = new Date()) {
  await db.transaction(async (tx) => {
    const call = await callForUpdate(tx, user, callId);
    const me = await requireMember(tx, user, call.groupId);
    if (call.authorId !== user.id && me.role !== "admin") {
      throw new AppError("forbidden", "Only the person who made this call, or the admin, can cancel it.");
    }
    if (call.status !== "active") throw new AppError("conflict", "This call is no longer open.");
    if (isLocked(call, now)) throw new AppError("conflict", "Picks have closed; this call will be settled instead.");
    await tx.update(calls).set({ status: "cancelled", nextActionAt: null }).where(eq(calls.id, callId));
  });
}
