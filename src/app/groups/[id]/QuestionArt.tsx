import { callTheme } from "@/lib/call-theme";

const art = {
  love: <path fill="#ff6389" d="M24 41 6 23C-3 11 14 0 24 13 34 0 51 11 42 23Z"/>,
  travel: <path fill="#80c7ff" d="m5 25 36-20 1 6-12 12 6 15-5 4-10-13-9 6-1 6-4 1-1-10Z"/>,
  work: <><path d="M17 16V9h14v7"/><rect x="5" y="15" width="38" height="25" rx="5" fill="#ffa85b"/><path d="M6 23q18 12 36 0M24 27v6"/></>,
  chat: <><path fill="#71dcd9" d="M5 16Q5 7 15 7h18q10 0 10 10v8q0 10-10 10h-9L11 43v-9q-6-2-6-9Z"/><path d="M15 21h1m7 0h1m7 0h1" strokeWidth="5"/></>,
  sport: <><path d="M15 12H4q0 15 14 15m15-15h11q0 15-14 15M24 30v10m-9 1h18"/><path fill="#ffd075" d="M12 6h24q0 25-12 25T12 6Z"/></>,
  food: <><path fill="#ffd075" d="M4 14Q24 0 44 14L24 43Z"/><path d="M8 19q16-10 32 0"/><g fill="#ff6b4a" strokeWidth="1.6"><circle cx="20" cy="22" r="3"/><circle cx="29" cy="25" r="3"/></g></>,
  party: <><path fill="#ff9168" d="m5 43 10-30 20 20Z"/><path d="m13 21 14 14m-17-6 9 9M25 14Q34 3 23 4m10 17q10-11 10-2M37 5v7m-4-4h8"/></>,
  wild: <><path fill="#d7f25a" d="m24 3 6 13 15 2-11 10 3 16-13-8-13 8 3-16L3 18l15-2Z"/><path d="M21 21v3m6-3v3"/></>,
};

export function QuestionArt({ text }: { text: string }) {
  const topic = callTheme(text);
  return <svg className="question-art" data-topic={topic} viewBox="0 0 48 48" aria-hidden="true"
    fill="none" stroke="#17201b" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">{art[topic]}</svg>;
}
