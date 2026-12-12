import { useEffect, useState } from 'react';

/**
 * Customer sign-in (emailed code, or phone + OTP). The token travels in X-Customer-Token, separate from staff logins.
 * Stored per browser; bookings made with the same phone show up on any device after sign-in.
 */
const TOKEN_KEY = 'customerToken';
const PROFILE_KEY = 'customerProfile';
const EVENT = 'joyrack:customer';

export interface CustomerProfile {
  id: string;
  phone: string | null;
  email: string | null;
  name: string | null;
}

const safeGet = (k: string) => {
  try { return localStorage.getItem(k); } catch { return null; }
};
const safeSet = (k: string, v: string | null) => {
  try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ }
};

export const getCustomerToken = (): string | null => safeGet(TOKEN_KEY);

export const getCustomerProfile = (): CustomerProfile | null => {
  const raw = safeGet(PROFILE_KEY);
  if (!raw || !getCustomerToken()) return null;
  try { return JSON.parse(raw); } catch { return null; }
};

export const setCustomerSession = (token: string, profile: CustomerProfile) => {
  safeSet(TOKEN_KEY, token);
  safeSet(PROFILE_KEY, JSON.stringify(profile));
  // Keep the phone the rest of the app already uses for live updates.
  if (profile.phone) safeSet('customerPhone', profile.phone);
  window.dispatchEvent(new Event(EVENT));
};

export const updateCustomerProfile = (profile: CustomerProfile) => {
  safeSet(PROFILE_KEY, JSON.stringify(profile));
  window.dispatchEvent(new Event(EVENT));
};

export const signOutCustomer = () => {
  safeSet(TOKEN_KEY, null);
  safeSet(PROFILE_KEY, null);
  window.dispatchEvent(new Event(EVENT));
};

/** Current signed-in customer; re-renders on sign-in/out in any tab. */
export function useCustomer(): CustomerProfile | null {
  const [profile, setProfile] = useState<CustomerProfile | null>(getCustomerProfile);
  useEffect(() => {
    const update = () => setProfile(getCustomerProfile());
    window.addEventListener(EVENT, update);
    window.addEventListener('storage', update);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener('storage', update);
    };
  }, []);
  return profile;
}

export const initials = (name?: string | null, contact?: string | null) =>
  name?.trim()
    ? name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')
    : contact?.includes('@')
      ? contact[0].toUpperCase()
      : contact?.slice(-2) ?? '?';

/** How the signed-in customer is shown: email, or +91 phone. */
export const contactOf = (c: { email?: string | null; phone?: string | null }) =>
  c.email ?? (c.phone ? `+91 ${c.phone}` : '');
