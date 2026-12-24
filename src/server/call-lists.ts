/**
 * A list of calls posted in one go (the New Year list: "Call 2027 before it happens"). Either every call is
 * posted or none is. The group hears about it once, not once per call.
 */
import { saveFriendDraft } from "./friend-drafts";
import type { User } from "./auth";
import { insertCall, validateNewCall, type NewCall } from "./calls";
import type { Db } from "./db/types";
import { AppError } from "./errors";
import { createGroup } from "./groups";
import { MAX_LIST, MIN_LIST } from "@/lib/season";

export { MAX_LIST, MIN_LIST };

type ListItem = NewCall & { needsFriend?: boolean };

function validateList(items: ListItem[], now: Date) {
  if (items.length < MIN_LIST) throw new AppError("invalid", `Keep at least ${MIN_LIST} questions on the list.`);
  if (items.length > MAX_LIST) throw new AppError("invalid", `A list can have up to ${MAX_LIST} questions.`);
  const data = items.map((i) => {
    if (i.needsFriend && (i.subjectId || i.reservedName)) throw new AppError("invalid", "Choose one friend before posting.");
    return { ...validateNewCall(i, now), needsFriend: i.needsFriend };
  });
  const texts = new Set(data.map((d) => d.text.toLowerCase()));
  if (texts.size !== data.length) throw new AppError("invalid", "Two of the questions are the same.");
  return data;
}

/** Posts the list in a group you're in. Returns the new calls' ids, in order. */
export async function postCallList(db: Db, user: User, groupId: string, items: ListItem[], now = new Date(), list = "list") {
  const data = validateList(items, now);
  if (!/^[a-z0-9]{1,12}$/.test(list)) throw new AppError("invalid", "Unknown list.");
  return db.transaction(async (tx) => {
    const ids: string[] = [];
    // "Who'll…?" questions may start with just you: friends become answers as they join (groups.addMember).
    for (const [listPosition, d] of data.entries()) {
      if (d.needsFriend) await saveFriendDraft(tx, user, groupId, d, now, list);
      else ids.push(await insertCall(tx, user, groupId, d, now, { fewOptions: true, quiet: ids.length > 0, list, listPosition }));
    }
    return ids;
  });
}

/** First run: makes the group with the user as admin and posts the list in it. */
export async function startWithCallList(
  db: Db,
  user: User,
  input: { groupName: string; timeZone: string; items: ListItem[]; list?: string; names?: string[] },
  now = new Date(),
) {
  if (!user.name) throw new AppError("invalid", "Pick a name first.");
  // Check the questions before making the group, so a typo doesn't leave an empty group behind.
  if (input.items.some((i) => i.subjectId)) throw new AppError("invalid", "Invite your friend before tagging them.");
  validateList(input.items, now);
  const displayName = user.name;
  return db.transaction(async (tx) => {
    const groupId = await createGroup(tx, user, { name: input.groupName, timeZone: input.timeZone, displayName, names: input.names }, now);
    const callIds = await postCallList(tx, user, groupId, input.items, now, input.list);
    return { groupId, callIds };
  });
}
