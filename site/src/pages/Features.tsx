import { Check } from 'lucide-react';
import { Phone } from '../components/Phone';
import { CtaBand } from '../components/CtaBand';
import { usePageTitle } from '../components/usePageTitle';

const SECTIONS = [
  {
    id: 'booking',
    short: 'Booking',
    title: 'Booking that shows what’s actually free',
    body: 'Players see each station as free or in use before they choose. They pick a time, see the price, and pay.',
    points: ['QR codes per table or zone, plus a link for your website', 'Per-minute, hourly or fixed pricing, with peak-hour rates', 'Join the queue automatically when everything is taken'],
    img: '/screens/phone-book.webp',
    alt: 'Choosing a PS5 station and a duration with prices',
  },
  {
    id: 'check-in',
    short: 'Check-in',
    title: 'Held stations for people on their way',
    body: 'Book from home and the station is held. Their time starts when they tap “I’m here”, or automatically when the hold runs out, so nobody pays for time spent in traffic.',
    points: ['Hold window you choose, 30 minutes by default', 'Staff can start a held session from the counter', 'Bookings made at the venue start straight away'],
    img: '/screens/phone-held.webp',
    alt: 'A held station with a countdown and an I am here button',
  },
  {
    id: 'sessions',
    short: 'Sessions',
    title: 'Sessions that run themselves',
    body: 'A countdown on the player’s phone and on your screen. Five minutes before the end they get a nudge to add time, and they can do it without leaving the station.',
    points: ['Add time and order food from the timer', 'Staff can pause and resume for breaks', 'A digital receipt at the end, ready to share'],
    img: '/screens/phone-session.webp',
    alt: 'A live session with time left, add time and order food',
  },
  {
    id: 'food',
    short: 'Food',
    title: 'Food and drinks to the station',
    body: 'Your menu on their phone, sorted by category. Orders land on a kitchen screen with the table or station, and players see when it’s being made and when it’s ready.',
    points: ['Menu, categories and availability managed by your staff', 'Kitchen screen for your chef', 'Pay online or at the counter'],
    img: '/screens/phone-menu.webp',
    alt: 'Food and drinks menu with categories and add buttons',
  },
  {
    id: 'accounts',
    short: 'Player accounts',
    title: 'Regulars who come back',
    body: 'Players can sign in with their phone number and a one-time code. Every booking, timer and receipt follows them to any device. No passwords.',
    points: ['Phone sign-in, no app download', 'Booking history across devices', 'Details filled in on every booking'],
    img: '/screens/phone-bookings.webp',
    alt: 'Signed-in bookings list with a live session and history',
  },
];

const STAFF = [
  ['Live session board', 'Every station, its timer and who’s on it.'],
  ['Approvals and queue', 'Confirm counter payments and call the next player.'],
  ['Walk-ins', 'Start a session for someone at the desk in seconds.'],
  ['Menu and pricing', 'Change prices, peak rates and what’s on the menu.'],
  ['Inventory', 'Track stock and equipment, with CSV import and export.'],
  ['Revenue', 'Takings by day and activity, exportable for your accountant.'],
  ['Roles', 'Separate logins for owners, floor staff and the kitchen.'],
  ['Order history', 'Every food order and its status, searchable.'],
];

export default function Features() {
  usePageTitle('Features');
  return (
    <>
      <section className="haze">
        <div className="container-page pb-6 pt-14 md:pt-20">
          <h1 className="max-w-3xl text-[2.2rem] font-bold leading-[1.06] text-ink sm:text-5xl">Built for how a gaming café actually runs</h1>
          <p className="mt-5 max-w-2xl text-lg text-mute">
            One system for the player’s phone, your floor staff and your kitchen. Here’s what each part does.
          </p>
          <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="rounded-md border border-line px-3 py-1.5 text-sm text-mute hover:border-signal/50 hover:text-ink">
                {s.short}
              </a>
            ))}
            <a href="#staff" className="rounded-md border border-line px-3 py-1.5 text-sm text-mute hover:border-signal/50 hover:text-ink">For your staff</a>
          </nav>
        </div>
      </section>

      <div className="container-page mt-12 space-y-24 md:space-y-32">
        {SECTIONS.map((s, i) => (
          <section key={s.id} id={s.id} className="grid scroll-mt-24 items-center gap-10 md:grid-cols-2 md:gap-16" aria-labelledby={`${s.id}-h`}>
            <div className={i % 2 ? 'md:order-2' : ''}>
              <h2 id={`${s.id}-h`} className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{s.title}</h2>
              <p className="mt-4 leading-relaxed text-mute">{s.body}</p>
              <ul className="mt-6 space-y-3">
                {s.points.map((p) => (
                  <li key={p} className="flex gap-3 text-sm text-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <div className={`flex justify-center ${i % 2 ? 'md:order-1' : ''}`}>
              <Phone src={s.img} alt={s.alt} className="w-full max-w-[17rem]" />
            </div>
          </section>
        ))}

        <section id="staff" className="scroll-mt-24" aria-labelledby="staff-h">
          <h2 id="staff-h" className="max-w-2xl text-2xl font-bold leading-tight text-ink sm:text-3xl">For your staff and the owner</h2>
          <p className="mt-4 max-w-2xl text-mute">A separate staff app for the counter, the kitchen and the back office.</p>
          <dl className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
            {STAFF.map(([t, b]) => (
              <div key={t} className="bg-deck p-6">
                <dt className="font-semibold text-ink">{t}</dt>
                <dd className="mt-1.5 text-sm text-mute">{b}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="grid items-center gap-10 md:grid-cols-[1fr_1.4fr]" aria-labelledby="desktop-h">
          <div>
            <h2 id="desktop-h" className="text-2xl font-bold leading-tight text-ink sm:text-3xl">On a phone, a tablet or the big screen</h2>
            <p className="mt-4 text-mute">The same app works on desktop, so players can book from a laptop and your counter can run on any PC.</p>
          </div>
          <div className="overflow-hidden rounded-2xl border border-line">
            <img src="/screens/desktop-book.webp" alt="Joyrack on desktop: booking a PS5 station with a live summary" loading="lazy" width={1440} height={900} className="block h-auto w-full" />
          </div>
        </section>
      </div>

      <CtaBand />
    </>
  );
}
