/**
 * Reading notifications. Text is rendered now, from current data, and only for groups the reader is still in.
 * Tagged friends receive only a generic notice. Results follow the call's visibility rules.
 */
import { and, count, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { callVisibility, isPreviousSubject } from "./visibility";
import type { User } from "./auth";
import { calls, groups, invitePlaces, joinRequests, members, notifications, scores, type NotificationType } from "./db/schema";
import type { Db } from "./db/types";

export type RenderedNotification = {
  id: string;
  type: NotificationType;
  text: string;
  pushText?: string;
  href: string;
  groupName: string;
  createdAt: Date;
  read: boolean;
  /** False once the thing it asks for can't be done any more (e.g. the call was already settled). */
  stillNeeded: boolean;
};

type RenderInput = {
  type: NotificationType;
  actor: string;
  groupName: string;
  callText: string | null;
  /** The proposed answer (result_proposed) or final answer (settled), as a label. */
  answer: string | null;
  myPoints: number | null;
};

const q = (t: string | null) => (t ? `“${t}”` : "a call");

/** Pure text for one notification. Shared by the in-app list and emails. */
export function renderText(n: RenderInput): string {
  switch (n.type) {
    case "call_created":
      return `${n.actor} made a new call: ${q(n.callText)}`;
    case "about_you":
      return "There’s a vote about you. You can’t answer or see the question or result.";
    case "lock_reminder":
      return `Picks close in 2 hours: ${q(n.callText)}`;
    case "settle_prompt":
      return `Time to settle ${q(n.callText)}. What happened?`;
    case "result_proposed":
      return `${n.actor} says ${q(n.answer)} for ${q(n.callText)}. You have 24 hours to dispute it.`;
    case "vote_needed":
      return `${n.actor} disputed the result of ${q(n.callText)}. Vote on what really happened.`;
    case "settled": {
      const pts = n.myPoints === null ? "" : n.myPoints > 0 ? ` +${n.myPoints} for you!` : "";
      return `Result for ${q(n.callText)}: ${n.answer ?? "settled"}.${pts}`;
    }
    case "called_off":
      return `${q(n.callText)} was called off. Nobody scores.`;
    case "friend_waiting":
      return `${n.actor} is waiting to join ${n.groupName}.`;
    case "member_joined":
      return `${n.actor} joined ${n.groupName}.`;
    case "review_needed":
      return `A call in ${n.groupName} was hidden after a report. Please review it.`;
    case "call_removed":
      return `Your call in ${n.groupName} was removed after a review.`;
  }
}

/** Whether a "needs you" notification still asks for something that can be done. */
function stillNeeded(type: NotificationType, c: typeof calls.$inferSelect | undefined) {
  if (type === "review_needed") return c?.moderation === "hidden";
  if (c && c.moderation !== "visible") return false;
  if (type === "settle_prompt") return c?.status === "active";
  if (type === "vote_needed") return c?.status === "disputed";
  if (type === "result_proposed") return c?.status === "proposed";
  if (type === "lock_reminder") return c?.status === "active" && Date.now() < c.lockAt.getTime();
  return c ? c.status !== "cancelled" : true;
}

export async function unreadCount(db: Db, user: User): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(notifications)
    .innerJoin(
      members,
      and(eq(members.groupId, notifications.groupId), eq(members.userId, notifications.userId), isNull(members.leftAt)),
    )
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt)));
  return row?.n ?? 0;
}

/** Marks everything up to `upTo` as read (so items that arrive while reading stay unread). */
export async function markAllRead(db: Db, user: User, upTo: Date, now = new Date()) {
  await db
    .update(notifications)
    .set({ readAt: now })
    .where(and(eq(notifications.userId, user.id), isNull(notifications.readAt), lte(notifications.createdAt, upTo)));
}

