import { CtaBand } from '../components/CtaBand';
import { Phone } from '../components/Phone';
import { usePageTitle } from '../components/usePageTitle';

const SETUP = [
  ['Tell us about your floor', 'Your activities, how many tables, consoles or rigs, and how you price them: per minute, per hour, fixed slots, peak hours.'],
  ['We set up your venue', 'Your stations, prices, menu and staff logins, on your own booking link. You check it over before it goes live.'],
  ['Print your QR codes', 'One for each table or zone. Add the booking link to your website, Google profile and Instagram bio.'],
  ['Go live', 'Players start booking. Your counter, floor and kitchen each get their own screen.'],
];

const JOURNEY = [
  ['Scan or tap the link', 'At the venue they scan the QR on the table. From home they open your booking link.'],
  ['Pick a station and a time', 'They see what’s free right now, choose a station and how long, and see the price before paying.'],
  ['Pay their way', 'UPI, card or netbanking through Razorpay, or pay at the counter and staff confirm it.'],
  ['Check in on arrival', 'Booked from outside? The station is held and their time starts when they tap “I’m here”.'],
  ['Play, add time, order food', 'A countdown on their phone. Add time or order food without getting up.'],
  ['Wrap up', 'They get a receipt, the station shows as free, and the next player in the queue is called.'],
];

export default function HowItWorks() {
  usePageTitle('How it works');
  return (
    <>
      <section>
        <div className="container-page pb-4 pt-16 md:pt-28">
          <h1 className="max-w-3xl text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.25rem]">How Joyrack works</h1>
          <p className="mt-5 max-w-2xl text-lg text-mute">Getting your venue on Joyrack, and what a booking looks like from the player’s side.</p>
        </div>
      </section>

      <section className="container-page section" aria-labelledby="setup-h">
        <h2 id="setup-h" className="text-3xl leading-[1.05] text-ink sm:text-5xl">Getting set up</h2>
        <ol className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {SETUP.map(([t, b], i) => (
            <li key={t} className="rounded-3xl border border-line bg-deck p-6">
              <span className="figure text-base text-mute">{i + 1}</span>
              <h3 className="mt-5 text-lg text-ink">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mute">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="container-page section grid gap-12 lg:grid-cols-[1.2fr_0.8fr] lg:items-start" aria-labelledby="journey-h">
        <div>
          <h2 id="journey-h" className="text-3xl leading-[1.05] text-ink sm:text-5xl">A booking, start to finish</h2>
          <ol className="mt-10">
            {JOURNEY.map(([t, b], i) => (
              <li key={t} className="relative flex gap-5 pb-9 last:pb-0">
                {i < JOURNEY.length - 1 && <span className="absolute left-[17px] top-10 h-[calc(100%-2.5rem)] w-px bg-line" aria-hidden />}
                <span className="figure flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line bg-deck text-sm text-ink">{i + 1}</span>
                <div className="pt-1">
                  <h3 className="font-sans text-base font-medium tracking-normal text-ink">{t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-mute">{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-4 lg:sticky lg:top-24">
          <Phone src="/screens/phone-book.webp" alt="Choosing a station and duration" />
          <Phone src="/screens/phone-held.webp" alt="Station held with an I am here button" className="mt-10" />
        </div>
      </section>

      <section className="container-page section" aria-labelledby="need-h">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          <h2 id="need-h" className="text-3xl leading-[1.05] text-ink sm:text-5xl lg:col-span-4">What you need</h2>
          <ul className="divide-y divide-line border-y border-line lg:col-span-8">
            <li className="grid gap-1 py-6 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] sm:gap-8"><span className="font-medium text-ink">A phone, tablet or PC at the counter.</span><span className="text-mute">Joyrack runs in the browser.</span></li>
            <li className="grid gap-1 py-6 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] sm:gap-8"><span className="font-medium text-ink">Wi-Fi or mobile data.</span><span className="text-mute">Timers and bookings update live.</span></li>
            <li className="grid gap-1 py-6 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] sm:gap-8"><span className="font-medium text-ink">A Razorpay account</span><span className="text-mute">if you want online payments. Cash at the counter works without one.</span></li>
            <li className="grid gap-1 py-6 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] sm:gap-8"><span className="font-medium text-ink">Printed QR codes.</span><span className="text-mute">We give you a code for each table or zone.</span></li>
          </ul>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
