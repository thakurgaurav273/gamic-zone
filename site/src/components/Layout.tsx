import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { APP_URL, CONTACT_EMAIL } from '../config';

const LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/contact', label: 'Contact' },
];

function Header() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-night/80 backdrop-blur-xl">
      <div className="container-page flex h-16 items-center gap-8">
        <Link to="/" aria-label="Joyrack home" className="shrink-0">
          <img src="/joyrack-logo-on-dark.svg" alt="Joyrack" className="h-7 w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `rounded-md px-3.5 py-2 text-sm font-medium transition-colors ${isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`
              }
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <a href={`${APP_URL}/admin/login`} className="hidden rounded-md px-3.5 py-2 text-sm font-medium text-mute hover:text-ink lg:inline-block">Venue login</a>
          <a href={`${APP_URL}/admin/signup`} className="btn-primary hidden h-10 sm:inline-flex">Create venue account</a>
          <button
            type="button"
            className="btn-ghost h-10 w-10 px-0 md:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-line bg-night md:hidden">
          <ul className="container-page py-3">
            {LINKS.map((l) => (
              <li key={l.to}>
                <NavLink to={l.to} className={({ isActive }) => `block rounded-md px-3 py-3 text-base font-medium ${isActive ? 'bg-raised text-ink' : 'text-mute'}`}>
                  {l.label}
                </NavLink>
              </li>
            ))}
            <li>
              <a href={`${APP_URL}/admin/login`} className="block rounded-md px-3 py-3 text-base font-medium text-mute">Venue login</a>
            </li>
            <li className="pt-2">
              <a href={`${APP_URL}/admin/signup`} className="btn-primary w-full">Create venue account</a>
            </li>
            <li className="pt-2">
              <Link to="/contact" className="btn-ghost w-full">Book a demo</Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <img src="/joyrack-logo-on-dark.svg" alt="Joyrack" className="h-7 w-auto" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-mute">
            Bookings, queues, session timers and food orders for gaming cafés.
          </p>
        </div>
        <nav aria-label="Product">
          <p className="text-sm font-semibold text-ink">Product</p>
          <ul className="mt-3 space-y-2 text-sm text-mute">
            <li><Link className="hover:text-ink" to="/features">Features</Link></li>
            <li><Link className="hover:text-ink" to="/how-it-works">How it works</Link></li>
            <li><Link className="hover:text-ink" to="/pricing">Pricing</Link></li>
          </ul>
        </nav>
        <div>
          <p className="text-sm font-semibold text-ink">Talk to us</p>
          <ul className="mt-3 space-y-2 text-sm text-mute">
            <li><Link className="hover:text-ink" to="/contact">Book a demo</Link></li>
            <li><a className="hover:text-ink" href={`${APP_URL}/admin/signup`}>Create venue account</a></li>
            <li><a className="hover:text-ink" href={`${APP_URL}/admin/login`}>Venue login</a></li>
            <li><a className="hover:text-ink" href={APP_URL}>Try the player app</a></li>
            <li><a className="hover:text-ink" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <p className="container-page py-5 text-xs text-mute">© {new Date().getFullYear()} Joyrack. Made in India.</p>
      </div>
    </footer>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-signal focus:px-3 focus:py-2 focus:text-night">
        Skip to content
      </a>
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
