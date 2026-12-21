/**
 * The first-run path: someone new (usually from an ad, alone) makes their first call, and the group is made for it
 * in the same step. Nothing new to learn: the first call is the tutorial, and sharing it is the invite.
 */
import type { User } from "./auth";
import { createCall, validateNewCall, type NewCall } from "./calls";
import type { Db } from "./db/types";
import { AppError } from "./errors";
import { createGroup } from "./groups";

export type FirstCall = {
  groupName: string;
  timeZone: string;
  color?: string;
  call: NewCall;
};

/** Makes a group with the user as admin and posts their first call in it. Returns both ids. */
export async function startWithFirstCall(db: Db, user: User, input: FirstCall, now = new Date()) {
  if (!user.name) throw new AppError("invalid", "Pick a name first.");
  // Check the call before making the group, so a typo doesn't leave an empty group behind.
  validateNewCall(input.call, now);
  const groupId = await createGroup(db, user, { name: input.groupName, timeZone: input.timeZone, displayName: user.name, color: input.color }, now);
  const callId = await createCall(db, user, groupId, input.call, now);
  return { groupId, callId };
}
