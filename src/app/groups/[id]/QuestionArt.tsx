import { callTheme } from "@/lib/call-theme";

const art = {
  travel: <path fill="#80c7ff" d="m5 25 36-20 1 6-12 12 6 15-5 4-10-13-9 6-1 6-4 1-1-10Z"/>,
  chat: <><path fill="#71dcd9" d="M5 16Q5 7 15 7h18q10 0 10 10v8q0 10-10 10h-9L11 43v-9q-6-2-6-9Z"/><path d="M15 21h1m7 0h1m7 0h1" strokeWidth="5"/></>,
  sport: <><path d="M15 12H4q0 15 14 15m15-15h11q0 15-14 15M24 30v10m-9 1h18"/><path fill="#ffd075" d="M12 6h24q0 25-12 25T12 6Z"/></>,
  food: <><path fill="#ffd075" d="M4 14Q24 0 44 14L24 43Z"/><path d="M8 19q16-10 32 0"/><g fill="#ff6b4a" strokeWidth="1.6"><circle cx="20" cy="22" r="3"/><circle cx="29" cy="25" r="3"/></g></>,
  party: <><path fill="#ff9168" d="m5 43 10-30 20 20Z"/><path d="m13 21 14 14m-17-6 9 9M25 14Q34 3 23 4m10 17q10-11 10-2M37 5v7m-4-4h8"/></>,
  wild: <><path fill="#d7f25a" d="m24 3 6 13 15 2-11 10 3 16-13-8-13 8 3-16L3 18l15-2Z"/><path d="M21 21v3m6-3v3"/></>,
};

const flags = {
  uk: <>
    <rect width="60" height="30" fill="#012169"/>
    <path d="M0 0 60 30M60 0 0 30" stroke="white" strokeWidth="6"/>
    <path d="M0 0 30 15H25.528L0 2.236ZM60 0 30 15V12.764L55.528 0ZM60 30 30 15h4.472L60 27.764ZM0 30 30 15v2.236L4.472 30Z" fill="#c8102e"/>
    <path d="M30 0V30M0 15H60" stroke="white" strokeWidth="10"/>
    <path d="M30 0V30M0 15H60" stroke="#c8102e" strokeWidth="6"/>
  </>,
  turkey: <>
    <rect width="60" height="30" fill="#e30a17"/>
    <circle cx="28" cy="15" r="8" fill="white"/><circle cx="30" cy="15" r="6.4" fill="#e30a17"/>
    <path fill="white" d="m32 15 7.2-2.35-4.45 6.15v-7.6l4.45 6.15Z"/>
  </>,
  germany: <><path fill="black" d="M0 0h60v10H0Z"/><path fill="#d00" d="M0 10h60v10H0Z"/><path fill="#ffce00" d="M0 20h60v10H0Z"/></>,
  italy: <><path fill="#009246" d="M0 0h23v30H0Z"/><path fill="#ce2b37" d="M37 0h23v30H37Z"/></>,
  france: <><path fill="#002395" d="M0 0h23v30H0Z"/><path fill="#ed2939" d="M37 0h23v30H37Z"/></>,
};

function Stars() {
  return <g fill="white">
    {[[10, 28], [25, 19], [42, 14], [60, 14], [77, 19], [92, 28]].map(([x,y]) =>
      <path key={x} transform={`translate(${x} ${y})`} d="M0-6 1.6-2 6-2 2.5 1 4 5 0 2.6-4 5-2.5 1-6-2-1.6-2Z"/>)}
  </g>;
}

function Stage({ kosovo }: { kosovo: boolean }) {
  return <>
    {kosovo && <g stroke="none"><Stars /></g>}
    <path d="M33 85C1 100 40 114 52 102S31 95 56 106Q74 114 110 92" stroke="#fff3cb" strokeWidth="2.4"/>
    <path d="M46 48 66 63 33 90 24 82Z" fill="#ffbd51"/>
    <path d="m30 79 7 6m-4-10 8 7m13-23L40 72"/>
    <path d="M47 43C59 21 92 34 81 55S35 65 47 43" fill="#fff3cb"/>
    <path d="M47 39Q51 53 77 62L74 66Q46 54 44 43Z" fill="#ffbd51"/>
    <path strokeWidth="1.45" d="m56 36 19 16M63 34l16 13m-9-12 9 7m-14-5-7 7m14-4-9 8m13-4-8 8m11-2-6 6"/>
    <path stroke="#ffcf62" d="m20 34 12 9m-16 3 11 2m60 25 8 4m-15 1 5 7"/>
  </>;
}

