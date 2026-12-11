import { useEffect } from 'react';

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | Joyrack` : 'Joyrack | Bookings, queues and timers for gaming cafés';
  }, [title]);
}
