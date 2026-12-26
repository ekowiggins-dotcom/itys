import Link from "next/link";
import { addInviteNameAction, resetInviteAction, reviewRequestAction } from "../../../actions";
import { ActionForm, CopyButton, Submit } from "../../../ui";
import { InviteShare } from "../InviteShare";
import { RequestRefresh } from "../../RequestRefresh";
import type { adminInvites, adminJoinRequests } from "@/server/groups";

export function GroupLink({ url, message, next }: { url: string; message: string; next?: string }) {
  return (
    <div className="stack group-link">
      <p className="invite" aria-label="Group invite link">{url}</p>
      <div className="row">
        <a className="btn whatsapp" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">WhatsApp</a>
        <CopyButton text={url} />
      </div>
      {next && <Link className="btn invite-next" href={next}>Go to questions →</Link>}
    </div>
  );
}

export function NamedInvites({ groupId, groupName, url, places, requests, inviting }: {
  inviting: boolean;
  groupId: string; groupName: string; url: string;
  places: Awaited<ReturnType<typeof adminInvites>>;
  requests: Awaited<ReturnType<typeof adminJoinRequests>>;
}) {
  const message = `Join ${groupName} on Who’ll. Tap your name to join. If it’s missing, add it and I’ll approve you. ${url}`;
  return (
    <section className="card named-invites stack">
      <h2>{inviting ? "Your group is ready!" : "Invite your friends"}</h2>
      <p className="small muted">Share this link only with friends. They tap their name to join. You approve new names.</p>
      <GroupLink url={url} message={message} next={inviting ? `/groups/${groupId}` : undefined} />
      <div className="name-line">
        <h3>Join requests <span className="count neutral">{requests.length}</span></h3>
        <RequestRefresh />
      </div>
      {!requests.length && <p className="small muted">No new names to approve.</p>}
      {requests.length > 0 && (
        <p className="small muted">Only approve people you recognize. If you’re unsure, ask which icon they see on their waiting screen.</p>
      )}
      {requests.map((r) => {
        const conflict = requests.some((other) => other.id !== r.id && other.name.toLowerCase() === r.name.toLowerCase());
        const match = r.name.toLowerCase() === r.profile?.toLowerCase();
        return (
          <article className="name-request" key={r.id}>
            <div className="request-person">
              <span aria-hidden="true">{r.icon}</span>
              <div><strong>{r.profile ?? "Who’ll user"}</strong><p className="small">Wants to join as <b>{r.name}</b></p></div>
            </div>
            {conflict ? <p className="small draft-note">More than one request for {r.name}. Approving one declines the others.</p>
              : !match && <p className="small draft-note">The profile name is different. Check with your friend first.</p>}
            <ActionForm action={reviewRequestAction} className="row">
              <input type="hidden" name="groupId" value={groupId} />
              <input type="hidden" name="requestId" value={r.id} />
              <button type="submit" name="decision" value="approve">Approve</button>
              <button type="submit" name="decision" value="decline" className="secondary">Decline</button>
            </ActionForm>
          </article>
        );
      })}
      {!!places.length && <details>
        <summary>Personal links ({places.length})</summary>
        <p className="small muted">A personal link lets a friend join under one name only.</p>
        {places.map((p) => p.token && (
          <details key={p.token} className="personal-invite">
            <summary><strong>{p.name}</strong><span className="small muted">Share link</span></summary>
            <InviteShare url={new URL(`/join/${p.token}`, url).href} groupName={groupName} />
          </details>
        ))}
      </details>}
      <details>
        <summary>Add another name</summary>
        <ActionForm action={addInviteNameAction}>
          <input type="hidden" name="groupId" value={groupId} />
          <input type="text" aria-label="Friend’s name" name="friendName" required maxLength={30} placeholder="Friend’s name" />
          <Submit variant="secondary">Add name</Submit>
        </ActionForm>
      </details>
      <details>
        <summary>Replace invite links</summary>
        <p className="small muted">All old links and pending requests will stop working. Friends who already joined stay in the group.</p>
        <ActionForm action={resetInviteAction}>
          <input type="hidden" name="groupId" value={groupId} />
          <Submit variant="secondary">Replace all invites</Submit>
        </ActionForm>
      </details>
    </section>
  );
}
