import { useEffect, useRef, useState } from 'react';

type State = 'playing' | 'free' | 'held' | 'low';
interface Station {
  id: string;
  name: string;
  kind: string;
  state: State;
  secondsLeft: number;
  holdUntil?: string;
}

const START: Station[] = [
  { id: 'p1', name: 'PS5 1', kind: 'PlayStation', state: 'playing', secondsLeft: 42 * 60 + 18 },
  { id: 'p2', name: 'PS5 2', kind: 'PlayStation', state: 'free', secondsLeft: 0 },
  { id: 't1', name: 'Table 1', kind: 'Snooker', state: 'low', secondsLeft: 4 * 60 + 51 },
  { id: 't2', name: 'Table 2', kind: 'Snooker', state: 'held', secondsLeft: 0, holdUntil: '7:45 pm' },
  { id: 'r1', name: 'Rig 1', kind: 'Racing sim', state: 'playing', secondsLeft: 18 * 60 + 2 },
  { id: 'p3', name: 'PS5 3', kind: 'PlayStation', state: 'free', secondsLeft: 0 },
];

/** A scripted evening on the floor, one event every few seconds, then it loops. */
const SCRIPT: { id: string; to: Partial<Station>; note: string }[] = [
  { id: 'p2', to: { state: 'playing', secondsLeft: 60 * 60 }, note: 'Rahul booked PS5 2 for 1 hr, paid ₹120 by UPI' },
  { id: 't2', to: { state: 'playing', secondsLeft: 90 * 60, holdUntil: undefined }, note: 'Table 2 checked in. Their 1.5 hr starts now' },
  { id: 't1', to: { state: 'playing', secondsLeft: 34 * 60 + 51 }, note: 'Table 1 added 30 min from their phone' },
  { id: 'p3', to: { state: 'held', secondsLeft: 0, holdUntil: '8:10 pm' }, note: 'Sneha booked PS5 3 from home. Held until 8:10 pm' },
  { id: 'r1', to: { state: 'free', secondsLeft: 0 }, note: 'Rig 1 finished. Next in the queue has been notified' },
  { id: 'p1', to: { state: 'low', secondsLeft: 4 * 60 + 40 }, note: 'Masala fries and 2 cold coffees sent to PS5 1' },
];

const fmt = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
};

const tone: Record<State, { dot: string; label: string; text: string; live?: boolean }> = {
  playing: { dot: 'bg-signal', label: 'Playing', text: 'text-ink', live: true },
  low: { dot: 'bg-ember', label: 'Ending soon', text: 'text-ember', live: true },
  held: { dot: 'bg-mute/60', label: 'Held for check-in', text: 'text-mute' },
  free: { dot: 'bg-free', label: 'Ready to book', text: 'text-free' },
};

/** Food on the floor is the café's moment: those notes are set in crema. */
const isFood = (note: string) => /order|fries|coffee|rolls|sent to/i.test(note);

export function StationBoard() {
  const [stations, setStations] = useState(START);
  const [feed, setFeed] = useState<{ key: number; note: string }[]>([
    { key: 0, note: 'Arjun ordered paneer rolls to Table 1' },
  ]);
  const step = useRef(0);

  // Clocks
  useEffect(() => {
    const t = setInterval(() => {
      setStations((list) =>
        list.map((s) => {
          if (s.state !== 'playing' && s.state !== 'low') return s;
          const left = Math.max(0, s.secondsLeft - 1);
          return { ...s, secondsLeft: left, state: left > 0 && left <= 300 ? 'low' : left === 0 ? 'free' : 'playing' };
        }),
      );
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // Floor events
  useEffect(() => {
    const t = setInterval(() => {
      const ev = SCRIPT[step.current % SCRIPT.length];
      step.current += 1;
      setStations((list) => list.map((s) => (s.id === ev.id ? { ...s, ...ev.to } : s)));
      setFeed((f) => [{ key: step.current, note: ev.note }, ...f].slice(0, 3));
      if (step.current % SCRIPT.length === 0) setTimeout(() => setStations(START), 1500);
    }, 3800);
    return () => clearInterval(t);
  }, []);

  const free = stations.filter((s) => s.state === 'free').length;

  return (
    <figure className="relative" aria-label="Example: a live station board in Joyrack">
      <div className="rounded-3xl border border-line bg-deck p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2.5 text-sm text-ink">
            <span className="dot live bg-signal" aria-hidden />
            Floor, live
          </p>
          <p className="text-sm text-mute">
            <span className="figure text-ink">{free}</span> free of <span className="figure">{stations.length}</span>
          </p>
        </div>

        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {stations.map((s) => {
            const t = tone[s.state];
            return (
              <li key={`${s.id}-${s.state}`} className="flip-in rounded-2xl border border-line bg-night p-4 lg:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-ink">{s.name}</span>
                  <span className={`dot ${t.dot} ${t.live ? 'live' : ''}`} aria-hidden />
                </div>
                <p className="mt-0.5 text-xs text-mute">{s.kind}</p>
                <p className={`figure mt-5 text-[1.6rem] leading-none lg:mt-10 lg:text-[2rem] ${t.text}`}>
                  {s.state === 'playing' || s.state === 'low' ? fmt(s.secondsLeft) : s.state === 'held' ? s.holdUntil : 'Free'}
                </p>
                <p className="mt-1.5 text-xs text-mute">{t.label}</p>
              </li>
            );
          })}
        </ul>

        <ul className="mt-5 space-y-2 border-t border-line pt-4" aria-live="polite">
          {feed.map((f, i) => (
            <li
              key={f.key}
              className={`flip-in flex items-start gap-3 text-sm ${isFood(f.note) ? 'text-ember' : i === 0 ? 'text-ink' : 'text-mute'} ${i > 0 ? 'opacity-70' : ''}`}
            >
              <span className="figure w-10 shrink-0 text-xs leading-5 text-mute">{i === 0 ? 'now' : `${i * 4} min`}</span>
              {f.note}
            </li>
          ))}
        </ul>
      </div>
      <figcaption className="sr-only">Sample data showing stations playing, free and held, with recent floor activity.</figcaption>
    </figure>
  );
}
