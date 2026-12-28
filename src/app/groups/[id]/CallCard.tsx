"use client";

import { useActionState, useState } from "react";
import { Discussion } from "./Discussion";
import { leadingShare } from "@/lib/percentages";
import { callAction } from "../../actions";
import { ShareLink } from "../../ui";
import { Avatar } from "../../components/Avatar";
import { Chip } from "../../components/Chip";
import { Toast } from "../../components/Toast";
import { Sheet } from "../../components/Sheet";
import Link from "next/link";
import { Tip } from "../../components/Tip";
import { haptic } from "../../NativeBridge";
import { inviteMessage } from "@/lib/invite-text";
import type { CallView } from "@/server/call-views";

const VOID = "void";

type Times = {
  lock: string;
  event: string;
  openToAll: string;
  disputeEnds: string | null;
  voteCloses: string | null;
  lockUrgency: "soon" | "later" | "past";
  lockCountdown: string;
  settledStamp: string | null;
};

/** The chip at the top of a card: what stage the call is in and the next time that matters. */
function stageChip(call: CallView, t: Times): { text: string; tone?: "soon" | "later" | "done" | "past" } {
  // Things you need to do come first.
  if (call.canSettle) return { text: "Your turn to settle", tone: "soon" };
  if (call.canVote) return { text: `Vote until ${t.voteCloses}`, tone: "soon" };
  if (call.canDispute) return { text: `Check by ${t.disputeEnds}`, tone: "later" };
  if (call.canPick && !call.myPick) return { text: `Pick by ${t.lock}`, tone: t.lockUrgency };
  if (call.status === "settled" && call.pendingInvites) return { text: "Waiting for friends" };
  if (call.status === "settled") return { text: "Settled", tone: "done" };
  if (call.status === "void") return { text: "Called off" };
  if (call.status === "disputed") return { text: `Vote until ${t.voteCloses}`, tone: "soon" };
  if (call.status === "proposed") return { text: `Final ${t.disputeEnds}`, tone: "later" };
  if (!call.locked) return { text: `Picks close ${t.lock}`, tone: t.lockUrgency };
  if (call.awaitingResult) return { text: "Waiting for the result", tone: "soon" };
  return { text: `Result ${t.event}` };
}

/** The only props sent to the tagged friend's card are the two IDs needed to hide it. */
export function PrivateCallCard({ groupId, callId }: { groupId: string; callId: string }) {
  const [state, action, pending] = useActionState(callAction, undefined);
  return (
    <div id={`call-${callId}`} className="card call private-call">
      <div className="private-ink" aria-hidden="true"><i /><i /><i /><i /></div>
      <div className="private-notice">
        <div className="peek-eyes" aria-hidden="true"><i /><i /></div>
        <h3>It’s about youuu</h3>
        <p>You can’t answer. The question, votes and result are hidden from you.</p>
      </div>
      <form action={action}>
        <input type="hidden" name="groupId" value={groupId} />
        <input type="hidden" name="callId" value={callId} />
        <button className="link" name="op" value="hide" disabled={pending}>Hide this call</button>
        {state?.error && <p className="error" role="alert">{state.error}</p>}
      </form>
    </div>
  );
}

function WaitingPoster({ call }: { call: CallView }) {
  const { pendingInvites, pickCount, eligibleCount, locked } = call;
  const waiting = pendingInvites > 0;
  if (!waiting && locked) return <p className="small muted">Poll closed · {pickCount} picked</p>;

  return (
    <div className={waiting ? "wait-poster invite-lock" : "wait-poster"}>
      <strong>{waiting
        ? `Waiting for ${pendingInvites} ${pendingInvites === 1 ? "friend" : "friends"} to join`
        : `${pickCount} of ${eligibleCount} picked`}</strong>
      {waiting ? (
        <svg viewBox="0 0 80 52" aria-hidden="true" fill="var(--brand-ink)">
          <g transform="rotate(-12 26 27)">
            <circle cx="26" cy="27" r="23" fill="var(--coral)" />
            <ellipse cx="15" cy="23" rx="2.3" ry="4.6" />
            <ellipse cx="26" cy="23" rx="2.3" ry="4.6" />
            <path d="M14 33q6 7 13 0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          </g>
          <g transform="rotate(10 57 30)">
            <circle cx="57" cy="30" r="20" fill="var(--lime)" stroke="var(--bg)" strokeWidth="3" />
            <ellipse cx="48" cy="27" rx="2" ry="4"/>
            <ellipse cx="58" cy="27" rx="2" ry="4"/>
            <circle cx="53" cy="37" r="3"/>
          </g>
        </svg>
      ) : eligibleCount > 0 && (
        <div className="wait-track" aria-hidden="true">
          {eligibleCount <= 16 ? Array.from({ length: eligibleCount }, (_, i) => (
            <i key={i} className={i < (pickCount ?? 0) ? "filled" : undefined} />
          )) : <progress max={eligibleCount} value={pickCount ?? 0} />}
        </div>
      )}
      <span className="wait-note">{waiting
        ? "The reveal waits for everyone on the invite list."
        : "See the split when everyone picks or time runs out."}</span>
    </div>
  );
}

