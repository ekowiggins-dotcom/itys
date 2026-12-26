import type { NewYearSeason } from "@/lib/season";

export function Sparks() {
  return (
    <svg className="new-year-sparks" viewBox="0 0 120 120" fill="none" strokeWidth="5" strokeLinecap="round" aria-hidden="true">
      <g stroke="var(--lime)">
        <path d="M60 34V14M60 86v20M34 60H14M86 60h20M42 42 28 28M78 42l14-14M42 78 28 92M78 78l14 14" />
      </g>
      <g stroke="var(--coral)">
        <path d="M50 36 43 19M70 36l7-17M50 84l-7 17M70 84l7 17M36 50l-17-7M84 50l17-7M36 70l-17 7M84 70l17 7" strokeWidth="3" />
      </g>
    </svg>
  );
}

/** The New Year edition's headline. Decoration is CSS and SVG only; children go under the text (e.g. a button). */
export function NewYearBanner({ season, children }: { season: NewYearSeason; children?: React.ReactNode }) {
  return (
    <div className="new-year">
      <Sparks />
      <p className="new-year-title">
        Call <span>{season.year}</span> before it happens.
      </p>
      <p className="new-year-text">
        {season.before
          ? `Make predictions for New Year’s Eve, ${season.year} or both. Add or remove questions, then invite friends to answer in secret.`
          : "Pick questions for January or the whole year. Add or remove questions, then invite friends to answer in secret."}
      </p>
      {children}
    </div>
  );
}
