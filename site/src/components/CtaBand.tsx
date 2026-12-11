import { Link } from 'react-router-dom';

export function CtaBand({ title = 'See Joyrack on your own floor', body = "We'll set it up with your stations and prices, so you can try the whole flow in one call." }: { title?: string; body?: string }) {
  return (
    <section className="container-page mt-24">
      <div className="haze relative overflow-hidden rounded-3xl border border-line bg-deck px-6 py-12 sm:px-12 md:flex md:items-center md:justify-between md:gap-10">
        <div className="max-w-xl">
          <h2 className="text-2xl font-bold leading-tight text-ink sm:text-3xl">{title}</h2>
          <p className="mt-3 text-mute">{body}</p>
        </div>
        <div className="mt-8 flex flex-wrap gap-3 md:mt-0 md:shrink-0">
          <Link to="/contact" className="btn-primary">Book a demo</Link>
          <Link to="/pricing" className="btn-ghost">See plans</Link>
        </div>
      </div>
    </section>
  );
}
