import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth";
import { callForUpdate } from "./calls";
import { checkCallText } from "./content-filter";
import { comments } from "./db/schema";
import type { Db } from "./db/types";
import { AppError, notFound } from "./errors";
import { blockedIds } from "./moderation";
import { hit, LIMITS } from "./rate-limit";
import { callVisibility } from "./visibility";

export type CommentChange = { op: "comment"; body: string } | { op: "deleteComment" | "reportComment"; id: string };

export async function changeComment(db: Db, user: User, callId: string, change: CommentChange, now = new Date()) {
  return db.transaction(async (tx) => {
    const call = await callForUpdate(tx, user, callId);
    const blocked = await blockedIds(tx, user.id);
    if (!callVisibility(call, { userId: user.id, isMember: true }, now).canSeeCall ||
        call.status === "cancelled" || (call.authorId && blocked.has(call.authorId) && call.settlerId !== user.id)) {
      throw notFound("Call");
    }
    if (change.op === "comment") {
      const body = change.body.trim();
      if (!body || body.length > 240 || !/[^\s\p{Cf}\p{Cc}]/u.test(body)) {
        throw new AppError("invalid", "Write a comment of up to 240 characters.");
      }
      checkCallText(body);
      await hit(tx, LIMITS.comment, user.id, now);
      await tx.insert(comments).values({ callId, authorId: user.id, body, createdAt: now });
    } else {
      if (!z.uuid().safeParse(change.id).success) throw notFound("Comment");
      const where = and(eq(comments.id, change.id), eq(comments.callId, callId), isNull(comments.reportedAt));
      const [row] = await tx.select({ author: comments.authorId }).from(comments).where(where);
      if (!row || blocked.has(row.author) || (row.author === user.id) !== (change.op === "deleteComment")) {
        throw notFound("Comment");
      }
      if (change.op === "deleteComment") await tx.delete(comments).where(where);
      else await tx.update(comments).set({ reportedAt: now }).where(where);
    }
    return call.groupId;
  });
}
