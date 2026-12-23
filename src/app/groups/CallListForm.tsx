"use client";

import { useActionState, useEffect, useState } from "react";
import { callListAction } from "../actions";
import { TimeZoneInput } from "../ui";
import { listName, newYearList, stageTimes, STAGES, type ListStage, type NewYearSeason } from "@/lib/season";

type Row = { text: string; stage: ListStage; on: boolean };
/** As many questions as one list takes (call-lists.ts). */
const MAX = 10;

const Tick = () => (
  <span className="tick" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  </span>
);

/**
 * The New Year list, step by step: pick the New Year's Eve questions, then the ones for the year ahead, then
 * (first run, no groupId) name the group and send the list to friends. Questions are ticked on and off with a tap,
 * and "Add your own" is always in reach above the Next button.
 */
export function CallListForm({ season, groupId, onDone }: { season: NewYearSeason; groupId?: string; onDone?: (message: string) => void }) {
  const [state, action, pending] = useActionState(callListAction, undefined);
  // "Now" is read once, when the form opens: which stages are still open, and their times on this phone.
  const [now] = useState(() => new Date());
  const [rows, setRows] = useState<Row[]>(() => newYearList(season, now).map((q) => ({ ...q })));
  const hasNight = !!stageTimes("night", season, now);
  const later = (["january", "year"] as ListStage[]).filter((s) => stageTimes(s, season, now));
  const steps = [...(hasNight ? (["night"] as const) : []), "later" as const, ...(groupId ? [] : (["group"] as const))];
  const [at, setAt] = useState(0);
  const step = steps[at];
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftStage, setDraftStage] = useState<ListStage>(later[0] ?? "night");

  const chosen = rows.filter((r) => r.on);
  const items = chosen.map((r) => {
    const t = stageTimes(r.stage, season, now)!;
    return { text: r.text, lockAt: t.lock.toISOString(), eventAt: t.event.toISOString() };
  });
  const full = chosen.length >= MAX;
  const toggle = (text: string) => setRows((list) => list.map((r) => (r.text === text ? { ...r, on: r.on ? false : !full } : r)));
  const add = () => {
    const text = draft.trim();
    if (text.length < 5 || rows.some((r) => r.text.toLowerCase() === text.toLowerCase())) return;
    setRows((list) => [...list, { text, stage: step === "night" ? "night" : draftStage, on: !full }]);
    setDraft("");
    setAdding(false);
  };
  const go = (n: number) => {
    setAdding(false);
    setAt(n);
  };

  useEffect(() => {
    if (state?.ok) onDone?.(state.ok);
  }, [state, onDone]);

  const stageList = (stage: ListStage) => (
    <div className="stack call-list-stage" role="group" aria-label={STAGES[stage].title}>
      {rows
        .filter((r) => r.stage === stage)
        .map((r) => (
          <button key={r.text} type="button" className="call-list-q" aria-pressed={r.on} onClick={() => toggle(r.text)}>
            <Tick />
            <span>{r.text}</span>
          </button>
        ))}
    </div>
  );
  const last = at === steps.length - 1;
  const error = state?.error && (
    <p className="error" role="alert">
      {state.error}
    </p>
  );

  return (
    <form action={action} className="call-list">
      {groupId ? <input type="hidden" name="groupId" value={groupId} /> : <TimeZoneInput />}
      <input type="hidden" name="items" value={JSON.stringify(items)} />
      <input type="hidden" name="list" value={listName(season)} />
      <div className="call-list-steps" role="img" aria-label={`Step ${at + 1} of ${steps.length}`}>
        {steps.map((s, i) => (
          <i key={s} className={i <= at ? "on" : undefined} />
        ))}
      </div>
      {at > 0 && (
        <button type="button" className="link call-list-back" onClick={() => go(at - 1)}>
          ← Back
        </button>
      )}

      {step === "night" && (
        <>
          <h2 className="call-list-title">First, New Year’s Eve</h2>
          <p className="muted small">Tap the questions you want. Everyone answers by picking one of you, in secret. Picks close at 21:00 on the 31st.</p>
          {stageList("night")}
        </>
      )}
      {step === "later" && (
        <>
          <h2 className="call-list-title">{hasNight ? "Now the year ahead" : "Pick your questions"}</h2>
          <p className="muted small">These stay open until 6 January, so friends who join late can still pick.</p>
          {later.map((stage) => (
            <div key={stage}>
              <h3 className="call-list-stage-title">{STAGES[stage].title}</h3>
              <p className="muted small">{STAGES[stage].known}</p>
              {stageList(stage)}
            </div>
          ))}
        </>
      )}
      {/* Kept in the page on every step so the group's name is sent with the form. */}
      <div hidden={step !== "group"}>
        <h2 className="call-list-title">Who’s it for?</h2>
        <p className="muted small">Name your group, then send the list to the group chat.</p>
        {!groupId && (
          <>
            <input aria-label="Group name" type="text" name="groupName" required minLength={2} maxLength={40} placeholder="Flat 4B, Uni crew, Family…" />
          </>
        )}
        <div className="card call-list-summary">
          {(["night", "january", "year"] as ListStage[])
            .filter((s) => chosen.some((r) => r.stage === s))
            .map((s) => (
              <p key={s}>
                <strong>{STAGES[s].title}</strong>
                {chosen
                  .filter((r) => r.stage === s)
                  .map((r) => (
                    <span key={r.text}>{r.text}</span>
                  ))}
              </p>
            ))}
        </div>
      </div>

      <div className="call-list-foot">
        {step !== "group" &&
          (adding ? (
            <div className="card call-list-add">
              <label htmlFor="ownQuestion">Your question</label>
              <input
                id="ownQuestion"
                type="text"
                value={draft}
                maxLength={200}
                placeholder="Who’ll …?"
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  add();
                }}
              />
              {step === "later" && later.length > 1 && (
                <div className="segmented" role="radiogroup" aria-label="When you find out">
                  {later.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={draftStage === s} onClick={() => setDraftStage(s)}>
                      {STAGES[s].title}
                    </button>
                  ))}
                </div>
              )}
              <div className="row">
                <button type="button" onClick={add}>
                  Add
                </button>
                <button type="button" className="secondary" onClick={() => setAdding(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="call-list-own" onClick={() => setAdding(true)}>
              + Add your own
            </button>
          ))}
        <p className="muted small call-list-count">
          {full ? `That’s the most a list takes (${MAX}).` : `${chosen.length} ${chosen.length === 1 ? "question" : "questions"} on your list`}
        </p>
        {/* Keys: a Next button must never turn into a submit button mid-tap, or the tap would post the list. */}
        {!last ? (
          <button key="next" type="button" disabled={chosen.length === 0} onClick={() => go(at + 1)}>
            {steps[at + 1] === "later" ? "Next: the year ahead" : "Next: invite your friends"}
          </button>
        ) : groupId ? (
          <button key="post" type="submit" disabled={pending || chosen.length < 2}>
            {pending ? "…" : `Post our ${season.year} list`}
          </button>
        ) : (
          <>
            <button key="whatsapp" type="submit" name="via" value="whatsapp" className="whatsapp" disabled={pending || chosen.length < 2}>
              {pending ? "…" : "Invite on WhatsApp"}
            </button>
            <button key="share" type="submit" name="via" value="share" className="link" disabled={pending || chosen.length < 2}>
              Send another way
            </button>
          </>
        )}
        {error}
      </div>
    </form>
  );
}
