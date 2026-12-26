"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Avatar } from "../components/Avatar";
import { Sparks } from "../components/NewYearBanner";
import { FACE_COLORS } from "@/lib/faces";
import { stageTimes, type NewYearSeason } from "@/lib/season";

export type Roster = { names: string[]; groupName: string; onEdit: (tagged: string[]) => void };

/** Keep formation local until the questions are ready, so backing out leaves no empty groups. */
export function NameList({ owner, season, names, groupName, used, onChange, onName, onNext }: {
  season: NewYearSeason | null; owner: string; names: string[]; groupName: string; used: string[];
  onChange: (names: string[]) => void; onName: (s: string) => void; onNext: () => void;
}) {
  // The phone can be on a different day from the server near midnight.
  const period = useSyncExternalStore(
    (refresh) => {
      window.addEventListener("focus", refresh);
      return () => window.removeEventListener("focus", refresh);
    },
    () => {
      const now = new Date();
      if (!season || !stageTimes("year", season, now)) return null;
      return stageTimes("night", season, now) ? "night" : "year";
    },
    () => season && (season.before ? "night" : "year"),
  );
  const field = useRef<HTMLInputElement>(null);
  const group = useRef<HTMLInputElement>(null);
  const [groupError, setGroupError] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    field.current?.focus();
    const value = name.trim();
    if (!/^[\p{L}\p{N} .'-]+$/u.test(value)) {
      setError("Use letters, numbers, spaces, dots, apostrophes or dashes.");
      return false;
    }
    if ([owner, ...names].some((n) => n.normalize("NFKC").toLowerCase() === value.normalize("NFKC").toLowerCase())) {
      setError("That name is taken. Add a last initial.");
      return false;
    }
    onChange([...names, value]);
    setName("");
    setError("");
    return true;
  };

  return (
    <form className="stack formation" onSubmit={(e) => {
      e.preventDefault();
      if (groupName.trim().length < 2) {
        setGroupError(true);
        group.current?.focus();
        return;
      }
      if (name.trim() && !add()) return;
      onName(groupName.trim());
      onNext();
    }}>
      <div className="formation-title">
        {season && period && <div className="season-label"><Sparks />New Year predictions · {season.year}</div>}
        <h1>Who’s in your group?</h1>
        <p className="muted">{season && period
          ? period === "night"
            ? "Pick questions for New Year’s Eve or the year ahead. Friends answer in secret."
            : `Pick questions for January or all of ${season.year}. Your friends answer in secret.`
          : "Add friends, choose questions, then share one invite link."}</p>
      </div>
      <div className="card stack name-list">
        <label htmlFor="groupName">Group name</label>
        <input ref={group} id="groupName" type="text" value={groupName} onChange={(e) => { onName(e.target.value); setGroupError(false); }}
          aria-invalid={groupError} required maxLength={40} enterKeyHint="next" placeholder="Weekend crew"
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && field.current) {
              e.preventDefault();
              field.current.focus();
            }
          }} />
        {groupError && <p className="error small" role="alert">Give your group a name with at least two characters.</p>}
        <div className="row spread">
          <span className="label">Friends</span>
          <span className="small muted" role="status">{names.length ? `${names.length} added` : "Optional"}</span>
        </div>
        {names.length < 19 ? (
          <div className="name-line">
            <input ref={field} type="text" id="friendName" aria-label="Friend’s name" placeholder="Friend’s name" autoComplete="off"
              enterKeyHint="next" autoCapitalize="words" maxLength={30} aria-invalid={!!error}
              value={name} onChange={(e) => { setName(e.target.value); setError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (name.trim()) add(); } }} />
            <button type="button" disabled={!name.trim()} onClick={add}>Add</button>
          </div>
        ) : <p className="small muted">All 20 places are named, including yours.</p>}
        {error && <p className="error small" role="alert">{error}</p>}
        {names.length > 3 && <p className="small draft-note">You and the first three friends play free. List everyone now. Any member can unlock more places with Who’ll Pro.</p>}
        <div className="name-fields">
          <div className="name-line">
            <Avatar name={owner} color="var(--lime)" /><b>{owner}</b><span className="tag">You · Admin</span>
          </div>
          {names.map((n, i) => (
            <div className="name-line" key={n}>
              <Avatar name={n} color={FACE_COLORS[i % FACE_COLORS.length]} /><b>{n}</b>
              {used.includes(n) ? <small>Tagged in a question</small> :
                <button type="button" className="link" aria-label={`Remove ${n}`} onClick={() => {
                  onChange(names.filter((x) => x !== n)); setError("");
                }}>Remove</button>}
            </div>
          ))}
        </div>
        <p className="small muted">{names.length || name.trim()
          ? "Friends tap their name to join. You approve any new names."
          : "Leave this blank and anyone with the link can join."}</p>
      </div>
      <div className="formation-next"><button type="submit">Choose questions →</button></div>
    </form>
  );
}
