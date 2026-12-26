import Link from "next/link";
import { redirect } from "next/navigation";
import { cancelRequestAction, createGroupAction } from "../actions";
import { ActionForm, Submit, TimeZoneInput } from "../ui";
import { getDb } from "@/server/db";
import { RequestRefresh } from "./RequestRefresh";
import { myJoinRequests, myNameResets } from "@/server/invite-places";
import { myGroups, pendingApprovals } from "@/server/groups";
import { GROUP_COLOR_KEYS, GROUP_COLORS, groupColorKey, initials } from "@/lib/faces";
import { newYearSeason } from "@/lib/season";
import { requireUser } from "@/server/session";
import { JoinWithInvite } from "../components/PasteInvite";
import { FirstCall } from "./FirstCall";

export default async function Groups({ searchParams }: PageProps<"/groups">) {
  const user = await requireUser("/groups");
  const db = await getDb();
  const { waiting, create } = await searchParams;
  if (create === "1") return <FirstCall returning owner={user.name ?? ""} season={newYearSeason(new Date())} />;
  // Read requests first so an approval between queries can never leave a waiting friend with neither a request nor a group.
  const [submitted, approvals, retries] = await Promise.all([myJoinRequests(db, user), pendingApprovals(db, user), myNameResets(db, user)]);
  const list = await myGroups(db, user);
  const joined = new Set(list.map((group) => group.id));
  const requests = submitted.filter((request) => !joined.has(request.groupId));
  if (typeof waiting === "string" && joined.has(waiting)) redirect(`/groups/${waiting}`);
  const resets = retries.filter((r) => !joined.has(r.groupId) && !requests.some((q) => q.groupId === r.groupId && !q.declined));
  if (list.length === 0 && !requests.length && !resets.length) return <FirstCall owner={user.name ?? ""} season={newYearSeason(new Date())} />;
  return (
    <>
      <h1>Your groups</h1>
      <div className="stack group-actions">
        {!(waiting && requests.length) && <Link className="btn" href="/groups?create=1">Create a group</Link>}
        <JoinWithInvite />
      </div>
      {resets.map((r) => (
        <section className="card stack join-wait" key={r.groupId}>
          <h2>{r.group}</h2>
          <p>Choose your name again to get back into the group.</p>
          <Link className="btn" href={`/join/${r.token}`}>Choose your name again</Link>
        </section>
      ))}
      {requests.map((r) => (
        <section className="card stack join-wait" key={r.id}>
          <span className="request-person"><span aria-hidden="true">{r.icon}</span> {r.name} · {r.group}</span>
          <h2>{r.declined ? "Request declined" : r.readyAt
            ? "This group is full. Any current member can unlock it with Who’ll Pro."
            : `Waiting for ${r.admin ?? "the group admin"} to approve you`}</h2>
          <p className="small muted">{r.declined
            ? "Your request wasn’t approved. Check with the host, then open the group link to try again."
            : r.readyAt
              ? `We’ve let ${r.admin ?? "the host"} know. You’ll join automatically when there’s room.`
              : "You can leave this screen. Your group will appear here once you’re in."}</p>
          <ActionForm action={cancelRequestAction} className="row">
            <input type="hidden" name="requestId" value={r.id} />
            <button type="submit" className="link">{r.declined ? "Dismiss" : r.readyAt ? "Leave waiting list" : "Cancel request"}</button>
          </ActionForm>
        </section>
      ))}
      {requests.some((r) => !r.declined) && <RequestRefresh waiting />}
      {approvals.map((a) => (
        <Link key={a.groupId} className="card banner" href={`/groups/${a.groupId}/group`}>
          {a.name} · {a.total} {a.total === 1 ? "join request" : "join requests"} →
        </Link>
      ))}
      {list.map((g) => (
        <Link key={g.id} href={`/groups/${g.id}`} className="card group">
          <span
            className="avatar"
            style={{ "--size": "44px", background: GROUP_COLORS[groupColorKey(g.color, g.id)] } as React.CSSProperties}
            aria-hidden="true"
          >
            {initials(g.name)}
          </span>
          <span>
            <strong className="display">{g.name}</strong>
            <span className="muted small" style={{ display: "block" }}>
              {g.memberCount} {g.memberCount === 1 ? "person" : "people"}
              {g.role === "admin" ? " · you're the admin" : ""}
            </span>
          </span>
        </Link>
      ))}

      {waiting && requests.length > 0 ? (
        <Link className="btn secondary" href="/groups">Back to groups</Link>
      ) : (
        <details className="empty-group">
          <summary>Create a group without questions</summary>
          <div className="card">
            <ActionForm action={createGroupAction}>
              <TimeZoneInput />
              <label htmlFor="name">Group name</label>
              <input id="name" type="text" name="name" required minLength={2} maxLength={40} placeholder="Flat 4B" />
              <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
                  Colour
                </legend>
                <div className="colors">
                  {GROUP_COLOR_KEYS.map((k, i) => (
                    <label key={k} title={k}>
                      <input type="radio" name="color" value={k} defaultChecked={i === 0} aria-label={k} />
                      <span className="dot" style={{ background: GROUP_COLORS[k] }} />
                    </label>
                  ))}
                </div>
              </fieldset>
              <label htmlFor="displayName">Your name in this group</label>
              <input id="displayName" type="text" name="displayName" defaultValue={user.name ?? ""} required maxLength={30} />
              <Submit>Create group</Submit>
            </ActionForm>
          </div>
        </details>
      )}
    </>
  );
}
