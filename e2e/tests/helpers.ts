import { expect, type APIRequestContext } from '@playwright/test';

export const API = (process.env.E2E_API_URL || 'http://localhost:3001/api').replace(/\/$/, '');
export const E2E_BRANCH = 'e2e';
/** Venue the browser tests play at: real QR codes carry `?v=<venue slug>` (needed once a second venue exists). */
export const E2E_VENUE = process.env.E2E_VENUE || 'a3-house';

/** A fresh 10-digit phone number per run so tests never collide with real customers or each other. */
export const testPhone = () => `9${String(Date.now()).slice(-9)}`;

export async function staffToken(request: APIRequestContext): Promise<string> {
  const res = await request.post(`${API}/auth/login`, {
    data: {
      username: process.env.E2E_STAFF_USER || 'staff',
      password: process.env.E2E_STAFF_PASSWORD || 'staff123',
    },
  });
  expect(res.status(), 'staff login (seeded staff/staff123 unless E2E_STAFF_USER is set)').toBe(200);
  return (await res.json()).token;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Seeded admin (admin/admin123 unless E2E_ADMIN_USER / E2E_ADMIN_PASSWORD are set). */
export async function adminLogin(request: APIRequestContext): Promise<{ token: string; user: any; venue: any }> {
  const res = await request.post(`${API}/auth/login`, {
    data: { username: process.env.E2E_ADMIN_USER || 'admin', password: process.env.E2E_ADMIN_PASSWORD || 'admin123' },
  });
  expect(res.status(), 'admin login (seeded admin/admin123 unless E2E_ADMIN_USER is set)').toBe(200);
  return res.json();
}
export const guest = (token: string) => ({ 'X-Guest-Tokens': token });

export type Activity = {
  id: string;
  name: string;
  duration: number | null;
  minimumDuration: number | null;
  enabled: boolean;
  units: { id: string; name: string; status: string }[];
};

/** First enabled activity that has a free station right now. */
export async function activityWithFreeUnit(request: APIRequestContext) {
  const res = await request.get(`${API}/activities`);
  expect(res.ok()).toBeTruthy();
  const activities: Activity[] = await res.json();
  for (const activity of activities) {
    // Until isolation is enforced (Phase 1 step 6) the API also lists the CI fixture tenant's activity; skip it.
    if ((activity as any).type === 'other-arcade') continue;
    const unit = activity.enabled ? activity.units.find((u) => u.status === 'available') : undefined;
    if (unit) return { activity, unit, duration: activity.minimumDuration || activity.duration || 60 };
  }
  throw new Error('No free station in any activity. End running sessions (staff panel) and run again.');
}

export async function unitStatus(request: APIRequestContext, unitId: string) {
  const activities: Activity[] = await (await request.get(`${API}/activities`)).json();
  return activities.flatMap((a) => a.units).find((u) => u.id === unitId)?.status;
}

/** Staff-side cleanup so a failed run never leaves a station occupied. */
export async function endSessionAsStaff(request: APIRequestContext, token: string, sessionId?: string) {
  if (!sessionId) return;
  const res = await request.get(`${API}/sessions/${sessionId}`);
  if (!res.ok()) return;
  const { status } = await res.json();
  if (status === 'active' || status === 'paused') {
    await request.post(`${API}/sessions/${sessionId}/end`, { headers: bearer(token) });
  }
}
