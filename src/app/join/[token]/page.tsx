import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { claimInviteAction, joinGroupAction, requestToJoinAction } from "../../actions";
import { ActionForm, Submit } from "../../ui";
import { getDb } from "@/server/db";
import { AppError } from "@/server/errors";
import { invitePreview } from "@/server/groups";
import { DownloadInvite } from "../../components/DownloadInvite";
import { appOrigin, clientIp, currentUser, isAppRequest } from "@/server/session";
import { appBannerMeta } from "@/lib/app-client";

export async function generateMetadata({ params }: PageProps<"/join/[token]">): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "You’re invited to Who’ll",
    description: "Join your friends' group and make your calls. Free points, no money, just bragging rights.",
    robots: { index: false },
    // Safari's app banner: "Open" takes this invite into the app.
    other: appBannerMeta(`${await appOrigin()}/join/${token}`),
  };
}

export default async function Join({ params }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const user = await currentUser();
  let preview;
  try {
    preview = await invitePreview(await getDb(), token, await clientIp(), user);
  } catch (e) {
    if (e instanceof AppError && e.code === "rate_limited") return <p className="error">{e.message}</p>;
    throw e;
  }
  if (!preview) {
    return (
      <>
        <h1>Invite not valid</h1>
        <p className="muted">This link may have been replaced by a newer one. Ask your friend for a fresh link.</p>
      </>
    );
  }
  if (preview.alreadyMember) redirect(`/groups/${preview.groupId}`);

  if (preview.waiting) redirect(`/groups?waiting=${preview.groupId}`);
  const here = `/join/${token}`;
  const list = preview.list;
  const choices = preview.choices;
  const match = choices?.names.find((p) => p.name.toLowerCase() === user?.name?.toLowerCase());
  // Dates as whoever started the list sees them (the group's time zone).
  const pickBy = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: list?.timeZone ?? "UTC" });
  return (
    <>
      {list ? (
        <>
          <h1>
            {list.by ? `${list.by} invited you to ` : "You’re invited to "}
            {preview.name}’s {list.name} predictions
          </h1>
          <p className="muted">
            Make your picks in secret, then find out who was right.
          </p>
        </>
      ) : (
        <>
          <h1>Join {preview.name}?</h1>
          <p className="muted">
            {preview.memberCount} {preview.memberCount === 1 ? "person is" : "people are"} in this group.
          </p>
        </>
      )}
      {preview.full ? (
        <p className="error">This group is full.</p>
      ) : !user && !(await isAppRequest()) ? (
        <DownloadInvite path={here} />
      ) : !user ? (
        <Link href={`/login?next=${encodeURIComponent(here)}`}>
          <button type="button">Sign in to join</button>
        </Link>
      ) : !user.name && !choices ? (
        <Link href={`/welcome?next=${encodeURIComponent(here)}`}>
          <button type="button">Continue</button>
        </Link>
      ) : choices ? (
        <div className="card">
          {choices.rejoining ? (
            <ActionForm action={joinGroupAction}>
              <input type="hidden" name="token" value={token} />
              <Submit>{preview.needsPro ? "Join waiting list" : "Rejoin with my name"}</Submit>
            </ActionForm>
          ) : (
            <div className="stack who-joins">
              {!user.name && <p className="small muted">The name you choose here will also be your default in Who’ll.</p>}
              {choices.names.length > 0 && (
                <ActionForm action={claimInviteAction}>
                  <input type="hidden" name="token" value={token} />
                  <h2>{choices.personal ? `Invite for ${choices.names[0].name}` : "Which name is yours?"}</h2>
                  <p className="muted small">{preview.needsPro
                    ? "The group is full. Tap your name to let the host know you’re waiting. You’ll join automatically when there’s room."
                    : "Tap your name to join. You can change it until your first answer."}</p>
                  <div className="join-options">
                    {choices.names.map((p) => (
                      <button type="submit" key={p.id} name="placeId" value={p.id}
                        className={match?.id === p.id || choices.personal ? "" : "secondary"}>
                        <span>{choices.personal ? `Join as ${p.name}` : p.name}</span><span aria-hidden="true">→</span>
                      </button>
                    ))}
                  </div>
                </ActionForm>
              )}
              {!choices.personal && (
                <details open={!choices.names.length}>
                  <summary>My name isn’t listed</summary>
                  <ActionForm action={requestToJoinAction}>
                    <input type="hidden" name="token" value={token} />
                    <label htmlFor="new-name">Your name in this group</label>
                    <input type="text" name="displayName" id="new-name" defaultValue={user.name ?? ""} required maxLength={30} />
                    <p className="muted small">New names need the group admin’s approval.</p>
                    <Submit variant="secondary">Request to join</Submit>
                  </ActionForm>
                </details>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <ActionForm action={joinGroupAction}>
            <input type="hidden" name="token" value={token} />
            <label htmlFor="displayName">Your name in this group</label>
            <input id="displayName" type="text" name="displayName" defaultValue={user.name ?? ""} required maxLength={30} />
            {preview.needsPro && <p className="small muted">The group is full. We’ll notify the host and add you automatically when there’s room.</p>}
            <Submit>{preview.needsPro ? "Join waiting list" : list ? "Join and make my picks" : "Join group"}</Submit>
          </ActionForm>
        </div>
      )}
      {list && (
        <ul className="invite-list">
          {list.questions.map((q) => (
            <li key={q.text} className="card">
              <span className="chip">Pick by {pickBy.format(q.lockAt)}</span>
              <strong className="display">{q.text}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
