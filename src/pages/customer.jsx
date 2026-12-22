// The customer's page: opened from the private link they were sent (/billing/quotes/<token> or /billing/invoices/<token>).
// No sign-in: the long random token in the address IS the permission. Nothing here is stored in the browser.
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/console.css';
import '../styles/customer-sheet.css';
import { api } from '../lib/api.js';
import { formatMinor, formatDateOnly } from '../lib/format.js';
import { paymentPageUrl } from '../lib/links.js';
import { Badge, Note, Field, ActionButton, toast } from '../components/index.js';

const match = /^\/billing\/(quotes|invoices)\/([^/]+)$/.exec(location.pathname);


// Dollars as $4,200.00; any other currency with its code, as before.
const amount = (minor, currency) => ((currency || '').toUpperCase() === 'USD'
  ? `${minor < 0 ? '-' : ''}$${(Math.abs(minor) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : formatMinor(minor, currency));
const qty = (value) => { const text = String(value ?? ''); return text.includes('.') ? (text.replace(/0+$/, '').replace(/\.$/, '') || '0') : text; };

// The quote or invoice in the company's own format: logo and company at the top, the title, who it is for with the dates, the lines, the totals, notes and terms.
function Sheet({ doc, title, partyLabel, facts, amountLabel, amountMinor, totals, emphasis, stamp }) {
  const d = doc.document || {};
  const company = d.company || {};
  const money = (minor) => amount(minor, doc.currency);
  const notes = [doc.notes, company.notes].filter(Boolean);
  return (
    <article className="sheet" aria-label={title}>
      <div className="sheet-top">
        <div>{company.logo ? <img className="sheet-logo" src={company.logo} alt={`${company.name || 'Company'} logo`} /> : null}</div>
        <div className="sheet-company">
          <strong>{company.name}</strong>
          {(company.address || []).map((line) => <div key={line}>{line}</div>)}
          {company.phone ? <div>{company.phone}</div> : null}
          {company.email ? <div>{company.email}</div> : null}
        </div>
      </div>
      <div className="sheet-title-row">
        <h1 className="sheet-title">{title}</h1>
        {stamp ? <span className={`sheet-stamp${stamp.good ? ' good' : ''}`}>{stamp.text}</span> : null}
      </div>
      <div className="sheet-info">
        <div className="sheet-party">
          <div className="sheet-label">{partyLabel}</div>
          {(d.party || []).map((line) => <div key={line}>{line}</div>)}
        </div>
        {facts.map(([label, value], index) => (
          <div key={label} className={index % 2 ? 'sheet-right' : ''}><div className="sheet-label">{label}</div><div>{value || '-'}</div></div>
        ))}
        {facts.length % 2 ? <div /> : null}
        <div /><div className="sheet-right"><div className="sheet-label">{amountLabel}</div><div className="sheet-amount">{money(amountMinor)}</div></div>
      </div>
      <hr className="sheet-rule" />
      <table className="sheet-table">
        <thead><tr><th scope="col">Description</th><th scope="col">Rate</th><th scope="col">Qty</th><th scope="col">Amount</th></tr></thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.description}</td>
              <td>{money(l.unit_price_minor)}{l.tax_bps ? <small>+Tax</small> : null}</td>
              <td>{qty(l.quantity)}</td>
              <td>{money(l.net_minor - l.discount_minor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="sheet-totals">
        {totals.map(([label, minor, cls]) => <div key={label} className={cls || ''}><span>{label}</span><span>{minor > 0 && label.startsWith('Tax') ? `+${money(minor)}` : money(minor)}</span></div>)}
        {emphasis ? <div className="emphasis"><span>{emphasis[0]}</span><span>{money(emphasis[1])}</span></div> : null}
      </div>
      {notes.length ? <div className="sheet-notes"><div className="sheet-label">Notes</div>{notes.join('\n')}</div> : null}
      {company.terms ? <div className="sheet-notes"><div className="sheet-label">Terms</div>{company.terms}</div> : null}
    </article>
  );
}

const date = (day) => (day ? formatDateOnly(day) : '');
const baseTotals = (doc) => [
  ['Subtotal', doc.subtotal_minor],
  ...(doc.discount_minor ? [['Discount', -doc.discount_minor]] : []),
  [doc.document?.tax_label || 'Tax', doc.tax_minor],
  ['Total', doc.total_minor, 'total'],
];

function QuotePage({ token, initial }) {
  const [q, setQ] = useState(initial);
  const [name, setName] = useState('');
  const nameRef = useRef(null);
  const answer = (accept) => (
    <ActionButton className={accept ? 'btn btn--primary' : 'btn btn--outline'} action={async () => {
      if (!name.trim()) { toast('Please type your name to confirm.', 'warn'); nameRef.current?.focus(); return; }
      await api(`/billing/quotes/${token}/${accept ? 'accept' : 'decline'}`, { method: 'POST', body: { name: name.trim() } });
      setQ(await api(`/billing/quotes/${token}`));
      setName('');
    }}>{accept ? 'Accept this quote' : 'Decline'}</ActionButton>
  );
  const stamp = { accepted: { text: 'ACCEPTED', good: true }, declined: { text: 'DECLINED' }, expired: { text: 'EXPIRED' }, void: { text: 'WITHDRAWN' } }[q.status];
  const status = { sent: ['Waiting for your answer', 'info'], accepted: ['Accepted: thank you', 'good'], declined: ['Declined', 'bad'], expired: ['This quote has expired', 'warn'], void: ['This quote was withdrawn', 'bad'], draft: ['Not ready yet', 'neutral'] }[q.status] || [q.status, 'neutral'];
  return (
    <>
      <div className="sheet-actions"><Badge text={status[0]} tone={status[1]} /><span className="spacer" />
        <a className="btn btn--outline btn--small" href={`/billing/quotes/${token}/pdf`} target="_blank" rel="noopener">Download PDF</a></div>
      <Sheet doc={q} title="QUOTE" partyLabel="Prepared For" stamp={stamp}
        facts={[['Date Issued', q.document?.issued], ['Valid Until', q.document?.until || (q.valid_until ? date(q.valid_until) : '')], ['Quote Number', q.number]]}
        amountLabel="Quote Total" amountMinor={q.total_minor} totals={baseTotals(q)} emphasis={['Quote Total', q.total_minor]} />
      {q.can_answer ? (
        <section className="card stack"><h2>Your answer</h2>
          <Field label="Your full name (this confirms it is you)"><input type="text" ref={nameRef} maxLength={120} aria-label="Your full name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="row wrap">{answer(true)}{answer(false)}</div>
        </section>
      ) : null}
      {q.status === 'expired' ? <Note text="Please ask the company for a new quote." tone="warn" /> : null}
    </>
  );
}

function InvoicePage({ token, i }) {
  const money = (minor) => formatMinor(minor, i.currency);
  const pay = async () => {
    const out = await api(`/billing/invoices/${token}/pay`, { method: 'POST', body: {} });
    const target = paymentPageUrl(out.url, location.origin); // https, or a page of this same site
    if (!target) throw new Error('The payment page address was not valid.');
    location.href = target; // the provider's own page: card and UPI details are never entered here
  };
  const stamp = i.status === 'paid' ? { text: 'PAID', good: true } : i.status === 'void' ? { text: 'VOID' } : i.state === 'overdue' ? { text: 'OVERDUE' } : null;
  const totals = [...baseTotals(i), ...(i.credited_minor ? [['Credited', -i.credited_minor]] : []), ...(i.paid_minor ? [['Paid', -i.paid_minor]] : [])];
  const state = { paid: ['Paid in full: thank you', 'good'], void: ['This invoice was cancelled', 'bad'], issued: [i.state === 'overdue' ? 'Overdue' : 'Waiting for payment', i.state === 'overdue' ? 'bad' : 'info'], draft: ['Not ready yet', 'neutral'] }[i.status] || [i.status, 'neutral'];
  return (
    <>
      <div className="sheet-actions"><Badge text={state[0]} tone={state[1]} /><span className="spacer" />
        {i.can_pay && i.balance_minor > 0 ? <ActionButton className="btn btn--primary" action={pay}>{`Pay ${amount(i.balance_minor, i.currency)}`}</ActionButton> : null}
        <a className="btn btn--outline btn--small" href={`/billing/invoices/${token}/pdf`} target="_blank" rel="noopener">Download PDF</a></div>
      <Sheet doc={i} title="INVOICE" partyLabel="Billed To" stamp={stamp}
        facts={[['Date Issued', i.document?.issued], ['Due Date', i.document?.until || (i.due_date ? date(i.due_date) : '')], ['Invoice Number', i.number]]}
        amountLabel="Amount Due" amountMinor={i.balance_minor} totals={totals} emphasis={['Balance Due', i.balance_minor]} />
      {i.status === 'issued' && !i.can_pay ? <Note text="To pay, please contact the company: cash, check, card or bank transfer are accepted and they will mark it paid." /> : null}
    </>
  );
}

function Customer() {
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    if (!match) return undefined;
    let current = true;
    api(`/billing/${match[1]}/${match[2]}`).then(
      (data) => { if (current) setState({ status: 'ready', data }); },
      (error) => { if (current) setState({ status: 'error', error }); },
    );
    return () => { current = false; };
  }, []);

  if (!match) return <Note text="This link is not valid." tone="bad" />;
  if (state.status === 'loading') return <p className="loading">Loading…</p>;
  if (state.status === 'error') {
    const error = state.error;
    return (
      <>
        <h1>We could not open this</h1>
        <Note text={error.status === 404 ? 'This link is not valid, or it has been replaced by a newer one. Please ask the company to send it again.' : error.message} tone="bad" />
      </>
    );
  }
  return match[1] === 'quotes' ? <QuotePage token={match[2]} initial={state.data} /> : <InvoicePage token={match[2]} i={state.data} />;
}

createRoot(document.getElementById('root')).render(<main className="customer" aria-live="polite"><Customer /></main>);