export function CallCard({
  call,
  groupId,
  times,
  faces,
  turn = false,
  inRound = false,
}: {
  call: CallView;
  groupId: string;
  times: Times;
  /** Face colour per user id. */
  faces: Record<string, string>;
  /** Highlight as the thing to do next. */
  turn?: boolean;
  inRound?: boolean;
}) {
  const [state, action, pending] = useActionState(callAction, undefined);
  const chip = stageChip(call, times);
  const final = call.status === "settled";
  const reveal = call.split ? `/reveal/${groupId}/${call.id}` : null;
  const [menuOpen, setMenuOpen] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const hasMenu = (call.canPick && !!call.myPick) || call.canCancel || call.canReport;
  const details = reveal ?? (call.myPick && call.canPick ? `/reveal/${groupId}/${call.id}` : null);
  const leader = !final && call.split ? leadingShare(call.options.map(o => call.split?.[o.key] ?? 0)) : null;
  const labelOf = (key: string | null) =>
    key === VOID ? "Called off (didn't happen or unclear)" : (call.options.find((o) => o.key === key)?.label ?? "");

  const hidden = (
    <>
      <input type="hidden" name="groupId" value={groupId} />
      <input type="hidden" name="callId" value={call.id} />
    </>
  );

  /** A row of answer buttons for settling, disputing or voting. */
  const answerButtons = (op: "settle" | "dispute" | "vote", exclude?: string | null) => (
    <form action={action} className="options compact">
      {hidden}
      <input type="hidden" name="op" value={op} />
      {[...call.options, { key: VOID, label: "Call it off" }]
        .filter((o) => o.key !== exclude)
        .map((o) => (
          <button key={o.key} type="submit" name="option" value={o.key} disabled={pending} className="option" aria-label={o.label}>
            <span className="option-label">{o.label}</span>
          </button>
        ))}
    </form>
  );

  return (
    <div id={`call-${call.id}`} className={`card call status-${call.status}${turn ? " turn" : ""}`}>
      <div className="call-head">
        <Chip tone={chip.tone}>{chip.text}</Chip>
        <span className="person-line small muted">
          <span className="author-name">by {call.author}</span>
          <Avatar name={call.author} color={call.authorId ? faces[call.authorId] : undefined} size={24} />
          {hasMenu && (
            <button type="button" className="icon-button" aria-label="More options" onClick={() => setMenuOpen(true)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="5" cy="12" r="2" />
                <circle cx="12" cy="12" r="2" />
                <circle cx="19" cy="12" r="2" />
              </svg>
            </button>
          )}
        </span>
      </div>
      {hasMenu && (
        <Sheet title="Call options" open={menuOpen} onClose={() => setMenuOpen(false)}>
          <div className="menu" onSubmit={() => setMenuOpen(false)}>
            {call.canPick && call.myPick && (
              <form action={action}>
                {hidden}
                <button type="submit" name="op" value="unpick" className="menu-item">
                  Take back my pick
                </button>
              </form>
            )}
            {call.canCancel && (
              <form action={action}>
                {hidden}
                <button
                  type="submit"
                  name="op"
                  value="cancel"
                  className="menu-item danger"
                  onClick={(e) => {
                    if (!confirm("Cancel this call for everyone? Picks on it are dropped.")) e.preventDefault();
                  }}
                >
                  Cancel call
                </button>
              </form>
            )}
            {call.canReport && (
              <form action={action} className="stack report-form">
                {hidden}
                <input type="hidden" name="op" value="report" />
                <span className="label">Report this call</span>
                {[
                  ["hurtful", "Hurtful or mean"],
                  ["private", "Too personal or private"],
                  ["spam", "Spam"],
                  ["other", "Something else"],
                ].map(([v, l], i) => (
                  <label key={v} className="row check">
                    <input type="radio" name="reason" value={v} defaultChecked={i === 0} />
                    {l}
                  </label>
                ))}
                <button type="submit" className="secondary">
                  Report
                </button>
                <span className="small muted">Two reports hide a call until it&apos;s reviewed.</span>
              </form>
            )}
          </div>
        </Sheet>
      )}
      <p className="call-text">{details ? <Link href={details} prefetch={false}>{call.text}</Link> : call.text}</p>
      {call.subject && <p className="muted small">About {call.subject}</p>}
      {!inRound && call.canPick && !call.myPick && (
        <Tip id="pick">Make your pick. Only you see your answer.</Tip>
      )}

      {reveal && (
        <Link href={reveal} prefetch={false} className="breakdown" onClick={() => void haptic("light")}>
          {leader ? (
            <>
              <div className="lead-poster">
                <div>
                  <span className="lead-kicker">
                    <svg width="20" height="18" viewBox="0 0 24 20" fill="currentColor" aria-hidden="true">
                      <path d="M1 3l6 5 5-8 5 8 6-5-3 12H4zm3 14h16v2H4z" />
                    </svg>
                    {leader.index === null ? "Tied for first" : "Leading"}
                  </span>
                  <strong>{leader.index === null ? (leader.tied === 2 ? "It’s a tie" : `${leader.tied}-way tie`) : call.options[leader.index].label}</strong>
                </div>
                <b>{leader.percent}<span>%</span></b>
              </div>
              <div className="lead-footer">
                <span>{call.pickCount} {call.pickCount === 1 ? "pick" : "picks"}</span>
                <strong>View group split →</strong>
              </div>
            </>
          ) : (
            <>
              <div className="split-heading">
                <strong>{final ? "Reveal result" : "View group split"} →</strong>
                <span>{call.pickCount} picked</span>
              </div>
              {final && <span className="small">See the answer and how the group picked</span>}
            </>
          )}
        </Link>
      )}
      {reveal && call.canPick && (
        <Sheet title="Change my pick" trigger={open => (
          <button type="button" className="link edit-pick" onClick={open}>Change my pick</button>
        )}>
          {close => <form action={action} className="options" onSubmit={close}>
            {hidden}
            <input type="hidden" name="op" value="pick" />
            {call.options.map(o => <button key={o.key} name="option" value={o.key} disabled={pending}
              className={call.myPick === o.key ? "option mine" : "option"} aria-pressed={call.myPick === o.key}>
              {o.label}
            </button>)}
          </form>}
        </Sheet>
      )}
      {!reveal && (!call.locked || !call.pendingInvites) && (call.kind === "member" ? (
        <form action={action} className="people-options" onSubmit={() => void haptic("light")}>
          {hidden}
          <input type="hidden" name="op" value="pick" />
          {call.options.map((o) => {
            const mine = call.myPick === o.key;
            const correct = call.result === o.key;
            return (
              <button
                key={o.key}
                type="submit"
                name="option"
                value={o.key}
                disabled={!call.canPick || pending}
                className={`person${mine ? " mine" : ""}${correct ? " correct" : ""}`}
                aria-pressed={mine}
                aria-label={`${o.label}${mine ? ", your pick" : ""}${correct ? ", correct answer" : ""}`}
              >
                <Avatar name={o.label} color={faces[o.key]} size={52} />
                <span>
                  {correct ? "🏆 " : ""}
                  {o.label}
                </span>
              </button>
            );
          })}
        </form>
      ) : (
      <form action={action} className="options" onSubmit={() => void haptic("light")}>
        {hidden}
        <input type="hidden" name="op" value="pick" />
        {call.options.map((o) => {
          const mine = call.myPick === o.key;
          const correct = call.result === o.key;
          return (
            <button
              key={o.key}
              type="submit"
              name="option"
              value={o.key}
              disabled={!call.canPick || pending}
              className={`option${mine ? " mine" : ""}${correct ? " correct" : ""}`}
              aria-pressed={mine}
              aria-label={`${o.label}${mine ? ", your pick" : ""}${correct ? ", correct answer" : ""}`}
            >
              <span className="option-label">
                {correct ? "🏆 " : ""}
                {o.label}
                {mine ? " ✓" : ""}
              </span>
            </button>
          );
        })}
      </form>
      ))}
      {!reveal && call.status !== "void" && (call.pendingInvites > 0 || call.pickCount !== null) && (
        <WaitingPoster call={call} />
      )}
      <Discussion groupId={groupId} call={call} />

      {call.canInvite && (
        <form action={action} className="row">
          {hidden}
          <button type="submit" name="op" value="invite" className="secondary" disabled={pending}>
            Invite a friend to call it
          </button>
        </form>
      )}
      {state?.inviteUrl && (
        <ShareLink
          url={state.inviteUrl}
          text={inviteMessage(call.text)}
          note="Friends who open it see this call and who has picked (not what), then join the group with their pick."
        />
      )}

      {/* Waiting for the event */}
      {call.status === "active" && call.locked && !call.awaitingResult && (
        <p className="small">
          Result expected {times.event}
          {call.settler ? ` · ${call.isSettler ? "you'll" : `${call.settler} will`} enter it` : ""}
        </p>
      )}

      {/* Entering the result */}
      {call.awaitingResult && (
        <div className="phase">
          {call.canSettle ? (
            <>
              <Tip id="settle">
                Tap what actually happened. Friends get a little time to check it, then right picks score 10 to 40 points.
              </Tip>
              <p className="small">
                <strong>What happened?</strong>{" "}
                {call.isSettler ? "You're the settler for this call." : "The settler hasn't entered a result, so anyone can."}
              </p>
              {answerButtons("settle")}
            </>
          ) : (
            <p className="small">
              Waiting for {call.settler ?? "someone"} to enter the result. Anyone can from {times.openToAll}.
            </p>
          )}
        </div>
      )}

      {/* Result entered, open to dispute */}
      {call.status === "proposed" && call.proposedResult && (
        <div className="phase">
          <p className="small">
            <strong>{call.proposedBy}</strong> says: <strong>{labelOf(call.proposedResult)}</strong>. Final{" "}
            {times.disputeEnds} unless someone disputes.
          </p>
          {call.canDispute && (
            <Sheet
              title="What really happened?"
              open={disputeOpen}
              onClose={() => setDisputeOpen(false)}
              trigger={() => (
                <button type="button" className="secondary" onClick={() => setDisputeOpen(true)}>
                  That&apos;s wrong: dispute it
                </button>
              )}
            >
              <p className="small muted">
                Pick the right answer. Everyone who picked gets a vote, and more than half decides. A tie calls it off.
              </p>
              <div onSubmit={() => setDisputeOpen(false)}>{answerButtons("dispute", call.proposedResult)}</div>
            </Sheet>
          )}
        </div>
      )}

      {/* Group vote */}
      {call.status === "disputed" && (
        <div className="phase">
          <p className="small">
            <strong>{call.disputedBy}</strong> disputed <strong>{call.proposedBy}</strong>&apos;s answer{call.proposedResult && ` (${labelOf(call.proposedResult)})`}. Group vote until {times.voteCloses} · {call.votesCast} of {call.eligibleVoters} voted.
          </p>
          {call.myVote && <p className="small muted">You voted: {labelOf(call.myVote)}</p>}
          {call.canVote && (
            <>
              <p className="small">What really happened?</p>
              {answerButtons("vote")}
            </>
          )}
          <p className="small muted">More than half the votes decides it. A tie calls it off: nobody scores.</p>
        </div>
      )}

      {/* Final */}
      {call.status === "void" && (
        <p className="small muted">
          Called off: nobody scores.{" "}
          {call.voidReason === "not settled in time" ? "Nobody entered a result within 7 days." : ""}
          {call.voidReason === "vote" ? "The group vote didn't reach a majority." : ""}
        </p>
      )}
      {!final && call.voteTally && (
        <p className="small muted">
          Vote:{" "}
          {Object.entries(call.voteTally)
            .map(([k, n]) => `${labelOf(k)} ${n}`)
            .join(" · ")}
        </p>
      )}

      {state?.error && (
        <p className="error small" role="alert">
          {state.error}
        </p>
      )}
      <Toast message={state?.ok} />
    </div>
  );
}
