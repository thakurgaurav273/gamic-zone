import { Link } from 'react-router-dom';
import { usePageTitle } from '../components/usePageTitle';

export default function NotFound() {
  usePageTitle('Page not found');
  return (
    <section className="container-page flex min-h-[60vh] flex-col items-start justify-center py-20">
      <p className="tabular font-display text-6xl font-bold text-signal">404</p>
      <h1 className="mt-4 text-3xl font-bold text-ink">This page isn’t on the floor</h1>
      <p className="mt-3 text-mute">The link may be old, or the page has moved.</p>
      <Link to="/" className="btn-primary mt-8">Back to home</Link>
    </section>
  );
}
