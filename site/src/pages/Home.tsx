import { Link } from 'react-router-dom';
import { QrCode, Timer, ListOrdered, UtensilsCrossed, IndianRupee, BarChart3, MapPin, Smartphone } from 'lucide-react';
import { StationBoard } from '../components/StationBoard';
import { Phone } from '../components/Phone';
import { CtaBand } from '../components/CtaBand';
import { usePageTitle } from '../components/usePageTitle';

const FEATURES = [
  { icon: QrCode, title: 'Book from a QR or your website', body: 'A code on every table and a link on your site. Players pick a free station and pay from their phone.' },
  { icon: MapPin, title: 'Check in to start', body: 'Booked from home? The station is held and the clock starts when they arrive, not when they pay.' },
  { icon: Timer, title: 'Timers that run themselves', body: 'Every session counts down on the player’s phone and your screen. They add time without walking to the counter.' },
  { icon: ListOrdered, title: 'A queue that moves', body: 'When everything is full, players join a live queue and get called the moment a station frees up.' },
  { icon: UtensilsCrossed, title: 'Food to the station', body: 'Orders go straight to a kitchen screen with the table or station on them.' },
  { icon: IndianRupee, title: 'UPI, cards or cash', body: 'Online payments through Razorpay, or pay at the counter with staff confirming in one tap.' },
  { icon: BarChart3, title: 'Know your numbers', body: 'Revenue by activity and day, session history, inventory and stock levels, all exportable.' },
  { icon: Smartphone, title: 'Nothing to install', body: 'Runs in the browser on any phone, tablet or PC. Players sign in with their phone number if they want to.' },
];

export default function Home() {
  usePageTitle('');
  return (
    <>
      {/* Hero */}
      <section className="haze">
        <div className="container-page grid items-center gap-12 pb-16 pt-14 md:pt-20 lg:grid-cols-[1fr_1.05fr] lg:gap-16 lg:pb-24">
          <div>
            <h1 className="text-[2.4rem] font-bold leading-[1.04] text-ink sm:text-5xl lg:text-[3.6rem]">
              Every station booked, timed and paid for.
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg leading-relaxed text-mute">
              Joyrack runs bookings, queues, session timers and food orders for gaming cafés. Players book from a QR code or
              your website. Your staff see every station live.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/contact" className="btn-primary h-12 px-6 text-base">Book a demo</Link>
              <Link to="/how-it-works" className="btn-ghost h-12 px-6 text-base">How it works</Link>
            </div>
            <p className="mt-6 text-sm text-mute">For snooker, PlayStation, racing sims and anything else you rent by the minute.</p>
          </div>
          <StationBoard />
        </div>
      </section>

      {/* Player side */}
      <section className="container-page mt-8 md:mt-16" aria-labelledby="players-h">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div className="max-w-md">
            <h2 id="players-h" className="text-3xl font-bold leading-tight text-ink sm:text-4xl">What your players see</h2>
            <p className="mt-4 text-mute">
              A booking app that feels like it belongs in a gaming café. No download, no account to create. Scan, pick a station,
              pay, play.
            </p>
            <ul className="mt-6 space-y-3 text-sm text-ink">
              <li className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" aria-hidden />Live free and busy stations before they walk in</li>
              <li className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" aria-hidden />A countdown on their phone, with add time and order food one tap away</li>
              <li className="flex gap-3"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-signal" aria-hidden />Receipts and booking history, on any device</li>
            </ul>
          </div>
          <div className="grid grid-cols-3 items-end gap-3 sm:gap-5">
            <Phone src="/screens/phone-home.webp" alt="Joyrack player app: activities with free stations and prices" className="translate-y-6" />
            <Phone src="/screens/phone-book.webp" alt="Joyrack player app: choosing a station and duration" />
            <Phone src="/screens/phone-session.webp" alt="Joyrack player app: live session countdown with add time" className="translate-y-6" />
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="container-page mt-28" aria-labelledby="features-h">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h2 id="features-h" className="max-w-xl text-3xl font-bold leading-tight text-ink sm:text-4xl">Everything the front desk does, without the front desk queue</h2>
          <Link to="/features" className="text-sm font-semibold text-signal underline-offset-4 hover:underline">All features</Link>
        </div>
        <dl className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <dt>
                <f.icon className="h-5 w-5 text-signal" aria-hidden />
                <span className="mt-4 block font-semibold text-ink">{f.title}</span>
              </dt>
              <dd className="mt-2 text-sm leading-relaxed text-mute">{f.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* How it works (real sequence) */}
      <section className="container-page mt-28" aria-labelledby="how-h">
        <h2 id="how-h" className="text-3xl font-bold leading-tight text-ink sm:text-4xl">Set up in three steps</h2>
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {[
            ['Add your stations', 'Tables, consoles and rigs, with per-minute or hourly prices and peak-hour rates.'],
            ['Put up your QR codes', 'One per table or zone, plus a booking link for your website and Instagram.'],
            ['Run the floor', 'Bookings, check-ins, queues and food orders land on one live screen for your staff.'],
          ].map(([t, b], i) => (
            <li key={t} className="rounded-3xl border border-line bg-deck p-6">
              <span className="tabular flex h-9 w-9 items-center justify-center rounded-lg bg-signal font-display text-sm font-bold text-night">{i + 1}</span>
              <h3 className="mt-5 text-lg font-bold text-ink">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-mute">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <CtaBand />
    </>
  );
}
