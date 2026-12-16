import { Link } from 'react-router-dom';
import { APP_URL } from '../config';

/** The closing statement: set big, with the two ways in. */
export function CtaBand({ title = 'Put your stations on Joyrack', body = 'Create your venue account, add your stations and prices, and share your booking link. Prefer a walkthrough? Book a demo.' }: { title?: string; body?: string }) {
  return (
    <section className="container-page section" aria-labelledby="cta-h">
      <div className="rule grid gap-10 pt-16 lg:grid-cols-12 lg:gap-8">
        <h2 id="cta-h" className="text-[2.6rem] leading-[1.02] text-ink sm:text-6xl lg:col-span-7 lg:text-[4.5rem]">{title}</h2>
        <div className="lg:col-span-5 lg:pt-3">
          <p className="max-w-md text-lg leading-relaxed text-mute">{body}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={`${APP_URL}/admin/signup`} className="btn-primary h-12 px-6 text-base">Create venue account</a>
            <Link to="/contact" className="btn-ghost h-12 px-6 text-base">Book a demo</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
