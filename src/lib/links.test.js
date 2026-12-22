// Checks for links.js. Built-in Node test runner, nothing to install: `npm test` (node --test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentPageUrl, payPalUrl } from './links.js';

const SITE = 'https://console.example.test';

test('a payment page must be https, or this same site', () => {
  assert.equal(paymentPageUrl('https://checkout.example.com/pay/1', SITE), 'https://checkout.example.com/pay/1');
  assert.equal(paymentPageUrl('/billing/paid', SITE), `${SITE}/billing/paid`);
  assert.equal(paymentPageUrl('/billing/paid', 'http://localhost:5500'), 'http://localhost:5500/billing/paid'); // a plain-http test server
  for (const bad of ['http://checkout.example.com/pay/1', 'javascript:alert(1)', 'data:text/html,hi', 'http://evil.example/x', 'http://[bad']) {
    assert.equal(paymentPageUrl(bad, SITE), null, bad);
  }
});

test('PayPal links must be https on paypal.com or a subdomain', () => {
  assert.equal(payPalUrl('https://www.paypal.com/webapps/billing/subscriptions?ba_token=x'), 'https://www.paypal.com/webapps/billing/subscriptions?ba_token=x');
  assert.equal(payPalUrl('https://paypal.com/myaccount'), 'https://paypal.com/myaccount');
  for (const bad of ['http://www.paypal.com/x', 'https://paypal.com.evil.example/x', 'https://evilpaypal.com/x', 'https://www.paypal.com@evil.example/x', '/relative', '', null, 'javascript:alert(1)']) {
    assert.equal(payPalUrl(bad), null, String(bad));
  }
});
