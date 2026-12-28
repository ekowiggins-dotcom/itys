import { callTheme } from "@/lib/call-theme";

const art = {
  love: <path fill="#ff6389" d="M24 41 6 23C-3 11 14 0 24 13 34 0 51 11 42 23Z"/>,
  travel: <path fill="#80c7ff" d="m5 25 36-20 1 6-12 12 6 15-5 4-10-13-9 6-1 6-4 1-1-10Z"/>,
  work: <><path fill="none" stroke="#136846" d="M3 12 12 4l11 4 15-7m-6 0h6v6" strokeWidth="2"/><path d="M17 16V9h14v7"/><rect x="5" y="15" width="38" height="25" rx="5" fill="#ffa85b"/><path d="M6 23q18 12 36 0M24 27v6"/></>,
  chat: <><path fill="#71dcd9" d="M5 16Q5 7 15 7h18q10 0 10 10v8q0 10-10 10h-9L11 43v-9q-6-2-6-9Z"/><path d="M15 21h1m7 0h1m7 0h1" strokeWidth="5"/></>,
  sport: <><path d="M15 12H4q0 15 14 15m15-15h11q0 15-14 15M24 30v10m-9 1h18"/><path fill="#ffd075" d="M12 6h24q0 25-12 25T12 6Z"/></>,
  food: <><path fill="#ffd075" d="M4 14Q24 0 44 14L24 43Z"/><path d="M8 19q16-10 32 0"/><g fill="#ff6b4a" strokeWidth="1.6"><circle cx="20" cy="22" r="3"/><circle cx="29" cy="25" r="3"/></g></>,
  party: <><path fill="#ff9168" d="m5 43 10-30 20 20Z"/><path d="m13 21 14 14m-17-6 9 9M25 14Q34 3 23 4m10 17q10-11 10-2M37 5v7m-4-4h8"/></>,
  wild: <><path fill="#d7f25a" d="m24 3 6 13 15 2-11 10 3 16-13-8-13 8 3-16L3 18l15-2Z"/><path d="M21 21v3m6-3v3"/></>,
};

function Palm() {
  return <g fill="#07563c">
    <path d="M-32 94Q3 52 0 0Q12 51-18 94Z"/>
    <path d="M0 1Q-28-12-54 19L-38 13l4-7-1 6 12-3 3-5 1 4Z
      M0 0Q-42-4-30 42l5-17 2 3 3-9 1 4Q-13 9 0 4Z
      M0 1Q-10-33-45-25l13 6 8 1-5 2 9 4 6-1-3 3Z
      M0 0Q-9-27 23-37L14-25l-6 1 3 2Z
      M0 1Q18-30 51-11l-15 1-8-4 3 5-10 2-5-4 1 5Z
      M0 0Q35-12 39 25l-11-9-2-8-2 5-8-5-1-4-1 3Z
      M0 0Q27 3 14 37L9 21l1-6-3 3Z"/>
  </g>;
}

function Beach() {
  return <svg viewBox="0 0 150 150" className="beach" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
    <circle cx="100" cy="80" r="52" fill="#ffb431"/>
    <path d="M12 42q8-3 13 4 3-9 14-11-9 5-13 16-5-7-14-9M35 65q6-4 10 0 3-6 11-6-7 3-10 10-6-5-11-4" fill="#07563c"/>
    <path d="M12 116q36-23 78-14t60-16v64H12Z" fill="#91c94b"/>
    <path d="M0 130q55-22 150-22v42H0Z" fill="#20af7b"/>
    <g transform="translate(93 48) rotate(7)"><Palm /></g>
    <g transform="translate(143 84) scale(-.64 .64)"><Palm /></g>
    <path fill="#07563c" d="M0 150Q72 110 150 125V150Z"/>
  </svg>;
}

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
    {kosovo && <Stars />}
    <g transform="rotate(33 52 66)" stroke="#102052" strokeWidth="3" strokeLinejoin="round">
      <path fill="#ffcb57" d="M40 61h24l-5 49H45Z"/>
      <path d="M54 65v40" stroke="white" opacity=".65"/>
      <circle cx="52" cy="50" r="21" fill="#ffce60"/>
      <path d="M33 43q19 7 38 0M32 52q20 8 40 0M36 61q16 7 32 0M46 30q-11 20 0 39M58 30q11 20 0 39" fill="none" strokeWidth="1.6"/>
      <rect x="29" y="47" width="46" height="7" rx="3" fill="#fff3bd"/>
    </g>
    <path d="M8 78v-9m8 12V61m8 13v-8m48 29V76m8 23V68m8 24V79m8 6V75" fill="none" stroke="#ffe071" strokeWidth="4" strokeLinecap="round"/>
  </>;
}

const scenes = {
  festival: <Stage kosovo />,
  concert: <Stage kosovo={false} />,
  kosovo: <><Stars/><path fill="#ffd05b" d="m49 34 7 9 9 1 4 11 10 4-2 7 9 6-12 9-8-1-9 6-7-3-5 16-8-10-2-12-17-7 6-14 10 1 2-10Z"/></>,
  wedding: <>
    <g transform="rotate(15 50 65)">
      <circle cx="50" cy="69" r="29" fill="none" stroke="#9d5712" strokeWidth="11"/>
      <circle cx="50" cy="69" r="29" fill="none" stroke="#ffca50" strokeWidth="7"/>
      <path d="M25 68q1-12 12-19" stroke="white" strokeWidth="3" fill="none"/>
      <path fill="#ccfaff" stroke="#163553" strokeWidth="2.5" d="M25 25 36 12h28l11 13-25 23Z"/>
      <path fill="white" stroke="#163553" strokeWidth="1.6" d="m36 12 6 13 8-13 8 13 6-13M25 25h50M42 25l8 23 8-23"/>
    </g>
    <path fill="#a95e13" d="M18 12Q20 25 30 26Q19 28 18 41Q16 28 6 26Q16 25 18 12M87 75Q88 84 97 85Q89 87 87 96Q85 87 78 85Q85 84 87 75"/>
  </>,
  social: <g transform="rotate(10 50 60)">
    <g fill="none" stroke="white" strokeWidth="5">
      <rect x="18" y="14" width="68" height="68" rx="20"/>
      <circle cx="52" cy="48" r="16"/>
    </g>
    <circle cx="72" cy="28" r="4" fill="white"/>
    <path d="M14 66h48q8 0 8 8v18q0 8-8 8H45l-8 9-8-9H14q-8 0-8-8V74q0-8 8-8" fill="#fa2855" stroke="white" strokeWidth="2"/>
    <g fill="white"><circle cx="28" cy="78" r="5"/><path d="M18 92q0-9 10-9t10 9Z"/></g>
    <path stroke="white" d="M45 83h13m-6.5-6.5v13" strokeWidth="3.5" strokeLinecap="round"/>
  </g>,
};

export function QuestionCover({ text, children }: { text: string; children: React.ReactNode }) {
  const topic = callTheme(text);
  return <div className="question-cover question-art" data-topic={topic}>
    {children}
    {topic === "holiday" ? <Beach /> : topic in scenes ? (
      <svg className="banner-scene" viewBox="0 0 102 116" aria-hidden="true">
        {scenes[topic as keyof typeof scenes]}
      </svg>
    ) : topic in flags ? (
      <svg className="country" viewBox="10 0 40 30" preserveAspectRatio="none" aria-hidden="true">
        {flags[topic as keyof typeof flags]}
      </svg>
    ) : (
      <svg className="doodle" viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="#17201b"
        strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">{art[topic as keyof typeof art]}</svg>
    )}
  </div>;
}
