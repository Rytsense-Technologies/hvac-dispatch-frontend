// Addresses the server hands back that the browser is then sent to (payment pages, PayPal links). Pure: no DOM,
// so they are easy to check. Each returns the address to open, or null when it must not be opened.

const parse = (url, base) => {
  try { return new URL(url, base); } catch { return null; }
};

// A customer's payment page: the provider's own https page, or a page of this same site (e.g. its "thank you"
// page). Never plain http on another host, where the card or UPI step could be read or changed on the way.
export function paymentPageUrl(url, origin) {
  const target = parse(url, origin);
  if (!target) return null;
  return target.protocol === 'https:' || target.origin === origin ? target.href : null;
}

// A PayPal page (paypal.com or one of its subdomains) over https: plan checkout, authorisation and
// "update payment method" links only ever go there.
export function payPalUrl(url) {
  const target = parse(url);
  if (!target || target.protocol !== 'https:') return null;
  const host = target.hostname;
  return host === 'paypal.com' || host.endsWith('.paypal.com') ? target.href : null;
}
