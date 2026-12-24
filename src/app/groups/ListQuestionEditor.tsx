import { useState } from "react";
import { STAGES, stageTimes, type ListStage, type NewYearSeason } from "@/lib/season";
import { toLocalInput } from "./[id]/NewCallForm";
import { FriendQuestion, type About, type Friend } from "./FriendQuestion";

export type Question = {
  text: string;
  stage: ListStage;
  kind: "yes_no" | "member" | "choice";
  options?: string[];
  dates?: { close: string; end: string };
  subjectId?: string;
  needsFriend?: boolean;
};

const answers = {
  yes_no: "Yes or no",
  member: "Group members",
  choice: "Multiple choice",
};

export function answerLabel(q: Question, friends: Friend[]) {
  const format = q.kind === "choice" ? q.options?.join(" · ") : answers[q.kind];
  const friend = friends.find((f) => f.userId === q.subjectId);
  return [format, friend && `Hidden from ${friend.displayName}`, q.needsFriend && "Private draft"].filter(Boolean).join(" · ");
}

export function dateLabel(dates: NonNullable<Question["dates"]>) {
  const date = (s: string) => new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `Picks close ${date(dates.close)}, ${dates.close.slice(11)} · Ends ${date(dates.end + "T12:00")}`;
}

export function endTime(end: string) {
  return new Date(`${end}T23:59:00`);
}

