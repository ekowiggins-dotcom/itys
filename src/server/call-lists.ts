/**
 * A list of calls posted in one go (the New Year list: "Call 2027 before it happens"). Either every call is
 * posted or none is. The group hears about it once, not once per call.
 */
import type { User } from "./auth";
import { insertCall, validateNewCall, type NewCall } from "./calls";
import type { Db } from "./db/types";
import { AppError } from "./errors";
import { createGroup } from "./groups";

export const MIN_LIST = 2;
export const MAX_LIST = 10;

function validateList(items: NewCall[], now: Date) {
  if (items.length < MIN_LIST) throw new AppError("invalid", `Keep at least ${MIN_LIST} questions on the list.`);
  if (items.length > MAX_LIST) throw new AppError("invalid", `A list can have up to ${MAX_LIST} questions.`);
  const data = items.map((i) => validateNewCall(i, now));
  const texts = new Set(data.map((d) => d.text.toLowerCase()));
  if (texts.size !== data.length) throw new AppError("invalid", "Two of the questions are the same.");
  return data;
}

/** Posts the list in a group you're in. Returns the new calls' ids, in order. */
export async function postCallList(db: Db, user: User, groupId: string, items: NewCall[], now = new Date(), list = "list") {
  const data = validateList(items, now);
  if (!/^[a-z0-9]{1,12}$/.test(list)) throw new AppError("invalid", "Unknown list.");
  return db.transaction(async (tx) => {
    const ids: string[] = [];
    // "Who'll…?" questions may start with just you: friends become answers as they join (groups.addMember).
    for (const [i, d] of data.entries()) ids.push(await insertCall(tx, user, groupId, d, now, { fewOptions: true, quiet: i > 0, list }));
    return ids;
  });
}

/** First run: makes the group with the user as admin and posts the list in it. */
export async function startWithCallList(
  db: Db,
  user: User,
  input: { groupName: string; timeZone: string; items: NewCall[]; list?: string },
  now = new Date(),
) {
  if (!user.name) throw new AppError("invalid", "Pick a name first.");
  // Check the questions before making the group, so a typo doesn't leave an empty group behind.
  validateList(input.items, now);
  const groupId = await createGroup(db, user, { name: input.groupName, timeZone: input.timeZone, displayName: user.name }, now);
  const callIds = await postCallList(db, user, groupId, input.items, now, input.list);
  return { groupId, callIds };
}
