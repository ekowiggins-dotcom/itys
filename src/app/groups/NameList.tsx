"use client";

import { useState } from "react";

export type Roster = { names: string[]; groupName: string; onEdit: (tagged: string[]) => void };

/** Keep formation local until the questions are ready, so backing out leaves no empty groups. */
export function NameList({ owner, names, groupName, used, onChange, onName, onNext }: {
  owner: string; names: string[]; groupName: string; used: string[];
  onChange: (names: string[]) => void; onName: (s: string) => void; onNext: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const add = () => {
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
      if (name.trim() && !add()) return;
      if (groupName.trim().length < 2) return setError("Give your group a name with at least two characters.");
      onNext();
    }}>
      <h1>Who’s in your group?</h1>
      <p className="muted">Add your friends, choose questions, then share one invite link.</p>
      <div className="card stack name-list">
        <label htmlFor="groupName">Group name</label>
        <input id="groupName" type="text" value={groupName} onChange={(e) => { onName(e.target.value); setError(""); }}
          required maxLength={40} minLength={2} placeholder="Weekend crew" />
        <label htmlFor="friendName">Which friends will be part of the group?</label>
        <div className="name-fields">
          <div className="name-line"><b>{owner}</b><span className="tag">You · Admin</span></div>
          {names.map((n) => (
            <div className="name-line" key={n}>
              <b>{n}</b>
              {used.includes(n) ? <small>Tagged in a question</small> :
                <button type="button" className="link" aria-label={`Remove ${n}`} onClick={() => {
                  onChange(names.filter((x) => x !== n)); setError("");
                }}>Remove</button>}
            </div>
          ))}
          {names.length < 19 && (
            <div className="name-line">
              <input type="text" id="friendName" aria-label="Friend’s name" placeholder="Friend’s name" autoComplete="off" maxLength={30}
                value={name} onChange={(e) => { setName(e.target.value); setError(""); }}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (name.trim()) add(); } }} />
              <button type="button" disabled={!name.trim()} onClick={add}>Add</button>
            </div>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <p className="small muted">{names.length || name.trim()
            ? "Listed friends tap their name to join. You approve anyone who adds a new name."
            : "You can leave the list empty for an open group. Anyone with the link can then join."}</p>
          {names.length > 3 && <p className="small muted">Add everyone now for free. You and the first three friends can play free. Any member can unlock a fifth place with Who’ll Pro.</p>}
        </div>
      </div>
      <button type="submit">Choose questions →</button>
    </form>
  );
}
