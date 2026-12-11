/**
 * Site settings. Set these in site/.env (VITE_*) before going live.
 * APP_URL: the customer booking app (frontend/). CONTACT_EMAIL: where demo requests go.
 */
export const APP_URL = import.meta.env.VITE_APP_URL || 'http://localhost:8081';
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'hello@joyrack.app';