const scenes = {
  festival: <Stage kosovo />,
  concert: <Stage kosovo={false} />,
  kosovo: <g stroke="none"><Stars/><path fill="#ffd05b" d="m49 34 7 9 9 1 4 11 10 4-2 7 9 6-12 9-8-1-9 6-7-3-5 16-8-10-2-12-17-7 6-14 10 1 2-10Z"/></g>,
  holiday: <>
    <path fill="#ff914c" stroke="none" d="M6 64C5 39 43 35 48 59S8 91 6 64"/>
    <path d="M4 86q18-6 41-3t55-5M11 92l15-1m9 5 18-3m-33 7 8-1" stroke="#167860"/>
    <path fill="#197951" d="M17 116q24-31 54-27l39-5v36H17Z" stroke="none"/>
    <path fill="#123c35" d="M79 97C59 75 57 52 59 35Q59 65 87 96Z"/>
    <path fill="#168552" d="M58 36Q26 13 5 44L24 37l4-5 1 4 10-3-2 3Q49 33 58 36Q27 40 30 69L41 53l3-7 1 4 13-14Q47 57 65 67L62 51l-3-4 3-1-4-10Q79 37 95 58Q96 35 58 36Q78 24 99 32Q81 10 58 36Q67 18 84 5Q60 5 58 36Q53 12 23 9Q48 22 58 36Z"/>
    <path strokeWidth="1.4" d="M47 31q-15-5-25 0m60 12-15-6M68 71l-6 2m10 5-6 2m10 4-4 2M3 77l12-1m62 28 12-4m-24 9 7-3"/>
  </>,
  work: <>
    <path d="M18 103q31-1 73-2" strokeWidth="1.3"/>
    <path d="M43 72Q35 93 22 95l-4-4M58 69l7 26h10" strokeWidth="4"/>
    <path fill="#192922" d="M24 94Q9 78 8 89l12 11Zm38 2 1 6h22q-3-8-23-6"/>
    <g transform="rotate(-11 48 53)">
      <path d="M37 36q-4-17 7-17h11q8 1 6 16l-5 1q2-12-3-12h-9q-4 1-2 12Z" fill="#ffb161"/>
      <path d="m17 34 65-2q5 0 5 6l-2 36-63 2q-6 0-5-7Z" fill="#f68b42"/>
      <path d="m17 34-6 4 1 37 10 1-4-5Z" fill="#254737"/>
      <path d="M17 35q30-3 69-2l-1 15q-31 11-67 4Z" fill="#ffbf65"/>
      <path d="m47 49 10-1-1 12-8 1Z" fill="#fff3cc"/>
      <path d="m72 69 7-6m-2 6 3-3M30 37l16-1" strokeWidth="1.3"/>
    </g>
    <path d="M6 54h7M2 62l6-1m80-41 7-8m-4 14 9-4"/>
  </>,
  love: <g transform="rotate(-12 50 60)">
    <path d="M10 48 48 17q4-3 9 2l34 28-3 45-79-3Z" fill="#fa887d"/>
    <path d="m21 64 2-33 55 1 1 39Z" fill="#fff8e7"/>
    <path fill="#ed4359" d="M50 62C29 52 37 34 50 44 64 30 74 50 50 62Z"/>
    <path d="M10 48q22 9 42 24l39-25-3 45-79-3Z" fill="#fff8e7"/>
    <path d="M10 88q33-22 40-23t38 26" fill="#ffd5c2"/>
    <path d="m18 84 8-5m-3 6 6-4m48-2 7 5M11 29l-6-7m12 3-1-11m69 21 9-6" strokeWidth="1.7"/>
  </g>,
  social: <>
    <g transform="rotate(9 52 60)">
      <path fill="#ef6943" d="m23 15 54 1 4 78q1 9-8 9l-46-1q-8 0-8-9V23Z"/>
      <path fill="#fff5df" d="M24 11q24-2 47 0 6 0 6 7v73q0 8-7 8l-45-1q-8 0-8-8l1-71q0-7 6-8Z"/>
      <path d="m41 16 12 0m-14 76 15 0"/>
      <path d="M23 22q24-1 48 1l1 50-49-1Z" fill="#ff925f"/>
      <path d="M24 47q30-5 47-18l1 44-49-1Z" fill="#eb507d" stroke="none"/>
      <path d="M24 60q18-2 47-20v32H24Z" fill="#8e4396" stroke="none"/>
      <path d="M46 60C19 44 33 30 46 40 60 28 76 43 46 60Z" fill="#fff9ee"/>
      <path d="M23 79h28m-28 5h18" strokeWidth="1.6"/>
    </g>
    <path d="M65 61q11-2 30 0l2 21-11 1-7 8-1-8H64Z" fill="#ffba53"/>
    <path d="M80 66v11m-6-5 12-1M5 29l9 5m-12 6 9 1m77-16 8-7"/>
  </>,
  wedding: <>
    <path fill="#295944" d="M18 69 10 31q-1-8 8-11 23-7 49-7 7 1 8 9l10 36Z"/>
    <path fill="#fff8df" d="m24 64-9-32q-2-5 6-7 24-6 44-7 5 0 6 7l7 30Z"/>
    <path d="m18 69 54-16 21 16-4 23-51 12-19-11Z" fill="#296448"/>
    <path d="m18 69 54-16 21 16-54 13Z" fill="#669164"/>
    <path d="m39 82-1 21-19-10-1-24Z" fill="#163b31"/>
    <path d="m60 79 10-2-1 7-9 3Z" fill="#ffca51"/>
    <path d="M35 71Q51 66 77 64" strokeWidth="4"/>
    <path d="M43 68C30 39 65 32 68 64" strokeWidth="8"/>
    <path d="M43 68C30 39 65 32 68 64" stroke="#ffbe34" strokeWidth="4"/>
    <path d="m35 36 5-9 15-3 8 6-11 16Z" fill="#b2e6ec"/>
    <path d="m35 36 28-6m-23-3 12 19 3-22M79 12l4-8m2 15 11-6m-8 13 9-1" strokeWidth="1.6"/>
  </>,
};

export function QuestionCover({ text, children }: { text: string; children: React.ReactNode }) {
  const topic = callTheme(text);
  return <div className="question-cover question-art" data-topic={topic}>
    {children}
    {topic in scenes ? (
      <svg className="banner-scene" viewBox="0 0 102 116" stroke="#192922" strokeWidth="2.35" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {scenes[topic as keyof typeof scenes]}
      </svg>
    ) : topic in flags ? (
      <svg className="country" viewBox="10 0 40 30" preserveAspectRatio="none" aria-hidden="true">
        {flags[topic as keyof typeof flags]}
      </svg>
    ) : (
      <svg className="doodle" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="#17201b"
        strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">{art[topic as keyof typeof art]}</svg>
    )}
  </div>;
}
