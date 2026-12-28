"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z, ZodError } from "zod";
import * as auth from "@/server/auth";
import { changeComment } from "@/server/comments";
import * as calls from "@/server/calls";
import * as lifecycle from "@/server/lifecycle";
import * as notifications from "@/server/notifications";
import * as moderation from "@/server/moderation";
import * as account from "@/server/account";
import * as sharing from "@/server/sharing";
import * as callInvites from "@/server/call-invites";
import * as devices from "@/server/devices";
import * as review from "@/server/review";
import * as apple from "@/server/apple";
import * as waitlist from "@/server/waitlist";
import * as subscriptions from "@/server/subscriptions";
import { cookies } from "next/headers";
import { getDb } from "@/server/db";
import { AppError } from "@/server/errors";
import * as groups from "@/server/groups";
import { cancelJoinRequest } from "@/server/invite-places";
import * as firstCall from "@/server/first-call";
import { finishFriendDraft, saveFriendDraft } from "@/server/friend-drafts";
import * as callLists from "@/server/call-lists";
import { afterSignIn } from "@/lib/invite-transfer";
import {
  appOrigin,
  clearSessionCookie,
  clientIp,
  requireUser,
  requireSessionUser,
  safeNext,
  sessionToken,
  isAppRequest,
  requireApp,
  setSessionCookie,
} from "@/server/session";

export type FormState = { error?: string; ok?: string; shareUrl?: string; inviteUrl?: string } | undefined;

const str = (f: FormData, k: string) => String(f.get(k) ?? "");

/** Turns known errors into a message for the form; anything unexpected is logged and hidden. */
function toState(e: unknown): FormState {
  if (e instanceof AppError) return { error: e.message };
  if (e instanceof ZodError) return { error: e.issues[0]?.message ?? "Check the form and try again." };
  console.error(e);
  return { error: "Something went wrong. Please try again." };
}

/**
 * App Review only (shown while REVIEW_CODE is set): the code signs straight into the demo account. Sign in with
 * Apple is the only other way in. Not limited to the app, so a reviewer always has a way in.
 */
export async function reviewLoginAction(_: FormState, form: FormData): Promise<FormState> {
  let dest: string;
  try {
    const { sessionToken, expiresAt } = await review.reviewLogin(await getDb(), str(form, "code"), await clientIp());
    await setSessionCookie(sessionToken, expiresAt);
    dest = safeNext(str(form, "next"));
  } catch (e) {
    return toState(e);
  }
  redirect(dest);
}

const APPLE_NONCE_COOKIE = "wholl_apple_nonce";

/** Step 1 of Sign in with Apple: a one-time nonce (kept in a 10-minute httpOnly cookie); returns its hash for Apple. */
export async function appleNonceAction() {
  await requireApp();
  const nonce = apple.newNonce();
  (await cookies()).set(APPLE_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return apple.nonceHash(nonce);
}

/** Step 2: Apple's answer. Checks it, signs in (or creates the account) and says where to go next. */
export async function appleSignInAction(input: { idToken: string; authorizationCode?: string; givenName?: string; next?: string }) {
  if (!(await isAppRequest())) return { error: "Sign in with the Who’ll app on your iPhone." };
  const jar = await cookies();
  const rawNonce = jar.get(APPLE_NONCE_COOKIE)?.value;
  jar.delete(APPLE_NONCE_COOKIE); // one use only
  try {
    const { sessionToken, expiresAt, user } = await apple.appleSignIn(
      await getDb(),
      { idToken: String(input.idToken), rawNonce, authorizationCode: input.authorizationCode, givenName: input.givenName },
      await clientIp(),
    );
    await setSessionCookie(sessionToken, expiresAt);
    const next = safeNext(input.next);
    revalidatePath("/", "layout");
    return { next: afterSignIn(next, user.name) };
  } catch (e) {
    return { error: toState(e)?.error ?? "Sign in with Apple didn’t work." };
  }
}

export async function setNameAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/welcome");
  try {
    await auth.setName(await getDb(), user, str(form, "name"));
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/", "layout"); // the header shows the name
  redirect(safeNext(str(form, "next")));
}

export async function logoutAction() {
  const token = await sessionToken();
  if (token) await auth.logout(await getDb(), token);
  await clearSessionCookie();
  redirect("/");
}

export async function logoutEverywhereAction() {
  const user = await requireUser("/settings");
  await auth.logoutEverywhere(await getDb(), user);
  await clearSessionCookie();
  redirect("/");
}

export async function createGroupAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/groups");
  let id: string;
  try {
    id = await groups.createGroup(await getDb(), user, {
      name: str(form, "name"),
      timeZone: str(form, "timeZone"),
      displayName: str(form, "displayName") || user.name || "",
      color: str(form, "color") || undefined,
    });
  } catch (e) {
    return toState(e);
  }
  redirect(`/groups/${id}`);
}

