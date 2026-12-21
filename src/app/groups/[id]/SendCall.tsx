"use client";

import { useActionState } from "react";
import { callAction } from "../../actions";
import { ShareLink } from "../../ui";
import { inviteMessage } from "@/lib/invite-text";

/**
 * Shown while you're alone in a group (always, right after your first call): send an open call to friends.
 * They open it, pick in secret, and join the group with their pick in.
 */
export function SendCall({ groupId, callId, callText, justPosted }: { groupId: string; callId: string; callText: string; justPosted: boolean }) {
  const [state, action, pending] = useActionState(callAction, undefined);
  return (
    <div className="card send-call">
      <p>
        <strong>{justPosted ? "Your call is live 🎉" : "It’s just you so far"}</strong>
        <br />
        {justPosted ? "It needs picks. " : ""}Send it to your friends: they pick without seeing anyone else’s, and join your group.
      </p>
      <form action={action}>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="callId" value={callId} />
        <button type="submit" name="op" value="invite" disabled={pending}>
          Send to friends
        </button>
      </form>
      {state?.inviteUrl && <ShareLink url={state.inviteUrl} text={inviteMessage(callText)} note="Anyone with this link can see the call and join the group." />}
      {state?.error && (
        <p className="error" role="alert">
          {state.error}
        </p>
      )}
    </div>
  );
}
