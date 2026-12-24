"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { friendDraftAction } from "../../actions";
import { FriendSelect, type Friend } from "../FriendQuestion";

/** One listener for the group, even if the creator has several private drafts. */
export function RefreshFriends() {
  const router = useRouter();
  useEffect(() => {
    const check = () => { if (!document.hidden) router.refresh(); };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [router]);
  return null;
}

export function PrivateDraft({ groupId, id, text, friends, cutoff, expired }: {
  groupId: string; id: string; text: string; friends: Friend[]; cutoff: string; expired: boolean;
}) {
  const [state, action, pending] = useActionState(friendDraftAction, undefined);
  const [subject, setSubject] = useState("");
  const [checking, startRefresh] = useTransition();
  const router = useRouter();
  const selected = friends.some((f) => f.userId === subject) ? subject : "";
  return (
    <form action={action} className="card private-draft">
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="draftId" value={id} />
      <input type="hidden" name="subjectId" value={selected} />
      <strong className="small">Private draft · Only you can see this</strong>
      <h3>{text}</h3>
      {expired ? <p className="muted small">Too late to post. Picks need to stay open for at least an hour.</p> : (
        <>
          {friends.length > 0 ? (
            <>
              <FriendSelect friends={friends} value={selected} onChange={setSubject} />
              <p className="small muted">They’ll see a blurred card. They can’t answer or see the question, votes or result.</p>
              <button name="op" value="post" disabled={pending || !selected}>Post question</button>
            </>
          ) : (
            <>
              <p>Invite your friend. Once they join, select their name here to post.</p>
              <button type="button" className="secondary" disabled={checking} onClick={() => startRefresh(() => router.refresh())}>
                {checking ? "Checking…" : "Check who joined"}
              </button>
            </>
          )}
          <p className="small muted">Post by {cutoff} to give everyone an hour to vote.</p>
        </>
      )}
      <button className="link" name="op" value="discard" formNoValidate disabled={pending}
        onClick={(e) => { if (!confirm("Discard this private draft?")) e.preventDefault(); }}>Discard draft</button>
      {state?.error && <p role="alert" className="error">{state.error}</p>}
    </form>
  );
}