/** First run: makes the group and its first call together, then opens the group to send the call to friends. */
export async function firstCallAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/groups");
  let dest: string;
  try {
    const lockAt = str(form, "lockAt");
    const { groupId } = await firstCall.startWithFirstCall(await getDb(), user, {
      groupName: str(form, "groupName"),
      timeZone: str(form, "timeZone"),
      names: form.getAll("friendName").map(String),
      needsFriend: str(form, "needsFriend") === "yes",
      call: { text: str(form, "text"), kind: "yes_no", reservedName: str(form, "reservedName") || undefined, lockAt, eventAt: str(form, "eventAt") || lockAt },
    });
    dest = `/groups/${groupId}/group?invite=1`;
  } catch (e) {
    return toState(e);
  }
  redirect(dest);
}

/**
 * Posts the New Year list: in a group you're in, or (first run, no groupId) in a new group made for it.
 * Older forms omitted the answer type and always asked for a group member.
 */
export async function callListAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(groupId ? `/groups/${groupId}` : "/groups");
  let dest: string;
  try {
    let raw: unknown;
    try {
      raw = JSON.parse(str(form, "items"));
    } catch {
      raw = null;
    }
    const items = z
      .array(z.object({
        text: z.string(),
        kind: z.enum(["member", "yes_no", "choice"]).default("member"),
        options: z.array(z.string()).max(4).optional(),
        subjectId: z.uuid().optional(),
        reservedName: z.string().min(1).max(30).optional(),
        needsFriend: z.boolean().optional(),
        lockAt: z.string(),
        eventAt: z.string(),
      }))
      .parse(raw);
    const db = await getDb();
    if (groupId) {
      await callLists.postCallList(db, user, groupId, items, undefined, str(form, "list") || undefined);
      revalidatePath(`/groups/${groupId}`, "layout");
      return { ok: "List posted." };
    }
    const made = await callLists.startWithCallList(db, user, { names: form.getAll("friendName").map(String), groupName: str(form, "groupName"), timeZone: str(form, "timeZone"), items, list: str(form, "list") || undefined });
    dest = `/groups/${made.groupId}/group?invite=1`;
  } catch (e) {
    return toState(e);
  }
  redirect(dest);
}

export async function friendDraftAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}`);
  try {
    const subject = str(form, "op") === "discard" ? "discard" : z.uuid().parse(str(form, "subjectId"));
    await finishFriendDraft(await getDb(), user, groupId, str(form, "draftId"), subject);
    revalidatePath(`/groups/${groupId}`, "layout");
    return { ok: "Done." };
  } catch (e) {
    return toState(e);
  }
}

export async function claimInviteAction(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const user = await requireSessionUser(`/join/${token}`);
  let groupId: string | { waiting: string };
  try {
    groupId = await groups.claimInvite(await getDb(), user, token, str(form, "placeId"), await clientIp());
    revalidatePath("/groups");
  } catch (e) {
    return toState(e);
  }
  if (typeof groupId !== "string") redirect(`/groups?waiting=${groupId.waiting}`);
  redirect(`/groups/${groupId}`);
}

export async function requestToJoinAction(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const user = await requireSessionUser(`/join/${token}`);
  let groupId: string;
  try {
    groupId = await groups.requestToJoin(await getDb(), user, token, str(form, "displayName"), await clientIp());
    revalidatePath("/groups");
  } catch (e) {
    return toState(e);
  }
  redirect(`/groups?waiting=${groupId}`);
}

export async function cancelRequestAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/groups");
  try {
    await cancelJoinRequest(await getDb(), user, str(form, "requestId"));
    revalidatePath("/groups");
  } catch (e) {
    return toState(e);
  }
  redirect("/groups");
}

export async function reviewRequestAction(_: FormState, form: FormData): Promise<FormState> {
  const id = str(form, "groupId");
  const user = await requireUser(`/groups/${id}/group`);
  try {
    const decision = z.enum(["approve", "decline"]).parse(str(form, "decision"));
    await groups.reviewJoinRequest(await getDb(), user, id, str(form, "requestId"), decision);
    revalidatePath(`/groups/${id}`, "layout");
    revalidatePath("/groups");
    return { ok: "Request reviewed." };
  } catch (e) {
    return toState(e);
  }
}

export async function joinGroupAction(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const user = await requireUser(`/join/${token}`);
  let id: string | { waiting: string };
  try {
    id = await groups.joinGroup(await getDb(), user, token, str(form, "displayName"), await clientIp());
    revalidatePath("/groups");
  } catch (e) {
    return toState(e);
  }
  if (typeof id !== "string") redirect(`/groups?waiting=${id.waiting}`);
  redirect(`/groups/${id}`);
}

/** Joins a group through a shared call, with the pick the friend tapped on the invite page. */
export async function joinWithCallAction(_: FormState, form: FormData): Promise<FormState> {
  const token = str(form, "token");
  const user = await requireUser(`/c/${token}`);
  let id: string | { waiting: string };
  try {
    id = await callInvites.joinWithCallInvite(await getDb(), user, token, str(form, "displayName"), str(form, "option") || null, await clientIp());
    revalidatePath("/groups");
  } catch (e) {
    return toState(e);
  }
  if (typeof id !== "string") redirect(`/groups?waiting=${id.waiting}`);
  redirect(`/groups/${id}`);
}

export async function addInviteNameAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}/group`);
  try {
    await groups.addInviteName(await getDb(), user, groupId, str(form, "friendName"));
    revalidatePath(`/groups/${groupId}`, "layout");
    return { ok: "Name added to the group link." };
  } catch (e) {
    return toState(e);
  }
}

