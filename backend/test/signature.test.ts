import { expect, it } from 'vitest';
import { isValidSignature, sign } from '../src/payments/signature.js';

const secret = 'whsec_fullstack_test';
const body = '{"event_id":"evt_1001","type":"payment.succeeded","payment_ref":"PAY-1001","amount":7220}';
const signature = '80b3d49b457bfe360e0575fcdb493bc3e406db312494266eddb9018c71d6d7d4';

const check = (secondsLater: number, sent = body, sentSignature = signature) =>
  isValidSignature('1798700000', sentSignature, Buffer.from(sent), secret, new Date((1798700000 + secondsLater) * 1000));

it('matches Example 1 of Appendix C', () => {
  expect(sign('1798700000', body, secret)).toBe(signature);
});

it('accepts a time difference of 5 minutes, not more', () => {
  expect([check(0), check(300), check(-300)]).toEqual([true, true, true]);
  expect([check(301), check(-301)]).toEqual([false, false]);
});

it('rejects a changed body or a wrong signature', () => {
  expect(check(0, body.replace('7220', '7221'))).toBe(false);
  expect(check(0, body, 'wrong')).toBe(false);
});
