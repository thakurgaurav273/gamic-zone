import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import {
  checkFetchedPayment,
  safeEqualHex,
  toPaise,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from '../src/lib/paymentSecurity.js';

const SECRET = 'test_key_secret';
const sign = (data: string | Buffer, secret = SECRET) => crypto.createHmac('sha256', secret).update(data).digest('hex');

describe('verifyCheckoutSignature', () => {
  it('accepts the signature Razorpay produces for order|payment', () => {
    const sig = sign('order_A|pay_1');
    expect(verifyCheckoutSignature('order_A', 'pay_1', sig, SECRET)).toBe(true);
  });

  it('rejects a signature made for a different order (no cross-order reuse)', () => {
    const sig = sign('order_A|pay_1');
    expect(verifyCheckoutSignature('order_B', 'pay_1', sig, SECRET)).toBe(false);
  });

  it('rejects when the secret is missing or the signature is malformed', () => {
    expect(verifyCheckoutSignature('order_A', 'pay_1', sign('order_A|pay_1'), '')).toBe(false);
    expect(verifyCheckoutSignature('order_A', 'pay_1', 'zz', SECRET)).toBe(false);
  });
});

describe('verifyWebhookSignature', () => {
  const raw = Buffer.from('{"event":"payment.captured","payload":{}}');

  it('accepts a signature over the exact raw bytes', () => {
    expect(verifyWebhookSignature(raw, sign(raw), SECRET)).toBe(true);
  });

  it('rejects when the body was re-serialised differently (whitespace changes bytes)', () => {
    const reserialised = Buffer.from('{"event": "payment.captured", "payload": {}}');
    expect(verifyWebhookSignature(reserialised, sign(raw), SECRET)).toBe(false);
  });
});

describe('checkFetchedPayment', () => {
  const expected = { orderId: 'order_A', amountPaise: 30000 };

  it('accepts a captured payment for the right order and amount', () => {
    expect(checkFetchedPayment({ order_id: 'order_A', status: 'captured', amount: 30000 }, expected)).toBeNull();
    expect(checkFetchedPayment({ order_id: 'order_A', status: 'authorized', amount: '30000' }, expected)).toBeNull();
  });

  it('rejects a payment from another order', () => {
    expect(checkFetchedPayment({ order_id: 'order_X', status: 'captured', amount: 30000 }, expected)).toMatch(/order/);
  });

  it('rejects an underpayment (client-chosen amount)', () => {
    expect(checkFetchedPayment({ order_id: 'order_A', status: 'captured', amount: 100 }, expected)).toMatch(/amount/);
  });

  it('rejects failed or created payments', () => {
    expect(checkFetchedPayment({ order_id: 'order_A', status: 'failed', amount: 30000 }, expected)).toMatch(/failed/);
  });
});

describe('helpers', () => {
  it('converts rupees to paise without float drift', () => {
    expect(toPaise(199.99)).toBe(19999);
    expect(toPaise(0.1 + 0.2)).toBe(30);
  });

  it('compares hex strings safely', () => {
    expect(safeEqualHex('abc', 'abc')).toBe(true);
    expect(safeEqualHex('abc', 'abd')).toBe(false);
    expect(safeEqualHex('abc', 'abcd')).toBe(false);
  });
});
