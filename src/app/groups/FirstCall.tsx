"use client";

import { useActionState, useState } from "react";
import { firstCallAction } from "../actions";
import { NewYearBanner } from "../components/NewYearBanner";
import { Submit, TimeZoneInput } from "../ui";
import { CallListForm } from "./CallListForm";
import { newYearList, type NewYearSeason } from "@/lib/season";
import { presets, toIso, toLocalInput } from "./[id]/NewCallForm";

/** Yes/no calls that work before anyone else has joined. */
const STARTERS = [
  "Will anyone be late to the next dinner?",
  "Will we actually book the trip this month?",
  "Will someone cancel on Saturday?",
  "Will the group chat plan really happen?",
];

/**
 * What someone with no group sees first: make a call. The group is made for it in the same step, then they
 * send the call to friends. The copy teaches the game as they go, so there's no separate tour.
 */
export function FirstCall({ season }: { season: NewYearSeason | null }) {
  const [state, action] = useActionState(firstCallAction, undefined);
  // In the New Year edition the list comes first; one call of your own is a tap away.
  const [single, setSingle] = useState(false);
  const [hasList] = useState(() => !!season && newYearList(season, new Date()).length >= 2);
  const [text, setText] = useState("");
  const [quick] = useState(() => presets(new Date()));
  const [lockLocal, setLockLocal] = useState(() => {
    const first = quick.find((p) => p.label === "Weekend") ?? quick.find((p) => p.label === "Tomorrow") ?? quick[0];
    return first ? toLocalInput(first.date) : "";
  });

  if (season && hasList && !single) {
    return (
      <>
        <h1 className="call-list-h1">
          Call <span>{season.year}</span> before it happens
        </h1>
        <CallListForm season={season} />
        <p className="small call-list-else">
          <button type="button" className="link" onClick={() => setSingle(true)}>
            Make one call of my own instead
          </button>
        </p>
      </>
    );
  }

  return (
    <>
      {season && <NewYearBanner season={season} />}
      <h1>Make your first call</h1>
      <p className="muted">
        Ask something about your friends or your plans. Everyone picks in secret, and whoever called it gets the points.
      </p>

      <form action={action} className="stack">
        <TimeZoneInput />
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

        <label htmlFor="groupName">Who’s it for?</label>
        <input id="groupName" type="text" name="groupName" required minLength={2} maxLength={40} placeholder="Flat 4B, Uni crew, Family…" />
        <p className="small muted">This becomes your group. Next you’ll send the call to them.</p>

        <Submit>Post my call</Submit>
        {state?.error && (
          <p className="error" role="alert">
            {state.error}
          </p>
        )}
      </form>

      <p className="small muted" style={{ marginTop: 24 }}>
        Got an invite from a friend? Open their link and you’ll land in their group.
      </p>
    </>
  );
}
