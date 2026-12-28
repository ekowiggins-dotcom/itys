"use client";

import { useActionState, useState } from "react";
import { callAction } from "../../actions";
import { Sheet } from "../../components/Sheet";
import type { CallView } from "@/server/call-views";

type Props = { call: CallView; groupId: string };

function Thread({ call, groupId, close }: Props & { close: () => void }) {
  const [body, setBody] = useState("");
  const [state, action, pending] = useActionState(async (_: Awaited<ReturnType<typeof callAction>>, data: FormData) => {
    const result = await callAction(undefined, data);
    if (data.get("op") === "comment" && result?.ok) setBody("");
    return result;
  }, undefined);
  const fields = <>
    <input type="hidden" name="groupId" value={groupId} />
    <input type="hidden" name="callId" value={call.id} />
  </>;
  return <div className="thread">
    <p className="thread-question">{call.text}</p>
    <p className="muted small">Your group won’t see your name. Who’ll keeps it linked to your account for safety.</p>
    <form action={action} className="compose">
      {fields}
      <textarea name="body" rows={2} aria-label="Anonymous comment" placeholder="What’s your take?" maxLength={240}
        value={body} onChange={e => setBody(e.target.value)} required readOnly={pending} />
      <div>
        <span className="muted small">{body.length} / 240</span>
        <button disabled={pending || !body.trim()} name="op" value="comment">Post anonymously</button>
      </div>
    </form>
    {state?.error && <p role="alert">{state.error}</p>}
    {state?.ok && <p role="status" className="small">{state.ok}</p>}
    {!call.comments.length && <p className="thread-empty">No comments yet. Start the conversation.</p>}
    {call.comments.map(c => (
      <form key={c.id} action={action} className={c.mine ? "bubble own" : "bubble"}>
        {fields}
        <input type="hidden" name="commentId" value={c.id} />
        <div>
          <strong>{c.mine ? "You · anonymous" : "Anonymous"}</strong>
          <button className="link" name="op" value={c.mine ? "deleteComment" : "reportComment"} disabled={pending}
            onClick={e => { if (!window.confirm(c.mine ? "Delete your comment?" : "Report this comment and hide it for everyone?")) e.preventDefault(); }}>
            {c.mine ? "Delete" : "Report"}
          </button>
        </div>
        <p>{c.body}</p>
      </form>
    ))}
    <button type="button" className="secondary" onClick={close}>Done</button>
  </div>;
}

export function Discussion(props: Props) {
  const count = props.call.comments.length;
  return <Sheet title="Anonymous comments" trigger={open => (
    <button type="button" className={count ? "discuss has-comments" : "discuss"} onClick={open}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9l-6 4Z" />
        <path d="M7 9h10M7 13h6" />
      </svg>
      <span className="discussion-label">{count ? `${count} anonymous comment${count === 1 ? "" : "s"}` : "Comment anonymously"}
        {count > 0 && <span dir="auto">{props.call.comments[0].body}</span>}
      </span>
      <span aria-hidden="true">›</span>
    </button>
  )}>{close => <Thread {...props} close={close} />}</Sheet>;
}
