// Settings > Payments: the company connects its OWN Stripe or PayPal account, so its customers can pay invoices online and the money goes straight to it.
// Nothing secret is typed here: the sign-in, business and bank details are entered on the provider's own pages, opened in a new tab. When the person comes
// back the page asks the server to check with the provider, because leaving those pages does not mean the account is ready.
// Only one of the two takes payments at a time; the server switches the other off when one becomes ready or is switched on.
// (What the company pays US for the product is a different thing: Settings > Usage & Billing.)
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { can } from '../lib/session.js';
import { ActionButton, Badge, Card, ErrorBox, Field, Note, PageHeader, Select, Spinner, toast } from '../components/index.js';

const PROVIDERS = [
  { key: 'stripe', name: 'Stripe', about: "Customers pay by card on Stripe's own page.", test: "Test mode: no real money moves. Use Stripe's test card numbers." },
  { key: 'paypal', name: 'PayPal', about: "Customers pay on PayPal's own page.", test: 'Test mode: no real money moves. Use PayPal sandbox accounts.' },
];
const BADGE = {
  unavailable: ['Not available yet', 'neutral'],
  not_connected: ['Not connected', 'neutral'],
  unfinished: ['Not finished', 'warn'],
  off: ['Switched off', 'neutral'],
  connected: ['Connected', 'good'],
};
const OPEN = ['unfinished', 'waiting'];   // the setup is still going on

function ProviderCard({ provider, data, other, reload }) {
  const { key, name, about, test } = provider;
  const { state } = data;
  const [country, setCountry] = useState('US');
  const [setupUrl, setSetupUrl] = useState(null);
  const [badge, tone] = state === 'waiting' ? [`Waiting for ${name}`, 'warn'] : BADGE[state] || [state, 'neutral'];
  const replaces = other.data.state === 'connected';

  const check = async () => {
    await api(`/v1/payments/${key}/check`, { method: 'POST' });
    setSetupUrl(null);
    await reload();
  };

  const connect = async () => {
    setSetupUrl(null);
    const tab = window.open('', '_blank');   // opened on the click itself, or the browser blocks it
    try {
      const { url, can_take_payments: ready } = await api(`/v1/payments/${key}/connect`, { method: 'POST', body: key === 'stripe' ? { country } : {} });
      if (!url) {
        tab?.close();
        if (ready) toast(`Customers now pay with ${name}.`);
      } else if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        setSetupUrl(url);
      }
    } catch (err) {
      tab?.close();
      await reload();
      throw err;
    }
    await reload();
  };

  const switchOff = async () => {
    await api(`/v1/payments/${key}/off`, { method: 'POST' });
    toast(`${name} is off.`);
    await reload();
  };

  // PayPal's own pages have nothing more to do once it only waits for something (an email to confirm): Check now is the only step then.
  const label = { not_connected: `Connect ${name}`, unfinished: 'Continue', waiting: key === 'stripe' ? 'Continue' : null, off: 'Switch on' }[state];
  return (
    <Card as="section" aria-label={name}>
      <div className="between" style={{ marginBottom: 8 }}>
        <div>
          <h2>{name}</h2>
          <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>{about}</p>
        </div>
        <div className="row">
          {data.test_mode ? <Badge text="Test mode" tone="info" /> : null}
          <Badge text={badge} tone={tone} />
        </div>
      </div>
      <p>{data.text}</p>
      {data.test_mode && state === 'connected' ? <Note text={test} tone="info" /> : null}
      {data.account_ending ? (
        <p className="muted" style={{ fontSize: '0.84rem' }}>
          {`${data.account_name || `${name} account`} (ending ${data.account_ending})${data.checked_at ? `. Last checked ${formatDateTime(data.checked_at)}` : ''}.`}
        </p>
      ) : null}
      {state === 'connected' && data.needs_count ? <Note text={`${name} will need more details soon. Open ${name} to add them so payments do not stop.`} tone="warn" /> : null}
      {label && replaces ? <Note text={`Customers pay with ${other.name} now. When ${name} is ready it takes over and ${other.name} is switched off.`} tone="info" /> : null}
      {state === 'not_connected' && data.countries?.length > 1 ? (
        <Field label="Country of your business" hint={`${name} cannot change this later.`}>
          <Select value={country} onChange={(e) => setCountry(e.target.value)} options={data.countries.map((c) => [c.code, c.name])} />
        </Field>
      ) : null}
      {setupUrl ? (
        <Note text={<>Your browser blocked the new tab. <a href={setupUrl} target="_blank" rel="noopener noreferrer">{`Open ${name}`}</a>.</>} tone="warn" />
      ) : null}
      <div className="row wrap" style={{ marginTop: 12 }}>
        {label ? <ActionButton className="btn btn--primary" action={connect}>{label}</ActionButton> : null}
        {key === 'stripe' && state === 'connected' && data.needs_count ? <ActionButton className="btn btn--primary" action={connect}>Add details</ActionButton> : null}
        {[...OPEN, 'connected'].includes(state) ? <ActionButton className="btn btn--outline" action={check}>Check now</ActionButton> : null}
        {state === 'connected' ? <ActionButton className="btn btn--ghost" action={switchOff}>Switch off</ActionButton> : null}
      </div>
    </Card>
  );
}

export default function Payments() {
  const allowed = can('admin');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const dataRef = useRef(null);
  dataRef.current = data;

  const read = useCallback(async () => {
    try {
      setData(await api('/v1/payments/status'));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => { if (allowed) read(); }, [allowed, read]);

  // Back from the provider's tab: ask again, but only about a setup that is still open.
  useEffect(() => {
    const onFocus = async () => {
      const open = PROVIDERS.filter(({ key }) => OPEN.includes(dataRef.current?.[key]?.state));
      if (!open.length) return;
      await Promise.all(open.map(({ key }) => api(`/v1/payments/${key}/check`, { method: 'POST' }).catch(() => {})));
      read();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [read]);

  let body;
  if (!allowed) body = <Note text="Only an admin can set up payments." tone="info" />;
  else if (error) body = <ErrorBox error={error} />;
  else if (!data) body = <Spinner />;
  else {
    body = (
      <>
        {PROVIDERS.map((provider, i) => {
          const other = PROVIDERS[1 - i];
          return <ProviderCard key={provider.key} provider={provider} data={data[provider.key]} other={{ name: other.name, data: data[other.key] }} reload={read} />;
        })}
        <Card as="section" aria-label="How it works">
          <h2>How it works</h2>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.7 }}>
            <li>Connect the one you already use. One of them takes payments at a time, and you can change it whenever you like.</li>
            <li>The Pay button on your customer's invoice link appears only when one is connected.</li>
            <li>The money goes to your own account, and the provider's fees are charged there.</li>
            <li>An invoice turns Paid by itself once the payment is confirmed.</li>
            <li>Refunds and disputes are handled in your own Stripe or PayPal account.</li>
            <li>Cash, cheque and bank transfer still work: the office records them on the invoice.</li>
          </ul>
        </Card>
      </>
    );
  }

  return (
    <>
      <p className="settings-back"><a className="link" href="/settings">← Back to Settings</a></p>
      <PageHeader eyebrow="SETTINGS" title="Payments" subtitle="How your customers pay your invoices online." />
      <div className="stack">{body}</div>
    </>
  );
}
