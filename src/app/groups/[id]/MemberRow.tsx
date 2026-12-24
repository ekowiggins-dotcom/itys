"use client";

import { useActionState } from "react";
import { memberAction } from "../../actions";
import { Avatar } from "../../components/Avatar";

type Props = {
  groupId: string;
  userId: string;
  name: string;
  isMe: boolean;
  isAdmin: boolean;
  /** Whether the viewer is the group admin. */
  viewerIsAdmin: boolean;
  blocked: boolean;
  color?: string;
  selection?: { profile: string | null; ref: string };
};

export function MemberRow({ groupId, userId, name, isMe, isAdmin, viewerIsAdmin, blocked, color, selection }: Props) {
  const [state, action, pending] = useActionState(memberAction, undefined);
  return (
    <li className={selection ? "selected-member" : undefined}>
      <span className="person-line">
        <Avatar name={name} color={color} size={36} me={isMe} />
        <span>
          {name}
          {isMe ? " (you)" : ""}
          {selection?.profile && selection.profile !== name && (
            <small className="muted member-profile">Profile · {selection.profile}</small>
          )}
        </span>
        {isAdmin && <span className="tag">admin</span>}
        {blocked && <span className="tag">blocked</span>}
        {state?.error && <span className="error small"> {state.error}</span>}
      </span>
      {!isMe && (
        <form action={action} className="row">
          <input type="hidden" name="groupId" value={groupId} />
          <input type="hidden" name="userId" value={userId} />
          {viewerIsAdmin && selection && (
            <>
              <input type="hidden" name="claim" value={selection.ref} />
              <button type="submit" name="op" value="reset-name" className="link" disabled={pending}
                aria-label={`Reset name for ${name}`}
                onClick={(event) => {
                  if (!confirm(`Release “${name}” for someone else? ${selection.profile || "This friend"} will need to choose again. Everyone else stays in the group and keeps their picks.`)) event.preventDefault();
                }}>Reset name</button>
            </>
          )}
          <button type="submit" name="op" value={blocked ? "unblock" : "block"} className="link" disabled={pending}>
            {blocked ? "Unblock" : "Block"}
          </button>
          {viewerIsAdmin && (
            <button
              type="submit"
              name="op"
              value="remove"
              className="link danger-link"
              disabled={pending}
              onClick={(e) => {
                if (!confirm(`Remove ${name} from the group? They won't be able to rejoin unless you let them back.`)) e.preventDefault();
              }}
            >
              Remove
            </button>
          )}
        </form>
      )}
    </li>
  );
}

export function RemovedRow({ groupId, userId, name }: { groupId: string; userId: string; name: string }) {
  const [state, action, pending] = useActionState(memberAction, undefined);
  return (
    <li>
      <span>
        {name}
        {state?.error && <span className="error small"> {state.error}</span>}
      </span>
      <form action={action}>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="userId" value={userId} />
        <button type="submit" name="op" value="allow" className="link" disabled={pending}>
          Let back in
        </button>
      </form>
    </li>
  );
}
