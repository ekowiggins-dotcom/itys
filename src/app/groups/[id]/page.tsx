import { RosterBanner } from "./RosterBanner";
import Link from "next/link";
import { CallCard, PrivateCallCard } from "./CallCard";
import { PrivateDraft, RefreshFriends } from "./PrivateDraft";
import { MIN_LOCK_LEAD_MS } from "@/server/calls";
import { myFriendDrafts } from "@/server/friend-drafts";
import { friendlyTime } from "@/lib/when";
import { PlanNotice } from "./PlanNotice";
import { YearRound } from "./YearRound";
import { NewYearCard } from "./NewYearCard";
import { SendCall } from "./SendCall";
import { SendList } from "./SendList";
import { cardTimes, loadCalls, loadGroup } from "./data";
import { LEAD_QUESTION, newYearList, newYearSeason } from "@/lib/season";
import { appOrigin } from "@/server/session";
import type { CallView } from "@/server/call-views";
import { getDb } from "@/server/db";
import { reviewQueue } from "@/server/moderation";

const RESULTS_SHOWN = 20;

/** The Calls tab: what needs you first, then what you're waiting on, then results. */
export default async function CallsTab({ params, searchParams }: PageProps<"/groups/[id]">) {
  const { id } = await params;
  const { first, list } = await searchParams;
  const { user, group } = await loadGroup(id);
  const { calls, sections } = await loadCalls(id);
  const drafts = await myFriendDrafts(await getDb(), user, id);
  const toReview = (await reviewQueue(await getDb(), user)).filter((q) => q.groupId === id);
  const now = new Date();
  const season = newYearSeason(now);
  // Alone in the group, or just posted a first call: offer to send an open call to friends.
  const justPosted = typeof first === "string" ? calls.find((c) => c.id === first && c.canInvite) : undefined;
  // The group link lets friends join before they answer the list.
  const listCalls = calls.filter((c) => c.list && c.canInvite);
  const pendingOnly = !listCalls.length && drafts.length > 0;
  const hasList = calls.some((c) => c.list) || drafts.length > 0;
  const listVia = list === "whatsapp" || list === "share" ? list : null;
  const sendList =
    !group.namedInvites && (listCalls.length > 0 || pendingOnly) && group.inviteToken && (group.members.length === 1 || listVia) ? `${await appOrigin()}/join/${group.inviteToken}` : null;
  // The message leads with one question, the first-text one if it's on the list.
  const lead = (listCalls.find((c) => c.text === LEAD_QUESTION) ?? listCalls[0])?.text;
  const toSend = sendList ? undefined : (justPosted ?? (group.members.length === 1 ? calls.find((c) => c.canInvite) : undefined));
  const offerList = season && !hasList && !toSend && !group.plan.frozen && newYearList(season, now).length >= 2;
  const card = (c: CallView, turn = false, inRound = false) => c.isAboutMe ? (
    <PrivateCallCard key={c.id} callId={c.id} groupId={group.id} />
  ) : (
    <CallCard key={c.id} call={c} groupId={group.id} times={cardTimes(c, group.timeZone, now)} faces={group.faces} turn={turn} inRound={inRound} />
  );

  const campaign = calls.filter((c) => c.list && /^20[0-9]{2}$/.test(c.list) && !c.locked && (c.canPick || c.isAboutMe));
  const year = campaign.map((c) => c.list!).sort().at(-1);
  const steps = campaign.filter((c) => c.list === year)
    .sort((a, b) => (a.listPosition ?? Infinity) - (b.listPosition ?? Infinity))
    .map((c) => ({ id: c.id, hidden: c.isAboutMe, picked: !!c.myPick, card: card(c, true, true) }));
  const allCalls = (
    <>
      {sections.turn.length > 0 && (
        <section id="turn">
          <h2 className="section-title">
            Your turn <span className="count">{sections.turn.length}</span>
          </h2>
          {sections.turn.map((c) => card(c, true))}
        </section>
      )}

      {/* Below the calls that need you, until the group has the list. Not while there's a call to send, or while paused. */}
      {offerList && <NewYearCard season={season} />}

      {sections.aboutYou.length > 0 && (
        <section aria-label="Votes about you">
          {sections.aboutYou.map((c) => card(c))}
        </section>
      )}

      {sections.waiting.length > 0 && (
        <section>
          <h2 className="section-title">You’re in</h2>
          {sections.waiting.map((c) => card(c))}
        </section>
      )}

      {sections.results.length > 0 && (
        <section>
          <h2 className="section-title">Results</h2>
          {sections.results.slice(0, RESULTS_SHOWN).map((c) => card(c))}
        </section>
      )}
    </>
  );

  return (
    <>
      <PlanNotice plan={group.plan} place="calls" />
      {group.namedInvites && <RosterBanner key={group.id + ":" + group.pendingInvites}
        joined={group.members.length} pending={group.pendingInvites}
        invitePath={group.inviteToken ? `/groups/${id}/group` : undefined} />}
      {sendList && (
        <SendList groupId={group.id} url={sendList}
          text={pendingOnly ? "Join our group on Who’ll to make predictions together!" : `I started our ${listCalls[0].list} predictions 👀 ${lead} Make your picks:`}
          name={listCalls[0]?.list ?? null} auto={listVia} />
      )}
      {drafts.length > 0 && <RefreshFriends />}
      {drafts.map((d) => {
        const cutoff = new Date(d.lockAt.getTime() - MIN_LOCK_LEAD_MS);
        return <PrivateDraft key={d.id} groupId={id} id={d.id} text={d.text} cutoff={friendlyTime(cutoff, now, group.timeZone)}
          expired={cutoff < now} friends={group.members.filter((m) => m.userId !== user.id).map(({ userId, displayName }) => ({ userId, displayName }))} />;
      })}
      {toSend && <SendCall groupId={group.id} callId={toSend.id} callText={toSend.text} justPosted={!!justPosted} />}
      {toReview.length > 0 && (
        <p className="card banner">
          <strong>{toReview.length === 1 ? "A hidden call needs" : `${toReview.length} hidden calls need`} your review.</strong>{" "}
          <Link href="/review">Review now →</Link>
        </p>
      )}

      {calls.length === 0 && !drafts.length && (
        <div className="empty">
          <span className="art" aria-hidden="true">
            🔮
          </span>
          <p>
            <strong>No calls yet.</strong>
            <br />
            Tap <strong>+ New</strong> and make the first one. Who&apos;ll be late? Who&apos;ll cook? Will it rain?
          </p>
        </div>
      )}

      {year ? (
        <YearRound key={year} year={year} steps={steps}
          start={group.me.role !== "admin" && steps.some((s) => !s.picked)}>
          {allCalls}
        </YearRound>
      ) : allCalls}
    </>
  );
}
