import { RequestRefresh } from "../../RequestRefresh";
import { leaveGroupAction, resetInviteAction, reviewRequestAction } from "../../../actions";
import { ActionForm, Submit } from "../../../ui";
import { loadGroup } from "../data";
import { adminInvites, adminJoinRequests, adminSelections } from "@/server/groups";
import Link from "next/link";
import { SetupSteps } from "../../SetupSteps";
import { GroupLink, NamedInvites } from "./NamedInvites";
import { InviteShare } from "../InviteShare";
import { PlanNotice } from "../PlanNotice";
import { MemberRow, RemovedRow } from "../MemberRow";
import { getDb } from "@/server/db";
import { blockedIds, removedMembers } from "@/server/moderation";
import { appOrigin } from "@/server/session";

/** The Group tab: people, inviting, and leaving. */
export default async function GroupTab({ params, searchParams }: PageProps<"/groups/[id]/group">) {
  const { id } = await params;
  const { user, group } = await loadGroup(id);
  const db = await getDb();
  const blocked = await blockedIds(db, user.id);
  const removed = await removedMembers(db, user, id);
  const inviteLink = group.inviteToken ? `${await appOrigin()}/join/${group.inviteToken}` : null;
  const isAdmin = group.me.role === "admin";
  const requests = isAdmin ? await adminJoinRequests(db, user, id) : [];
  const waiting = requests.filter(r => r.readyAt);
  const canUpgrade = group.plan.enforced && !group.plan.hasPro && !group.plan.canAddMember;
  const inviting = isAdmin && (await searchParams).invite === "1";
  const selections = isAdmin && group.namedInvites ? await adminSelections(db, user, id) : {};

  return (
    <>
      {(!waiting.length || !canUpgrade) && <PlanNotice plan={group.plan} place="group" />}
      {waiting.length > 0 && (
        <section className="card stack join-wait">
          <h2>{waiting.length === 1 ? `${waiting[0].name} is waiting to join ${group.name}.` : `${waiting.length} friends are waiting to join ${group.name}.`}</h2>
          {canUpgrade ? (
            <>
              <p>Anyone in this group can unlock more places with Who’ll Pro. {waiting.length === 1 ? waiting[0].name : "Your friends"} will join automatically when there’s room.</p>
              <Link className="btn" href="/settings/subscription">Unlock group with Who’ll Pro</Link>
            </>
          ) : <p>Friends join automatically as places open up.</p>}
          {waiting.map(r => (
            <ActionForm key={r.id} action={reviewRequestAction} className="row">
              <input type="hidden" name="groupId" value={id} />
              <input type="hidden" name="requestId" value={r.id} />
              <strong>{r.name}</strong>
              <button className="link" type="submit" name="decision" value="decline"
                aria-label={`Remove ${r.name} from waiting list`}>Remove</button>
            </ActionForm>
          ))}
        </section>
      )}
      {!isAdmin && canUpgrade && <RequestRefresh silent />}
      {isAdmin && !group.namedInvites && (!group.plan.canAddMember || waiting.length > 0) && <RequestRefresh />}
      {inviting && <SetupSteps step={3} />}
      {inviteLink && group.namedInvites && (
        <NamedInvites groupId={id} groupName={group.name} url={inviteLink} places={await adminInvites(db, user, id)} requests={requests.filter(r => !r.readyAt)} />
      )}
      {inviteLink && !group.namedInvites && (
        <section className="card invite-card">
          <h2>Invite friends</h2>
          <p className="muted small">Anyone with the link can join. Make a new link to stop the old one working.</p>
          {inviting ? <GroupLink url={inviteLink} message={`Join ${group.name} on Who’ll and make your picks. ${inviteLink}`} />
            : <InviteShare url={inviteLink} groupName={group.name} />}
          <ActionForm action={resetInviteAction} className="row">
            <input type="hidden" name="groupId" value={group.id} />
            <Submit variant="secondary">Make a new link</Submit>
          </ActionForm>
        </section>
      )}

      {inviting && <Link className="btn secondary" href={`/groups/${id}`}>Go to questions →</Link>}
      <h2 className="section-title">
        People{" "}
        <span className="count neutral">
          {group.members.length}
          {group.plan.enforced ? ` of ${Math.max(group.plan.limit, group.members.length)}` : ""}
        </span>
      </h2>
      <div className="card">
        {group.mySelection === "locked" && <p className="small muted">You’ve answered as <strong>{group.me.displayName}</strong>. To change your name, ask the group admin to reset it.</p>}
        {Object.keys(selections).length > 0 && <p className="small muted">Wrong name? Reset just that friend. They can choose again in Groups or reopen the same link.</p>}
        <ul className="list">
          {group.members.map((m) => (
            <MemberRow
              key={m.userId}
              groupId={group.id}
              userId={m.userId}
              name={m.displayName}
              isMe={m.userId === user.id}
              isAdmin={m.role === "admin"}
              viewerIsAdmin={isAdmin}
              selection={selections[m.userId]}
              blocked={blocked.has(m.userId)}
              color={group.faces[m.userId]}
            />
          ))}
        </ul>
        <p className="muted small">Blocking hides someone&apos;s calls from you and stops them making calls about you.</p>
      </div>

      {removed.length > 0 && (
        <>
          <h2 className="section-title">Removed</h2>
          <div className="card">
            <ul className="list">
              {removed.map((m) => (
                <RemovedRow key={m.userId} groupId={group.id} userId={m.userId} name={m.name} />
              ))}
            </ul>
          </div>
        </>
      )}

      <h2 className="section-title">About</h2>
      <div className="card">
        <p className="small muted" style={{ marginTop: 0 }}>
          You&apos;re <strong>{group.me.displayName}</strong> here. Times are shown in {group.timeZone}.
        </p>
        <ActionForm action={leaveGroupAction}>
          <input type="hidden" name="groupId" value={group.id} />
          {isAdmin && group.members.length > 1 && (
            <p className="muted small">You&apos;re the admin. If you leave, the longest-standing member takes over.</p>
          )}
          <Submit variant="danger">Leave group</Submit>
        </ActionForm>
      </div>
    </>
  );
}
