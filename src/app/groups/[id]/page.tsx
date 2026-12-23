import Link from "next/link";
import { CallCard } from "./CallCard";
import { PlanNotice } from "./PlanNotice";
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
  const toReview = (await reviewQueue(await getDb(), user)).filter((q) => q.groupId === id);
  const now = new Date();
  const season = newYearSeason(now);
  // Alone in the group, or just posted a first call: offer to send an open call to friends.
  const justPosted = typeof first === "string" ? calls.find((c) => c.id === first && c.canInvite) : undefined;
  // The New Year list is sent with the group's own link: its questions have friends as answers, so they join first.
  const listCalls = calls.filter((c) => c.list && !c.locked);
  const hasList = calls.some((c) => c.list);
  const listVia = list === "whatsapp" || list === "share" ? list : null;
  const sendList =
    listCalls.length > 0 && group.inviteToken && (group.members.length === 1 || listVia) ? `${await appOrigin()}/join/${group.inviteToken}` : null;
  // The message leads with one question, the first-text one if it's on the list.
  const lead = (listCalls.find((c) => c.text === LEAD_QUESTION) ?? listCalls[0])?.text;
  const toSend = sendList ? undefined : (justPosted ?? (group.members.length === 1 ? calls.find((c) => c.canInvite) : undefined));
  const offerList = season && !hasList && !toSend && !group.plan.frozen && newYearList(season, now).length >= 2;
  const card = (c: CallView, turn = false) => (
    <CallCard key={c.id} call={c} groupId={group.id} times={cardTimes(c, group.timeZone, now)} faces={group.faces} turn={turn} />
  );

  return (
    <>
      <PlanNotice plan={group.plan} place="calls" />
      {sendList && (
        <SendList groupId={group.id} url={sendList} text={`I started our ${listCalls[0].list} predictions 👀 ${lead} Make your picks:`} name={listCalls[0].list!} auto={listVia} />
      )}
      {toSend && <SendCall groupId={group.id} callId={toSend.id} callText={toSend.text} justPosted={!!justPosted} />}
      {toReview.length > 0 && (
        <p className="card banner">
          <strong>{toReview.length === 1 ? "A hidden call needs" : `${toReview.length} hidden calls need`} your review.</strong>{" "}
          <Link href="/review">Review now →</Link>
        </p>
      )}

      {calls.length === 0 && (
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
}
