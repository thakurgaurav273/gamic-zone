import type { CustomerClaims } from '../middleware/customerAuth.js';
import { normalizeEmail } from '../controllers/authController.js';

/**
 * Who a new booking belongs to: the signed-in customer (so it shows in their bookings on any device), and the
 * email the confirmation goes to (typed at checkout, else the signed-in customer's).
 */
export function bookingCustomer(signedIn: CustomerClaims | null, typedEmail: unknown) {
  return {
    customerId: signedIn?.customerId ?? null,
    customerEmail: normalizeEmail(typedEmail) ?? signedIn?.email ?? null,
  };
}
