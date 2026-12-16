import { Link } from 'react-router-dom';
import { QrCode, Timer, ListOrdered, UtensilsCrossed, IndianRupee, BarChart3, MapPin, Smartphone } from 'lucide-react';
import { Keyboard, Phone as PhoneFigure, Phosphor } from '@lucasmarkes/hairline/react';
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

const STEPS = [
  { title: 'Add your stations', body: 'Tables, consoles and rigs, with per-minute or hourly prices and peak-hour rates.', Figure: Keyboard, label: 'A keyboard, for the stations you add' },
  { title: 'Put up your QR codes', body: 'One per table or zone, plus a booking link for your website and Instagram.', Figure: PhoneFigure, label: 'A phone, for the QR codes players scan' },
  { title: 'Run the floor', body: 'Bookings, check-ins, queues and food orders land on one live screen for your staff.', Figure: Phosphor, label: 'A dot-matrix screen, for the live floor' },
];

export default function Home() {
  usePageTitle('');
  return (
    <>
      {/* Hero: the live floor is the signature */}
      <section className="container-page grid min-h-[calc(100svh-4rem)] items-center gap-12 py-12 lg:grid-cols-12 lg:gap-10 lg:py-16">
        <div className="lg:col-span-5">
          <h1 className="text-[2.75rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.75rem]">
            Every station booked, timed and paid for
          </h1>
          <p className="mt-6 max-w-[30rem] text-lg leading-relaxed text-mute">
            Joyrack runs bookings, queues, session timers and food orders for gaming cafés. Players book from a QR code or
            your website. Your staff see every station live.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to="/contact" className="btn-primary h-12 px-6 text-base">Book a demo</Link>
            <Link to="/how-it-works" className="btn-ghost h-12 px-6 text-base">How it works</Link>
          </div>
          <p className="mt-8 max-w-[30rem] text-sm text-mute">For snooker, PlayStation, racing sims and anything else you rent by the minute.</p>
        </div>
        <div className="lg:col-span-7">
          <StationBoard />
        </div>
      </section>

      {/* Player side */}
      <section className="container-page section" aria-labelledby="players-h">
        <div className="grid gap-14 lg:grid-cols-12 lg:items-center lg:gap-10">
          <div className="lg:col-span-5">
            <h2 id="players-h" className="text-4xl leading-[1.05] text-ink sm:text-5xl">What your players see</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-mute">
              A booking app that feels like it belongs in a gaming café. No download, no account to create. Scan, pick a station,
              pay, play.
            </p>
            <ul className="mt-8 max-w-md divide-y divide-line border-y border-line text-ink">
              <li className="py-3.5">Live free and busy stations before they walk in</li>
              <li className="py-3.5">A countdown on their phone, with add time and order food one tap away</li>
              <li className="py-3.5">Receipts and booking history, on any device</li>
            </ul>
          </div>
          <div className="grid grid-cols-3 items-end gap-3 sm:gap-5 lg:col-span-7">
            <Phone src="/screens/phone-home.webp" alt="Joyrack player app: activities with free stations and prices" className="translate-y-8" />
            <Phone src="/screens/phone-book.webp" alt="Joyrack player app: choosing a station and duration" />
            <Phone src="/screens/phone-session.webp" alt="Joyrack player app: live session countdown with add time" className="translate-y-8" />
          </div>
        </div>
      </section>

      {/* Features: rows, not a grid of icons */}
      <section className="container-page section" aria-labelledby="features-h">
        <div className="grid gap-8 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <h2 id="features-h" className="text-4xl leading-[1.05] text-ink sm:text-5xl">Everything the front desk does, without the front desk queue</h2>
            <Link to="/features" className="mt-8 inline-flex text-sm font-medium text-ink underline decoration-line underline-offset-[6px] transition-colors hover:decoration-signal">
              All features
            </Link>
          </div>
          <dl className="divide-y divide-line border-y border-line lg:col-span-7">
            {FEATURES.map((f) => (
              <div key={f.title} className="grid gap-2 py-6 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-8">
                <dt className="flex items-start gap-3 font-medium text-ink">
                  <f.icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-mute" strokeWidth={1.5} aria-hidden />
                  {f.title}
                </dt>
                <dd className="leading-relaxed text-mute sm:pl-0 pl-[30px]">{f.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* How it works (real sequence) */}
      <section className="container-page section" aria-labelledby="how-h">
        <h2 id="how-h" className="text-4xl leading-[1.05] text-ink sm:text-5xl">Set up in three steps</h2>
        <ol className="mt-14 grid gap-10 md:grid-cols-3 md:gap-6">
          {STEPS.map(({ title, body, Figure, label }, i) => (
            <li key={title}>
              <div className="overflow-hidden rounded-3xl border border-line bg-deck">
                <Figure className="aspect-[5/4] w-full" intensity={0.6} label={label} />
              </div>
              <h3 className="mt-6 flex items-baseline gap-3 text-xl text-ink">
                <span className="figure text-base text-mute">{i + 1}</span>
                {title}
              </h3>
              <p className="mt-2 max-w-sm pl-7 leading-relaxed text-mute">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <CtaBand />
    </>
  );
}
