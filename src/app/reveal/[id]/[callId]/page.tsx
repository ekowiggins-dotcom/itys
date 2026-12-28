import Link from "next/link";
import { notFound } from "next/navigation";
import { percentages } from "@/lib/percentages";
import { cardTimes, loadCalls, loadGroup } from "../../../groups/[id]/data";
import { Discussion } from "../../../groups/[id]/Discussion";
import { RequestRefresh } from "../../../groups/RequestRefresh";
import { CalledItStamp } from "../../../components/Stamp";
import { Celebrate } from "../../../components/Celebrate";
import { Avatar } from "../../../components/Avatar";
import { RevealShare } from "./RevealShare";

export default async function RevealPage({ params }: PageProps<"/reveal/[id]/[callId]">) {
  const { id, callId } = await params;
  const { group } = await loadGroup(id);
  const { calls } = await loadCalls(id);
  const call = calls.find(c => c.id === callId);
  if (!call || call.isAboutMe || call.status === "void") notFound();
  if (!call.split) return (
    <article className="reveal">
      <div className="reveal-nav"><Link href={`/groups/${id}#call-${callId}`}>← Calls</Link><span>{group.name}</span></div>
      <h1>{call.text}</h1>
      <section className="tally">
        <header><span className="reveal-kicker">Waiting for picks</span></header>
        <h2>{call.pickCount} of {call.eligibleCount} picked</h2>
        <p>Group percentages appear when everyone picks or voting closes.</p>
      </section>
      <RequestRefresh silent />
    </article>
  );
  const counts = call.options.map(o => call.split?.[o.key] ?? 0);
  const pct = percentages(counts);
  const rows = call.options.map((option, i) => ({ ...option, count: counts[i], pct: pct[i], index: i }))
    .sort((a, b) => b.count - a.count);
  const total = call.pickCount ?? 0;
  const final = call.status === "settled";
  const answer = rows.find(row => row.key === call.result);
  const mine = rows.find(row => row.key === call.myPick);
  const points = call.myPoints ?? 0;
  const times = cardTimes(call, group.timeZone);
  const leaders = rows.filter(row => row.count === rows[0].count);
  const back = `/groups/${id}#call-${callId}`;
  return (
    <article className="reveal">
      <div className="reveal-nav"><Link href={back}>← Calls</Link><span>{group.name}</span></div>
      <div className="reveal-kicker">{final ? "The reveal" : "Group split"}</div>
      <h1>{call.text}</h1>
      {final && answer && (
        <section className="outcome" id={`call-${call.id}`}>
          <div>
            <span className="reveal-kicker">Actual answer</span>
            <h2>{answer.label}</h2>
            <strong>{!mine ? "You sat this one out" : mine === answer ? "You called it!" : `You picked ${mine.label}`}</strong>
            <p>{call.counted ? `${call.rightCount} of ${total} got it right` : "Fewer than two picks · No points"}</p>
          </div>
          {points > 0 && <><CalledItStamp points={points} date={times.settledStamp ?? ""} size={92} /><Celebrate id={call.id} /></>}
        </section>
      )}
      <section className="tally" aria-label="Group picks">
        <header>
          <span className="reveal-kicker">{final ? "Group predictions" : call.locked ? "Picks closed" : "Everyone’s in"}</span>
          <span>{total} {total === 1 ? "pick" : "picks"}</span>
        </header>
        {total > 0 ? <>
          <h2>{leaders.length > 1 ? (leaders.length === 2 ? "It’s a tie" : `${leaders.length}-way tie`) :
            <>“{rows[0].label}” {final ? "was the favourite" : "leads"}</>}</h2>
          <div className="tally-scale" aria-hidden="true"><span>0%</span><span>50%</span><span>100%</span></div>
          <ol>
            {rows.map((row, rank) => (
              <li key={row.key} data-tone={row.index % 4}>
                <div className="tally-line">
                  {call.kind === "member" && <Avatar name={row.label} color={group.faces[row.key]} size={32} />}
                  <div><strong>{row.label}</strong>
                    <div className="tally-detail">{row.count} {row.count === 1 ? "pick" : "picks"}
                      {row === mine && " · Your pick"}{row === answer && " · Correct"}</div>
                  </div>
                  <b>{row.pct}%</b>
                </div>
                <div className="tally-track" aria-hidden="true">
                  <span style={{ width: `${row.pct}%`, animationDelay: `${Math.min(rank, 6) * 75}ms` }} />
                </div>
              </li>
            ))}
          </ol>
        </> : <h2>No picks were made</h2>}
      </section>
      {!final && <p className="small muted">{call.canPick ? `Picks can change until ${times.lock}.` :
        call.status === "disputed" ? "The group is checking the result." :
        call.status === "proposed" ? "The proposed result is under review." :
        call.awaitingResult ? "Waiting for the result." : `Result expected ${times.event}.`}</p>}
      {final && call.voteTally && <p className="small muted">
        Dispute vote · {Object.entries(call.voteTally).map(([key, n]) =>
          `${rows.find(r => r.key === key)?.label ?? "Called off"} ${n}`).join(" · ")}
      </p>}
      <Discussion call={call} groupId={id} />
      {call.canShare && <RevealShare callId={callId} groupId={id} text={call.text} />}
      {call.canPick && <Link className="btn secondary" href={back}>Back to change my pick</Link>}
      <RequestRefresh silent />
    </article>
  );
}