export async function resetInviteAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}`);
  try {
    await groups.resetInvite(await getDb(), user, groupId);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/groups/${groupId}`, "layout");
  return { ok: "New invite link created. The old one no longer works." };
}

export async function createCallAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}`);
  try {
    const kind = str(form, "kind") as "yes_no" | "choice" | "member";
    const input = {
      text: str(form, "text"),
      kind,
      options: kind === "choice" ? form.getAll("option").map(String) : undefined,
      subjectId: str(form, "subjectId") || undefined,
      reservedName: str(form, "reservedName") || undefined,
      lockAt: str(form, "lockAt"),
      eventAt: str(form, "eventAt") || str(form, "lockAt"),
    };
    const db = await getDb();
    if (str(form, "needsFriend") === "yes") {
      await db.transaction((tx) => saveFriendDraft(tx, user, groupId, input, new Date()));
      revalidatePath(`/groups/${groupId}`, "layout");
      return { ok: "Private draft saved." };
    }
    await calls.createCall(db, user, groupId, input);
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/groups/${groupId}`, "layout");
  return { ok: "Call posted." };
}

/** Pick, change pick, take back, or cancel. One action keeps the call card's buttons simple. */
export async function callAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const callId = str(form, "callId");
  const user = await requireUser(`/groups/${groupId}`);
  try {
    const db = await getDb();
    const op = str(form, "op");
    if (op === "comment" || op === "deleteComment" || op === "reportComment") {
      const id = await changeComment(db, user, callId, op === "comment"
        ? { op, body: str(form, "body") } : { op, id: str(form, "commentId") });
      revalidatePath(`/groups/${id}`, "layout");
      return { ok: op === "comment" ? "Posted anonymously" : op === "reportComment" ? "Reported and hidden" : "Deleted" };
    }
    if (op === "pick") await calls.pick(db, user, callId, str(form, "option"));
    else if (op === "unpick") await calls.unpick(db, user, callId);
    else if (op === "cancel") await calls.cancelCall(db, user, callId);
    else if (op === "settle") await lifecycle.proposeResult(db, user, callId, str(form, "option"));
    else if (op === "dispute") await lifecycle.disputeResult(db, user, callId, str(form, "option"));
    else if (op === "vote") await lifecycle.voteOnResult(db, user, callId, str(form, "option"));
    else if (op === "share") {
      const token = await sharing.createShareLink(db, user, callId);
      return { shareUrl: `${await appOrigin()}/r/${token}` };
    } else if (op === "invite") {
      const token = await callInvites.createCallInvite(db, user, callId);
      return { inviteUrl: `${await appOrigin()}/c/${token}` };
    } else if (op === "hide") {
      await moderation.reportCall(db, user, callId, "about_me");
      revalidatePath(`/groups/${groupId}`, "layout");
      return { ok: "Hidden. Nobody can see it while it's reviewed." };
    } else if (op === "report") {
      const reason = str(form, "reason");
      const valid = ["hurtful", "private", "spam", "other"] as const;
      const hidden = await moderation.reportCall(db, user, callId, valid.find((r) => r === reason) ?? "other");
      revalidatePath(`/groups/${groupId}`, "layout");
      return { ok: hidden ? "Thanks. The call is hidden while it's reviewed." : "Thanks. If someone else reports it too, it's hidden for review." };
    }
    else return { error: "Unknown action." };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/groups/${groupId}`, "layout");
  return undefined;
}

export async function markReadAction(upTo: string) {
  const user = await requireUser("/notifications");
  const when = new Date(upTo);
  if (Number.isNaN(when.getTime())) return;
  await notifications.markAllRead(await getDb(), user, when);
  revalidatePath("/", "layout"); // the unread count in the header
}

export async function setEmailAlertsAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/settings");
  const on = form.get("emailAlerts") === "on";
  await auth.setEmailAlerts(await getDb(), user, on);
  revalidatePath("/settings");
  return { ok: on ? "You'll get an email when something needs you." : "Emails are off. You'll still see everything in the app." };
}

export async function reviewAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/review");
  const decision = str(form, "decision") === "remove" ? "remove" : "restore";
  try {
    await moderation.reviewCall(await getDb(), user, str(form, "callId"), decision);
  } catch (e) {
    return toState(e);
  }
  revalidatePath("/review");
  return { ok: decision === "remove" ? "Removed. Nobody scores on it." : "Restored." };
}

/** Member actions on the group page: block / unblock (anyone), remove / let back (admin). */
export async function correctMyNameAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}`);
  let waiting: boolean;
  try {
    const choice = form.has("placeId") ? { placeId: str(form, "placeId") } : { name: str(form, "displayName") };
    waiting = await groups.correctMyName(await getDb(), user, groupId, str(form, "claim"), choice) === "waiting";
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/groups/${groupId}`, "layout");
  revalidatePath("/groups");
  if (waiting) redirect(`/groups?waiting=${groupId}`);
  return undefined;
}

export async function memberAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const target = str(form, "userId");
  const user = await requireUser(`/groups/${groupId}`);
  const db = await getDb();
  try {
    const op = str(form, "op");
    if (op === "block") await moderation.blockUser(db, user, target);
    else if (op === "unblock") await moderation.unblockUser(db, user, target);
    else if (op === "reset-name") {
      await groups.resetSelection(db, user, groupId, target, str(form, "claim"));
      revalidatePath("/groups");
    }
    else if (op === "remove") await moderation.removeMember(db, user, groupId, target);
    else if (op === "allow") await moderation.allowBack(db, user, groupId, target);
    else return { error: "Unknown action." };
  } catch (e) {
    return toState(e);
  }
  revalidatePath(`/groups/${groupId}`, "layout");
  revalidatePath("/settings");
  return undefined;
}

export async function deleteAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser("/settings");
  if (str(form, "confirm").trim().toLowerCase() !== "delete") return { error: 'Type "delete" to confirm.' };
  await account.deleteAccount(await getDb(), user);
  await clearSessionCookie();
  redirect("/");
}

/** The iOS app registers its push token for this session. */
export async function registerDeviceAction(deviceToken: string) {
  const user = await requireUser("/groups");
  const token = await sessionToken();
  if (!token) return;
  await devices.registerDevice(await getDb(), user, token, deviceToken);
}

/** The iOS app asks for a read-only widget token, which it stores for the home-screen widget. */
export async function widgetTokenAction() {
  const user = await requireUser("/groups");
  return devices.createWidgetToken(await getDb(), user);
}

export async function leaveGroupAction(_: FormState, form: FormData): Promise<FormState> {
  const groupId = str(form, "groupId");
  const user = await requireUser(`/groups/${groupId}`);
  try {
    await groups.leaveGroup(await getDb(), user, groupId);
  } catch (e) {
    return toState(e);
  }
  redirect("/groups");
}

/**
 * The iOS app hands over StoreKit 2 signed transactions (after a purchase, on start-up, on "Restore purchases").
 * The server verifies Apple's signature before anything counts. Returns whether Pro is on now.
 */
export async function syncSubscriptionAction(input: {
  transactions: string[];
  renewals?: string[];
  restore?: boolean;
}): Promise<{ active: boolean; error?: string }> {
  const user = await requireUser("/settings/subscription");
  try {
    const status = await subscriptions.syncFromApp(await getDb(), user, input);
    revalidatePath("/", "layout");
    return { active: status.active };
  } catch (e) {
    const state = toState(e);
    return { active: false, error: state?.error };
  }
}

export type WaitlistState = { ok?: true; error?: "badEmail" | "tooMany" | "failed" } | undefined;

/** The website's waitlist form (no sign-in needed). Errors are keys, shown in the page's language. */
export async function waitlistAction(_: WaitlistState, form: FormData): Promise<WaitlistState> {
  const opt = (k: string) => (form.get(k) == null ? null : String(form.get(k)));
  try {
    await waitlist.joinWaitlist(
      await getDb(),
      {
        email: str(form, "email"),
        locale: str(form, "locale") as "en" | "tr",
        groupSize: opt("groupSize") as waitlist.GroupSize | null,
        source: opt("source"),
        campaign: opt("campaign"),
        content: opt("content"),
        website: opt("website"),
      },
      await clientIp(),
    );
    return { ok: true };
  } catch (e) {
    if (e instanceof ZodError) return { error: "badEmail" };
    if (e instanceof AppError && e.code === "rate_limited") return { error: "tooMany" };
    console.error(e);
    return { error: "failed" };
  }
}