/** Renders notifications by id for one user (used for the inbox and for emails). */
export async function renderNotifications(db: Db, userId: string, rows: (typeof notifications.$inferSelect)[]) {
  if (rows.length === 0) return [];
  const groupIds = [...new Set(rows.map((r) => r.groupId))];
  const mine = await db
    .select({ groupId: members.groupId, role: members.role })
    .from(members)
    .where(and(eq(members.userId, userId), isNull(members.leftAt), inArray(members.groupId, groupIds)));
  const activeIn = new Set(mine.map((m) => m.groupId));
  const visible = rows.filter((r) => activeIn.has(r.groupId));
  if (visible.length === 0) return [];

  const groupRows = await db
    .select({ id: groups.id, name: groups.name })
    .from(groups)
    .where(inArray(groups.id, [...activeIn]));
  const groupName = new Map(groupRows.map((g) => [g.id, g.name]));
  const nameRows = await db
    .select({ groupId: members.groupId, userId: members.userId, name: members.displayName })
    .from(members)
    .where(inArray(members.groupId, [...activeIn]));
  const unclaimed = await db.select({ groupId: invitePlaces.groupId, userId: invitePlaces.id, name: invitePlaces.name })
    .from(invitePlaces).where(and(inArray(invitePlaces.groupId, [...activeIn]), isNull(invitePlaces.claimedAt)));
  nameRows.push(...unclaimed);
  const incomplete = new Set(unclaimed.map(row => row.groupId));
  const nameOf = (groupId: string, id: string | null) =>
    nameRows.find((m) => m.groupId === groupId && m.userId === id)?.name ?? "Someone";

  const callIds = [...new Set(visible.map((r) => r.callId).filter((x): x is string => !!x))];
  const callRows = callIds.length ? await db.select().from(calls).where(inArray(calls.id, callIds)) : [];
  const callOf = new Map(callRows.map((c) => [c.id, c]));
  const scoreRows = callIds.length
    ? await db
        .select({ callId: scores.callId, points: scores.points })
        .from(scores)
        .where(and(eq(scores.userId, userId), inArray(scores.callId, callIds)))
    : [];
  const pointsOf = new Map(scoreRows.map((s) => [s.callId, s.points]));

  const label = (groupId: string, c: typeof calls.$inferSelect, key: string | null) => {
    if (!key) return null;
    if (key === "void") return "called off";
    if (c.kind === "member") return nameOf(groupId, key);
    return c.options.find((o) => o.key === key)?.label ?? null;
  };

  const now = new Date();
  // Recheck queued inbox, push and email entries against the current privacy rules.
  // Pending friends are not members. Show the chosen name only to the current host while the request is live.
  const waiting = visible.flatMap((r) => r.type === "friend_waiting" && r.requestId ? [r.requestId] : []);
  const pending = waiting.length ? await db.select().from(joinRequests)
    .where(and(inArray(joinRequests.id, waiting), isNull(joinRequests.declinedAt))) : [];
  const byRequest = new Map(pending.map((r) => [r.id, r]));
  const permitted = visible.filter((r) => {
    if (incomplete.has(r.groupId) && (r.type === "settled" || r.type === "result_proposed")) return false;
    if (r.type === "friend_waiting") {
      const request = r.requestId && byRequest.get(r.requestId);
      return !!request && request.groupId === r.groupId && request.userId === r.actorId &&
        mine.some(m => m.groupId === r.groupId && m.role === "admin");
    }
    const c = r.callId ? callOf.get(r.callId) : undefined;
    return !c || !isPreviousSubject(c, userId);
  });
  return permitted.map((r): RenderedNotification => {
    const c = r.callId ? callOf.get(r.callId) : undefined;
    // Cancelled calls disappear from the group page, so their notifications show without the call's text.
    // Hidden or removed calls never show their text in notifications.
    const access = c && callVisibility(c, { userId, isMember: true }, now);
    const shownCall = c && c.status !== "cancelled" && access?.canSeeCall ? c : undefined;
    const type = access?.canSeePlaceholder ? "about_you" : r.type;
    const request = r.requestId ? byRequest.get(r.requestId) : undefined;
    const answer =
      shownCall && r.type === "result_proposed"
        ? label(r.groupId, shownCall, shownCall.proposedResult)
        : shownCall && r.type === "settled"
          ? label(r.groupId, shownCall, shownCall.result)
          : null;
    const text = request && !request.readyAt
      ? `${request.name} wants to join ${groupName.get(r.groupId)}. Review their name.`
      : renderText({
        type,
        actor: request?.name ?? nameOf(r.groupId, r.actorId),
        groupName: groupName.get(r.groupId) ?? "your group",
        callText: shownCall?.text ?? null,
        answer,
        myPoints: type === "settled" && shownCall ? (pointsOf.get(shownCall.id) ?? null) : null,
      });
    return {
      id: r.id,
      type,
      text,
      ...(request?.readyAt ? { pushText: text, text: `${text} Any member can unlock the group with Who’ll Pro.` } : {}),
      href: request ? `/groups/${r.groupId}/group` : r.type === "review_needed" ? "/review" : `/groups/${r.groupId}${c && (shownCall || access?.canSeePlaceholder) ? `#call-${c.id}` : ""}`,
      groupName: groupName.get(r.groupId) ?? "",
      createdAt: r.createdAt,
      read: !!r.readAt,
      stillNeeded: stillNeeded(r.type, c),
    };
  });
}

export async function inbox(db: Db, user: User, limit = 50) {
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
  return renderNotifications(db, user.id, rows);
}
