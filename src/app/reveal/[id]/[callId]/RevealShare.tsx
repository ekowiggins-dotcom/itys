"use client";

import { useActionState } from "react";
import { callAction } from "../../../actions";
import { ShareLink } from "../../../ui";

export function RevealShare({ callId, groupId, text }: { callId: string; groupId: string; text: string }) {
  const [state, action, pending] = useActionState(callAction, undefined);
  return <>
    <form action={action}>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="callId" value={callId} />
      <button name="op" value="share" disabled={pending}>Share result</button>
    </form>
    {state?.shareUrl && <ShareLink url={state.shareUrl} text={text} />}
    {state?.error && <p role="alert">{state.error}</p>}
  </>;
}
