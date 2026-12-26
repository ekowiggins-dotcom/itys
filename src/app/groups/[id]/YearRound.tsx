"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { haptic } from "../../NativeBridge";

type Step = { id: string; hidden: boolean; picked: boolean; card: ReactNode };

/** The server supplies only permitted cards. A successful pick updates the step through route revalidation. */
export function YearRound({ year, steps, start, children }: {
  year: string; steps: Step[]; start: boolean; children: ReactNode;
}) {
  const [playing, setPlaying] = useState(start);
  const [seen, setSeen] = useState<string[]>([]);
  const current = steps.findIndex((step) => !step.picked && !seen.includes(step.id));
  const step = steps[current];
  const picked = steps.filter((s) => s.picked).length;
  const panel = useRef<HTMLDivElement>(null);
  const last = useRef(step?.id);
  const tabs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const follow = () => {
      const id = window.location.hash.slice(1);
      if (id === "turn" || id.startsWith("call-")) {
        setPlaying(false);
        requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "center" }));
      }
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  useEffect(() => {
    if (playing && last.current !== step?.id) {
      panel.current?.focus({ preventScroll: true });
      if (panel.current && panel.current.getBoundingClientRect().top < 0) panel.current.scrollIntoView({ block: "start" });
      if (!step) void haptic("success");
    }
    last.current = step?.id;
  }, [playing, step]);

  function change(next: boolean) {
    setPlaying(next);
    tabs.current?.querySelectorAll("button")[next ? 0 : 1]?.focus({ preventScroll: true });
  }
  return (
    <div className="year-round">
      <div className="segmented" ref={tabs} role="tablist" aria-label="Predictions"
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            change(e.key === "Home" || (e.key !== "End" && !playing));
          }
        }}>
        <button type="button" role="tab" id="year-tab" aria-selected={playing} aria-controls="year-panel"
          tabIndex={playing ? 0 : -1} onClick={() => change(true)}>{year}</button>
        <button type="button" role="tab" id="all-tab" aria-selected={!playing} aria-controls="all-panel"
          tabIndex={playing ? -1 : 0} onClick={() => change(false)}>All calls</button>
      </div>
      <div id="year-panel" role="tabpanel" aria-labelledby="year-tab" hidden={!playing} ref={panel} tabIndex={-1}>
        {playing && (step ? (
          <>
            <div className="round-head">
              <strong role="status">Question {current + 1} of {steps.length}</strong>
              <span className="muted small">{picked} picked</span>
            </div>
            <div className="round-track" aria-hidden="true">
              {steps.map((s, i) => <span key={s.id} className={i === current ? "now" : s.picked || seen.includes(s.id) ? "past" : ""} />)}
            </div>
            <div className="round-slide" key={step.id}>
              {step.card}
              {step.hidden && (
                <button type="button" className="round-next" onClick={() => setSeen([...seen, step.id])}>
                  {steps.slice(current + 1).some((s) => !s.picked && !seen.includes(s.id)) ? "Next question →" : "Finish"}
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="card stack round-done" role="status">
            <span className="round-check" aria-hidden="true">✓</span>
            <h2>All caught up!</h2>
            <p>{picked > 0 ? `${picked} ${picked === 1 ? "pick" : "picks"} saved for ${year}. You can change each pick until it closes.` : "Questions about you stay hidden."}</p>
            <button type="button" onClick={() => change(false)}>See all calls</button>
          </div>
        ))}
      </div>
      <div id="all-panel" role="tabpanel" aria-labelledby="all-tab" hidden={playing}>{!playing && children}</div>
    </div>
  );
}
