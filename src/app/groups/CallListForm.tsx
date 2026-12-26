"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { callListAction } from "../actions";
import { TimeZoneInput } from "../ui";
import { listName, MAX_LIST, MIN_LIST, newYearList, stageTimes, STAGES, type ListStage, type NewYearSeason } from "@/lib/season";
import type { Roster } from "./NameList";
import { friendFields, pendingFriends, type Friend } from "./FriendQuestion";
import { answerLabel, dateLabel, endTime, ListQuestionEditor, type Question } from "./ListQuestionEditor";

type Row = Question & { on: boolean; custom?: boolean };
type Tab = "night" | "later";
const stages = ["night", "january", "year", "custom"] as const;
const sectionOf = (q: Question) => q.dates ? "custom" : q.stage;
const titleOf = (s: ListStage | "custom") => s === "custom" ? "Custom dates" : STAGES[s].title;
const inTab = (row: Row, tab: Tab) => (row.stage === "night") === (tab === "night");

function Tick() {
  return (
    <span className="tick" aria-hidden="true">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
    </span>
  );
}

/** Both tabs edit the same list. Only the final review can post it or create a group. */
export function CallListForm({ season, groupId, friends: members = [], roster, onDone, onSingle }: {
  season: NewYearSeason;
  groupId?: string;
  friends?: Friend[];
  roster?: Roster;
  onDone?: (message: string) => void;
  onSingle?: () => void;
}) {
  const names = roster?.names ?? [];
  const friends = [...members, ...pendingFriends(names)];
  const [state, action, pending] = useActionState(callListAction, undefined);
  const [now] = useState(() => new Date());
  const [rows, setRows] = useState<Row[]>(() => newYearList(season, now).map((q) => ({ ...q, kind: "member" })));
  const hasNight = !!stageTimes("night", season, now);
  const [tab, setTab] = useState<Tab>(hasNight ? "night" : "later");
  const [editor, setEditor] = useState<{ row?: Row } | null>(null);
  const [review, setReview] = useState(false);
  const id = useId();
  const start = useRef<HTMLDivElement>(null);
  const [savedRow, setSavedRow] = useState<Row | null>(null);
  const savedButton = useRef<HTMLButtonElement>(null);
  const night = tab === "night";
  const chosen = stages.flatMap((stage) => rows.filter((r) => r.on && sectionOf(r) === stage));
  const full = chosen.length >= MAX_LIST;
  const count = `${chosen.length} ${chosen.length === 1 ? "question" : "questions"} on your list`;
  const selected = (key: Tab) => chosen.filter((r) => inTab(r, key)).length;

  useEffect(() => {
    if (state?.ok) onDone?.(state.ok);
  }, [state, onDone]);

  // Bring the next screen into view even when opened from the bottom of the long list in a sheet.
  const showTop = () => start.current?.scrollIntoView({ block: "nearest" });
  const toggle = (row: Row) => setRows(rows.map((r) => r === row ? { ...r, on: !r.on } : r));
  const save = (question: Question) => {
    const updated = { ...question, on: editor?.row?.on ?? true, custom: true };
    setRows(editor?.row ? rows.map((r) => r === editor.row ? updated : r) : [updated, ...rows]);
    setSavedRow(updated);
    setEditor(null);
  };

  // Whole-year questions sit below January. Show the saved row even on short screens.
  useEffect(() => {
    savedButton.current?.focus({ preventScroll: true });
    savedButton.current?.scrollIntoView({ block: "center" });
  }, [savedRow]);

  const tabButton = (key: Tab, title: string) => (
    <button
      id={`${id}-${key}`}
      role="tab"
      type="button"
      aria-label={`${title}, ${selected(key)} selected`}
      aria-controls={`${id}-panel-${key}`}
      aria-selected={tab === key}
      tabIndex={tab === key ? 0 : -1}
      onClick={() => setTab(key)}
      onKeyDown={(e) => {
        if (!["ArrowLeft", "ArrowRight", "End", "Home"].includes(e.key)) return;
        e.preventDefault();
        const next = e.key === "End" ? "later" : e.key === "Home" ? "night" : night ? "later" : "night";
        setTab(next);
        document.getElementById(`${id}-${next}`)?.focus();
      }}
    >
      {title} <span aria-hidden="true">{selected(key)}</span>
    </button>
  );

  const panel = (key: Tab) => (
    <div key={key} hidden={key !== tab} role={hasNight ? "tabpanel" : undefined} id={`${id}-panel-${key}`} aria-labelledby={hasNight ? `${id}-${key}` : undefined}>
      <div className="call-list-line">
        <p className="muted small">{key === "night" ? STAGES.night.closes : STAGES.year.closes}</p>
        <button type="button" className="link" disabled={!selected(key)}
          onClick={() => setRows(rows.map((r) => inTab(r, key) ? { ...r, on: false } : r))}>
          {hasNight ? "Clear tab" : "Clear all"}
        </button>
      </div>
      {stages.filter((s) => rows.some((r) => inTab(r, key) && sectionOf(r) === s)).map((stage) => (
        <div key={stage} role="group" aria-label={titleOf(stage)} className="call-list-stage">
          {stage !== "night" && (
            <>
              <h3 className="call-list-stage-title">{titleOf(stage)}</h3>
              {stage !== "custom" && <p className="muted small">{STAGES[stage].known}.</p>}
            </>
          )}
          {rows.filter((r) => inTab(r, key) && sectionOf(r) === stage).map((row) => (
            <div key={row.text} className="call-list-row">
              <button
                ref={row === savedRow ? savedButton : undefined}
                type="button"
                className="call-list-q"
                aria-pressed={row.on}
                disabled={full && !row.on}
                onClick={() => toggle(row)}
              >
                <Tick />
                <span>{row.text}{row.custom && <small>{answerLabel(row, friends)}</small>}{row.dates && <small>{dateLabel(row.dates)}</small>}</span>
              </button>
              {row.custom && (
                <button type="button" className="link" aria-label={`Edit ${row.text}`} onClick={() => { setEditor({ row }); showTop(); }}>Edit</button>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <>
      <div ref={start} />
      {editor ? (
        <ListQuestionEditor
          initial={editor.row}
          season={season}
          now={now}
          friends={friends}
          night={night}
          taken={rows.filter((r) => r !== editor.row).map((r) => r.text)}
          onSave={save}
          onCancel={() => { setEditor(null); showTop(); }}
        />
      ) : !review ? (
        <div className="call-list">
          {roster && (
            <>
              <button type="button" className="link edit-roster" onClick={() => roster.onEdit(rows.flatMap((q) => friendFields(q.subjectId).reservedName ?? []))}>← Edit group</button>
              <h1 className="call-list-h1">Questions for <span>{roster.groupName}</span></h1>
            </>
          )}
          <p className="small muted list-intro">
            {hasNight ? "Pick from either tab or both. " : ""}Tap to <strong>add or remove questions</strong>. Write your own to set a custom end date.
          </p>
          {hasNight && (
            <div className="segmented call-list-tabs" role="tablist" aria-label="Question periods">
              {tabButton("night", STAGES.night.title)}
              {tabButton("later", String(season.year))}
            </div>
          )}
          {hasNight && panel("night")}
          {panel("later")}
          <div className="call-list-foot list-actions">
            <button type="button" className="call-list-own" disabled={full} onClick={() => { setEditor({}); showTop(); }}>
              + Add your own
            </button>
            <p className="muted small call-list-count" role="status">
              {full ? `${MAX_LIST} questions. Remove one to add another.` : chosen.length < MIN_LIST ? `Choose at least ${MIN_LIST} questions to continue.` : count}
            </p>
            <button type="button" disabled={chosen.length < MIN_LIST} onClick={() => { setReview(true); showTop(); }}>
              Review questions →
            </button>
          </div>
          {onSingle && <button type="button" className="link call-list-else" onClick={onSingle}>Make one call of my own instead</button>}
        </div>
      ) : (
        <form action={action} className="call-list">
          {groupId ? <input type="hidden" name="groupId" value={groupId} /> : <TimeZoneInput />}
          {names.map((n) => <input type="hidden" name="friendName" value={n} key={n} />)}
          <input type="hidden" name="items" value={JSON.stringify(chosen.map(({ text, kind, options, stage, dates, subjectId, needsFriend }) => {
            const times = dates ? { lock: new Date(dates.close), event: endTime(dates.end) } : stageTimes(stage, season, now)!;
            return { text, kind, options, ...friendFields(subjectId), needsFriend, lockAt: times.lock.toISOString(), eventAt: times.event.toISOString() };
          }))} />
          <input type="hidden" name="list" value={listName(season)} />
          <div className="call-list-line">
            <button type="button" className="link" disabled={pending} onClick={() => { setReview(false); showTop(); }}>← Edit questions</button>
            <span className="small muted">{count}</span>
          </div>
          {roster && (
            <>
              <input type="hidden" name="groupName" value={roster.groupName} />
              <h1 className="call-list-h1">Review <span>{roster.groupName}</span></h1>
              <p className="small muted list-intro">{names.length
                ? `${names.join(", ")} can join by name. You’ll get a link to share next.`
                : "Anyone with your link can join. You’ll get the link next."}</p>
            </>
          )}
          {chosen.some((q) => q.needsFriend) && (
            <p className="small draft-note">Questions about a friend stay private until they join and you select their name. The others go live right away.</p>
          )}
          <div className="card call-list-summary">
            {stages.map((stage) => {
              const questions = chosen.filter((r) => sectionOf(r) === stage);
              return questions.length > 0 && (
                <div key={stage}>
                  <h3>{titleOf(stage)}</h3>
                  {stage !== "custom" && <p className="small muted">{STAGES[stage].closes}</p>}
                  {questions.map((q) => <p key={q.text}>{q.text}<small>{answerLabel(q, friends)}</small>{q.dates && <small>{dateLabel(q.dates)}</small>}</p>)}
                </div>
              );
            })}
          </div>
          <div className="call-list-foot">
            {state?.error && <p className="error" role="alert">{state.error}</p>}
            {groupId ? (
              <button type="submit" disabled={pending}>{pending ? "Posting…" : `Post our ${season.year} list`}</button>
            ) : (
              <button type="submit" disabled={pending}>{pending ? "Creating…" : "Continue to invites →"}</button>
            )}
          </div>
        </form>
      )}
    </>
  );
}
