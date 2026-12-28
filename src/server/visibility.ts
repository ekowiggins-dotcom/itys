/**
 * THE one place that decides who may see what about a call. Every surface that shows call data
 * (group page, share links, notifications, widgets) must build its output from this.
 * The rules are tested as a table in tests/visibility.test.ts: a leak fix is a new row there.
 */
import { and, eq, isNull } from "drizzle-orm";
import { invitePlaces, type CallStatus } from "./db/schema";
import type { Db, Tx } from "./db/types";

/** A reserved name still counts while waiting for space. A reset reopens the place. */
export async function hasPendingInvites(db: Db | Tx, groupId: string) {
  const [place] = await db.select({ id: invitePlaces.id }).from(invitePlaces)
    .where(and(eq(invitePlaces.groupId, groupId), isNull(invitePlaces.claimedAt))).limit(1);
  return !!place;
}

export type CallSubjects = {
  subjectId: string | null;
  previousSubjectIds?: readonly string[];
};

/** The current friend gets a private card. Past holders of the name get no card or data. */
export function isPreviousSubject(call: CallSubjects, userId: string) {
  return userId !== call.subjectId && !!call.previousSubjectIds?.includes(userId);
}

export function isProtectedSubject(call: CallSubjects, userId: string) {
  return userId === call.subjectId || isPreviousSubject(call, userId);
}

export type CallState = CallSubjects & {
  allPicked?: boolean;
  pendingInvites?: boolean;
  lockAt: Date;
  status: CallStatus;
  subjectPlaceId?: string | null;
  namedInvites?: boolean;
  /** Needed for sharing rules on "who" calls; optional elsewhere. */
  kind?: "yes_no" | "choice" | "member";
  result?: string | null;
  /** Hidden (under review) and removed calls are shown to nobody; reviewers use the review queue. */
  moderation: "visible" | "hidden" | "removed";
};

export type Viewer = {
  userId: string | null;
  /** Active member of the call's group. */
  isMember: boolean;
};

export type CallVisibility = {
  /** Only the existence of a call about you, with a one-tap hide action. */
  canSeePlaceholder: boolean;
  /** The call's text and options. */
  canSeeCall: boolean;
  /** How many people have picked ("4 of 6 picked"), never which answers. */
  canSeePickCount: boolean;
  /** Your own pick. */
  canSeeOwnPick: boolean;
  /** How the group split across answers. Requires a complete invite list and either all eligible picks or the deadline. */
  canSeeSplit: boolean;
  /** How a dispute vote went. Only once the vote is over, so nobody votes with the crowd. */
  canSeeVoteTally: boolean;
  /** Whether this viewer may pick or change their pick right now. */
  canPick: boolean;
  /** A public result or invite must never expose a tagged question. */
  canShare: boolean;
  canInvite: boolean;
};

export function isLocked(call: Pick<CallState, "lockAt">, now: Date) {
  return now.getTime() >= call.lockAt.getTime();
}

/** Calls that are still in play or settled show their split after lock; cancelled and void ones don't. */
const LIVE: CallStatus[] = ["active", "proposed", "disputed", "settled"];

function sharerIsAllowed(call: CallState, userId: string) {
  if (call.pendingInvites || call.subjectId || call.subjectPlaceId || call.previousSubjectIds?.length) return false;
  if (call.kind === "member") return call.result === userId;
  return true;
}

/** What a public share link may show: only a settled, visible call. Names of who picked what are never shown. */
export function publicShareAllowed(call: CallState & { sharedBy: string; sharerIsMember: boolean }) {
  return (
    call.moderation === "visible" &&
    call.status === "settled" &&
    call.sharerIsMember &&
    sharerIsAllowed(call, call.sharedBy)
  );
}

/**
 * What someone outside the group sees through a call invite: the call, its options and who has picked (never
 * what). Only while picks are open, the call is visible and the member who shared it is still in the group.
 */
export function callInviteAllowed(call: CallState & { sharedBy: string; sharerIsMember: boolean }, now: Date) {
  return !call.namedInvites && call.sharerIsMember && listPreviewAllowed(call, now);
}

/** List previews on group invites follow the same rules as individual invites. */
export function listPreviewAllowed(call: CallState, now: Date) {
  return call.moderation === "visible" && call.status === "active" && !isLocked(call, now) && !call.subjectId && !call.subjectPlaceId && !call.previousSubjectIds?.length;
}

export function callVisibility(call: CallState, viewer: Viewer, now: Date): CallVisibility {
  const { userId } = viewer;
  const visible = viewer.isMember && userId !== null && call.moderation === "visible";
  const locked = isLocked(call, now);
  const isSubject = visible && userId === call.subjectId;
  const member = visible && !isProtectedSubject(call, userId);
  const final = call.status === "settled" || call.status === "void";

  return {
    canSeePlaceholder: isSubject && call.status !== "cancelled",
    canSeeCall: member,
    canSeePickCount: member && call.status !== "cancelled",
    canSeeOwnPick: member,
    canSeeSplit: member && !call.pendingInvites && LIVE.includes(call.status) && (locked || call.status === "settled" || !!call.allPicked),
    canSeeVoteTally: member && !call.pendingInvites && final,
    canPick: member && call.status === "active" && !locked,
    canShare: member && call.status === "settled" && sharerIsAllowed(call, userId),
    canInvite: member && !call.namedInvites && listPreviewAllowed(call, now),
  };
}