/** A draft lives here until its wording and answers are both confirmed. */
export function ListQuestionEditor({
  initial, season, now, friends, night, taken, onSave, onCancel,
}: {
  initial?: Question;
  season: NewYearSeason;
  now: Date;
  friends: Friend[];
  night: boolean;
  taken: string[];
  onSave: (question: Question) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial?.text ?? "");
  const [stage, setStage] = useState<ListStage>(initial?.stage ?? (night ? "night" : "year"));
  const [custom, setCustom] = useState(!!initial?.dates);
  const [close, setClose] = useState(initial?.dates?.close ?? "");
  const [end, setEnd] = useState(initial?.dates?.end ?? "");
  const [subject, setSubject] = useState(initial?.subjectId ?? "");
  const [about, setAbout] = useState<About>(initial?.needsFriend || subject ? "yes" : initial ? "no" : "");
  const year = season.year;
  const minClose = toLocalInput(new Date(now.getTime() + 3_660_000));
  const maxClose = toLocalInput(new Date(now.getTime() + 90 * 86400_000));
  const maxEnd = close ? toLocalInput(new Date(new Date(close).getTime() + 366 * 86400_000 - 86_340_000)).slice(0, 10) : "";
  const datesValid = !custom || (!!close && !!end && close >= minClose && close <= maxClose &&
    end >= close.slice(0, 10) && endTime(end).getTime() <= new Date(close).getTime() + 366 * 86400_000);
  const [answerStep, setAnswerStep] = useState(false);
  const [kind, setKind] = useState(initial?.kind);
  const [options, setOptions] = useState(initial?.options ?? ["", ""]);
  const wording = text.trim();
  const duplicate = taken.some((q) => q.toLowerCase() === wording.toLowerCase());
  const labels = options.map((s) => s.trim()).filter(Boolean);
  const repeated = new Set(labels.map((s) => s.toLowerCase())).size !== labels.length;
  const needsFriend = about === "yes" && !friends.length;
  const friendValid = about === "no" || needsFriend || (about === "yes" && friends.some((f) => f.userId === subject));
  const canSave = friendValid && !!kind && (kind !== "choice" || (labels.length >= 2 && !repeated));

  return (
    <form
      className="call-list call-list-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!answerStep) {
          if (wording.length >= 5 && !duplicate && datesValid) {
            setAnswerStep(true);
            event.currentTarget.scrollIntoView({ block: "start" });
          }
        } else if (kind && canSave) {
          onSave({
            text: wording, stage, kind, options: kind === "choice" ? labels : undefined,
            dates: custom ? { close, end } : undefined,
            subjectId: about === "yes" && !needsFriend ? subject : undefined, needsFriend,
          });
        }
      }}
    >
      <div className="call-list-line">
        <button className="link" type="button" onClick={answerStep ? () => setAnswerStep(false) : onCancel}>
          {answerStep ? "← Edit question" : "Cancel"}
        </button>
        <span className="small muted">{night ? STAGES.night.title : custom ? String(year) : `${year} · ${STAGES[stage].title}`}</span>
      </div>
      {!answerStep ? (
        <>
          <label className="call-list-title" htmlFor="ownQuestion">Your question</label>
          <input
            id="ownQuestion"
            type="text"
            value={text}
            maxLength={200}
            autoFocus
            placeholder={night ? "Will we see fireworks at midnight?" : "Where will we go on holiday?"}
            onChange={(e) => setText(e.target.value)}
          />
          {duplicate && <p className="error" role="alert">That question is already on your list. Tap it to add or remove it.</p>}
          {wording.length > 0 && wording.length < 5 && <p className="muted small">Use at least 5 characters.</p>}
          {!night && (
            <>
              <span className="label">What period is this for?</span>
              <div className="segmented" role="group" aria-label="Question period">
                {(["january", "year"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={!custom && stage === s} onClick={() => { setStage(s); setCustom(false); }}>
                    {STAGES[s].title}
                  </button>
                ))}
              </div>
            </>
          )}
          <button type="button" className="custom-date-button" aria-pressed={custom} onClick={() => {
            if (!close) setClose(toLocalInput(stageTimes(stage, season, now)!.lock));
            setCustom(!custom);
          }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v5m10-5v5M3 11h18" />
            </svg>
            Custom end date
          </button>
          {custom ? (
            <div className="date-fields">
              <label htmlFor="closes">Picks close</label>
              <input id="closes" type="datetime-local" min={minClose} max={maxClose} value={close} required onChange={(e) => setClose(e.target.value)} />
              <label htmlFor="ends">End date</label>
              <input id="ends" type="date" required min={(close || minClose).slice(0, 10)} max={maxEnd} value={end} onChange={(e) => setEnd(e.target.value)} />
              <p className="muted small">Friends vote until picks close. Your group can enter the result at 23:59 on the end date, in your local time.</p>
              {close && end && !datesValid && (
                <p className="error" role="alert">{close < minClose || close > maxClose
                  ? "Close picks between one hour and 90 days from now."
                  : "Choose an end date on or after picks close and within a year of closing."}</p>
              )}
            </div>
          ) : <p className="muted small">{STAGES[stage].closes}. {STAGES[stage].known}.</p>}
          <button type="submit" key="answer-step" disabled={wording.length < 5 || duplicate || !datesValid}>Choose answers →</button>
        </>
      ) : (
        <>
          <p className="call-list-preview" role="status">{wording}</p>
          <fieldset className="call-list-answers">
            <legend className="call-list-title">How will friends answer?</legend>
            {(["yes_no", "choice"] as const).map((value) => (
              <label key={value}>
                <input type="radio" name="kind" value={value} checked={kind === value || (value === "choice" && kind === "member")} onChange={() => setKind(value)} />
                {answers[value]}
              </label>
            ))}
          </fieldset>
          {(kind === "choice" || kind === "member") && (
            <div className="segmented" role="group" aria-label="Answer options">
              <button type="button" aria-pressed={kind === "choice"} onClick={() => setKind("choice")}>Write options</button>
              <button type="button" aria-pressed={kind === "member"} onClick={() => setKind("member")}>Group members</button>
            </div>
          )}
          {kind === "member" && <p className="small muted">Friends choose a name from the group. Anyone the question is about is left out of the choices.</p>}
          {kind === "choice" && (
            <>
              <p className="small muted">Write 2 to 4 different answers. Each friend picks one.</p>
              {options.map((value, i) => (
                <input
                  key={i}
                  type="text"
                  value={value}
                  placeholder={`Option ${i + 1}${i > 1 ? " (optional)" : ""}`}
                  aria-label={`Option ${i + 1}`}
                  onChange={(e) => setOptions(options.map((s, n) => n === i ? e.target.value : s))}
                  maxLength={40}
                />
              ))}
              {repeated && <p role="alert" className="error">Use a different answer for each option.</p>}
              {options.length < 4 && (
                <button className="link" type="button" onClick={() => setOptions([...options, ""])}>+ Add option</button>
              )}
            </>
          )}
          <FriendQuestion friends={friends} about={about} onAbout={setAbout} subject={subject} onSubject={setSubject} />
          <button key="save-question" type="submit" disabled={!canSave}>{initial ? "Save changes" : "Add question"}</button>
          <button type="button" className="link" onClick={onCancel}>Cancel</button>
        </>
      )}
    </form>
  );
}
