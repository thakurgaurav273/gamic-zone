import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { CtaBand } from '../components/CtaBand';
import { usePageTitle } from '../components/usePageTitle';

const PLANS = [
  {
    name: 'Starter',
    for: 'One venue getting off paper',
    features: ['QR and website bookings', 'Live session timers and add time', 'Check-in holds for remote bookings', 'Waiting queue', 'UPI, card and counter payments', 'Digital receipts'],
  },
  {
    name: 'Pro',
    for: 'A busy venue with a kitchen',
    highlight: true,
    features: ['Everything in Starter', 'Food ordering to the station', 'Kitchen screen', 'Inventory and stock tracking', 'Revenue reports and CSV export', 'Separate staff, kitchen and owner logins'],
  },
  {
    name: 'Multi-venue',
    for: 'Groups with more than one branch',
    soon: true,
    features: ['Everything in Pro', 'Several branches under one account', 'Your own booking domain per venue', 'Reports across all branches'],
  },
];

const FAQ = [
  ['Do players need to download an app?', 'No. Joyrack runs in the browser. Players scan a QR code or open your link, and can sign in with their phone number if they want their history on every device.'],
  ['Which payments do you support?', 'Online payments go through Razorpay: UPI, cards and netbanking. Players can also choose to pay at the counter, and staff confirm it in one tap.'],
  ['What hardware do I need?', 'Any phone, tablet or PC with a browser for the counter and the kitchen. There’s nothing to install on your gaming stations.'],
  ['Can I export my data?', 'Yes. Revenue and inventory export to CSV, so your accountant gets what they need.'],
  ['What does it cost?', 'It depends on your number of stations and which plan you need. Book a demo and we’ll give you a price for your venue.'],
];

export default function Pricing() {
  usePageTitle('Pricing');
  return (
    <>
      <section>
        <div className="container-page pb-4 pt-16 md:pt-28">
          <h1 className="max-w-3xl text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.25rem]">Plans for every size of floor</h1>
          <p className="mt-5 max-w-2xl text-lg text-mute">Priced for your venue, based on how many stations you run. Book a demo and we’ll put a number on it.</p>
        </div>
      </section>

      <section className="container-page section" aria-label="Plans">
        <ul className="grid gap-4 lg:grid-cols-3">
          {PLANS.map((p) => (
            <li key={p.name} className={`flex flex-col rounded-3xl border p-7 ${p.highlight ? 'border-signal/40 bg-deck' : 'border-line bg-deck'}`}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-xl text-ink">{p.name}</h2>
                {p.highlight && <span className="text-sm text-mute">Most venues</span>}
                {p.soon && <span className="rounded-md bg-ember/15 px-2 py-1 text-xs font-semibold text-ember">Early access</span>}
              </div>
              <p className="mt-1 text-sm text-mute">{p.for}</p>
              <p className="mt-6 font-display text-3xl text-ink">Price on request</p>
              <ul className="mt-6 flex-1 space-y-3">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-3 text-sm text-ink">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-mute" strokeWidth={1.5} aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              <Link to={`/contact?plan=${encodeURIComponent(p.name)}`} className={`mt-8 w-full ${p.highlight ? 'btn-primary' : 'btn-ghost'}`}>
                {p.soon ? 'Ask about early access' : `Get a price for ${p.name}`}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="container-page section grid gap-10 lg:grid-cols-[0.8fr_1.2fr]" aria-labelledby="faq-h">
        <h2 id="faq-h" className="text-3xl leading-[1.05] text-ink sm:text-5xl">Questions venues ask</h2>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {q}
                <span className="text-xl leading-none text-mute transition-transform group-open:rotate-45" aria-hidden>+</span>
              </summary>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-mute">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <CtaBand title="Get a price for your venue" body="Tell us how many stations you run and we’ll come back with a plan and a price." />
    </>
  );
}
