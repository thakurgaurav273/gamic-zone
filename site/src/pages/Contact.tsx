import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { CONTACT_EMAIL } from '../config';
import { usePageTitle } from '../components/usePageTitle';

/**
 * Demo request. There's no backend for the site yet, so the form opens the visitor's email app with
 * everything filled in, addressed to CONTACT_EMAIL. Swap for a form endpoint when you have one.
 */
export default function Contact() {
  usePageTitle('Book a demo');
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', venue: '', city: '', stations: '', phone: '', plan: params.get('plan') || '', notes: '' });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.venue.trim() || !form.phone.trim()) {
      setError('Add your name, venue and phone number so we can reach you.');
      return;
    }
    setError(null);
    const body = [
      `Name: ${form.name}`,
      `Venue: ${form.venue}`,
      `City: ${form.city}`,
      `Stations: ${form.stations}`,
      `Phone: ${form.phone}`,
      `Plan: ${form.plan || 'Not sure yet'}`,
      '',
      form.notes,
    ].join('\n');
    window.location.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`Joyrack demo: ${form.venue}`)}&body=${encodeURIComponent(body)}`;
  };

  const field = 'h-12 w-full rounded-[10px] border border-mute/70 bg-night px-3.5 text-ink outline-none transition-colors placeholder:text-mute/70 hover:border-mute/60 focus:border-signal/70 focus:ring-2 focus:ring-signal/30';

  return (
    <section>
      <div className="container-page grid gap-12 pb-8 pt-16 md:pt-28 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
        <div>
          <h1 className="text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:text-[4.25rem]">Book a demo</h1>
          <p className="mt-5 max-w-md text-lg text-mute">
            We’ll walk you through Joyrack with your own stations and prices, and answer anything about setup and pricing.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-mute">
            <li>Tell us what you run: snooker, consoles, racing sims, food.</li>
            <li>Share your price list and we’ll show it working on Joyrack.</li>
          </ul>
          <a href={`mailto:${CONTACT_EMAIL}`} className="mt-8 inline-flex items-center gap-2 text-sm font-medium text-ink underline decoration-line underline-offset-[6px] transition-colors hover:decoration-signal hover:underline">
            <Mail className="h-4 w-4" />
            {CONTACT_EMAIL}
          </a>
        </div>

        <form onSubmit={submit} noValidate className="rounded-3xl border border-line bg-deck p-6 sm:p-8" aria-describedby={error ? 'form-error' : undefined}>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-medium text-ink">
              Your name
              <input className={`${field} mt-2`} autoComplete="name" value={form.name} onChange={set('name')} required />
            </label>
            <label className="block text-sm font-medium text-ink">
              Venue name
              <input className={`${field} mt-2`} autoComplete="organization" value={form.venue} onChange={set('venue')} required />
            </label>
            <label className="block text-sm font-medium text-ink">
              City
              <input className={`${field} mt-2`} autoComplete="address-level2" value={form.city} onChange={set('city')} />
            </label>
            <label className="block text-sm font-medium text-ink">
              Number of stations
              <input className={`${field} mt-2`} inputMode="numeric" placeholder="e.g. 12" value={form.stations} onChange={set('stations')} />
            </label>
            <label className="block text-sm font-medium text-ink">
              Phone
              <input className={`${field} mt-2`} type="tel" autoComplete="tel" placeholder="+91" value={form.phone} onChange={set('phone')} required />
            </label>
            <label className="block text-sm font-medium text-ink">
              Plan
              <select className={`${field} mt-2`} value={form.plan} onChange={set('plan')}>
                <option value="">Not sure yet</option>
                <option>Starter</option>
                <option>Pro</option>
                <option>Multi-venue</option>
              </select>
            </label>
            <label className="block text-sm font-medium text-ink sm:col-span-2">
              Anything we should know?
              <textarea className={`${field} mt-2 h-28 py-3`} placeholder="Activities you run, how you take bookings today…" value={form.notes} onChange={set('notes')} />
            </label>
          </div>
          {error && <p id="form-error" role="alert" className="mt-5 text-sm text-busy">{error}</p>}
          <button type="submit" className="btn-primary mt-6 h-12 w-full text-base">Send demo request</button>
          <p className="mt-3 text-center text-xs text-mute">Opens your email app with your details filled in.</p>
        </form>
      </div>
    </section>
  );
}
