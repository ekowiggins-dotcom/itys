"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { PasteInvite } from "../components/PasteInvite";
import { firstCallAction } from "../actions";
import { SetupSteps } from "./SetupSteps";
import { Submit, TimeZoneInput } from "../ui";
import { NameList } from "./NameList";
import { FriendQuestion, pendingFriends, type About } from "./FriendQuestion";
import { CallListForm } from "./CallListForm";
import { MIN_LIST, newYearList, type NewYearSeason } from "@/lib/season";
import { presets, toIso, toLocalInput } from "./[id]/NewCallForm";

/** Yes/no calls that work before anyone else has joined. */
const STARTERS = [
  "Will anyone be late to the next dinner?",
  "Will we actually book the trip this month?",
  "Will someone cancel on Saturday?",
  "Will the group chat plan really happen?",
];

export function FirstCall({ season, owner, returning = false }: { returning?: boolean; season: NewYearSeason | null; owner: string }) {
  const [groupName, setGroupName] = useState("");
  const [editing, setEditing] = useState(true);
  const [used, setUsed] = useState<string[]>([]);
  const editGroup = (tagged: string[]) => {
    setUsed(tagged);
    setEditing(true);
    window.scrollTo(0, 0);
  };
  const [state, action] = useActionState(firstCallAction, undefined);
  const [single, setSingle] = useState(false);
  // Only initialise the date-sensitive forms on the phone, with its local deadlines.
  const [hasList, setHasList] = useState<boolean | null>(null);
  const [names, setNames] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [about, setAbout] = useState<About>("no");
  const [end, setEnd] = useState("");
  const [text, setText] = useState("");
  const [quick] = useState(() => presets(new Date()));
  const [lockLocal, setLockLocal] = useState(() => {
    const first = quick.find((p) => p.label === "Weekend") ?? quick.find((p) => p.label === "Tomorrow") ?? quick[0];
    return first ? toLocalInput(first.date) : "";
  });

  return (
    <>
      {editing && (returning
        ? <Link className="setup-back" href="/groups">← Your groups</Link>
        : <div className="setup-paste"><PasteInvite signedIn /></div>)}
      <SetupSteps step={editing ? 1 : 2} />
      {editing && <NameList owner={owner} season={season} groupName={groupName} names={names} used={used}
        onChange={(next) => {
          setNames(next);
          if (subject && !next.some((n) => subject === `reserved:${n}`)) setSubject("");
        }}
        onName={setGroupName} onNext={() => {
          if (hasList === null) setHasList(!!season && newYearList(season, new Date()).length >= MIN_LIST);
          setEditing(false);
          window.scrollTo(0, 0);
        }} />}
      {season && hasList && (
        <div hidden={editing || single}>
          <CallListForm roster={{ names, groupName, onEdit: editGroup }} season={season}
            onSingle={() => { setSingle(true); window.scrollTo(0, 0); }} />
        </div>
      )}
      {!editing && (!hasList || single) && (
        <>
          {hasList ? (
            <button type="button" className="link" onClick={() => { setSingle(false); window.scrollTo(0, 0); }}>← Back to question list</button>
          ) : (
            <button type="button" className="link" onClick={() => editGroup(names.filter((n) => subject === `reserved:${n}`))}>← Edit group</button>
          )}
          <h1>Make your first call</h1>
          <p className="muted">
            Ask something about your friends or your plans. Everyone picks in secret, and whoever called it gets the points.
          </p>

          <form action={action} className="stack">
            <TimeZoneInput />
            <input type="hidden" name="groupName" value={groupName} />
            {names.map((n) => <input key={n} type="hidden" name="friendName" value={n} />)}
            <input type="hidden" name="lockAt" value={toIso(lockLocal)} />

            <span className="label">Need an idea? Tap one</span>
            <div className="people-picker" role="group" aria-label="Example calls">
              {STARTERS.map((s) => (
                <button key={s} type="button" className="pill" aria-pressed={text === s} onClick={() => setText(s)}>
                  {s}
                </button>
              ))}
            </div>

            <label htmlFor="text">Your call</label>
            <input
              id="text"
              type="text"
              name="text"
              required
              minLength={5}
              maxLength={200}
              placeholder="Will it rain at the barbecue?"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p className="small muted">Your friends answer Yes or No.</p>

            <FriendQuestion friends={pendingFriends(names)} about={about} onAbout={setAbout} subject={subject} onSubject={setSubject} />

            <span className="label">Picks close</span>
            <div className="people-picker" role="radiogroup" aria-label="Picks close">
              {quick.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  className="pill"
                  aria-checked={lockLocal === toLocalInput(p.date)}
                  onClick={() => setLockLocal(toLocalInput(p.date))}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <details>
              <summary className="small">Set a custom end date</summary>
              <label htmlFor="first-end">End date and time</label>
              <input id="first-end" type="datetime-local" value={end} min={lockLocal} onChange={(e) => setEnd(e.target.value)} />
              <input type="hidden" name="eventAt" value={toIso(end || lockLocal)} />
            </details>
            <Submit>Continue to invites →</Submit>
            {state?.error && (
              <p className="error" role="alert">
                {state.error}
              </p>
            )}
          </form>

        </>
      )}
    </>
  );
}
