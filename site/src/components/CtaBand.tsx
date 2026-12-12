import { Link } from 'react-router-dom';
import { APP_URL } from '../config';

export function CtaBand({ title = 'Put your stations on Joyrack', body = 'Create your venue account, add your stations and prices, and share your booking link. Prefer a walkthrough? Book a demo.' }: { title?: string; body?: string }) {
  return (
    <section className="container-page mt-24">
      <div className="haze relative overflow-hidden rounded-3xl border border-line bg-deck px-6 py-12 sm:px-12 md:flex md:items-center md:justify-between md:gap-10">
        <div className="max-w-xl">
          <h2 className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{title}</h2>
          <p className="mt-3 text-mute">{body}</p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3 md:mt-0 md:shrink-0">
          <a href={`${APP_URL}/admin/signup`} className="btn-primary">Create venue account</a>
          <Link to="/contact" className="btn-ghost">Book a demo</Link>
        </div>
      </div>
    </section>
  );
}
