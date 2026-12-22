// Visits to quote: every booked visit that has not started, with where its quote stands (GET /v1/billing/visits-to-quote).
// Make a quote from the price book in one click (or write one), then Send and Text it from the quote panel. Callers who asked for an exact price come first.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { formatDateTime } from '../lib/format.js';
import { can } from '../lib/session.js';
import { Badge, Spinner, Note, Empty, ErrorBox, DataTable, Select, toast, ActionButton, Button } from '../components/index.js';

const TONE = { none: 'warn', draft: 'neutral', sent: 'info', accepted: 'good', declined: 'bad', expired: 'warn' };
const LABEL = { none: 'No quote', draft: 'Draft', sent: 'Sent, waiting', accepted: 'Accepted', declined: 'Declined', expired: 'Expired' };
const DAYS = [['1', 'Today and tomorrow'], ['7', 'Next 7 days'], ['14', 'Next 14 days'], ['30', 'Next 30 days']];
const SHOW = [['all', 'All booked visits'], ['open', 'Still need a quote']];

const CALLER_TONE = { needs_person: 'info', price_inquiry: 'warn', book_visit: 'neutral' };

// Callers who wanted a price and booked nothing (GET /v1/billing/callers-to-quote): asked for an exact quote, asked the price and hung up, or were told a range
// and booked no visit. Write them a quote (for their request, or for the customer), or call them. Each one leaves the list when its Tasks follow-up does.
function CallersToQuote({ tick, onWriteFor, onOpenQuote }) {
  const [state, setState] = useState({ loading: true });
  const [mine, setMine] = useState(0);
  const seq = useRef(0);
  const canWrite = can('dispatcher', 'admin');

  useEffect(() => {
    seq.current += 1;
    const me = seq.current;
    setState({ loading: true });
    (async () => {
      try {
        const { callers } = await api('/v1/billing/callers-to-quote');
        if (me === seq.current) setState({ callers });
      } catch (error) {
        if (me === seq.current) setState({ error });
      }
    })();
    return () => { seq.current += 1; };
  }, [tick, mine]);

  const callNow = async (c) => {
    await api(c.call_now.path, { method: c.call_now.method || 'POST', body: c.call_now.body || {} });
    toast('Calling the customer now.');
    setMine((n) => n + 1);
  };

  if (state.loading) return <Spinner />;
  if (state.error) return state.error.status === 404 ? null : <ErrorBox error={state.error} />;
  const actions = (c) => {
    if (c.quote_id && !['expired', 'declined'].includes(c.quote)) return <Button className="btn btn--outline btn--small" onClick={() => onOpenQuote(c.quote_id)}>Open quote</Button>;
    if (!canWrite) return '-';
    return (
      <div className="row">
        {c.can_quote ? (
          <Button className="btn btn--primary btn--small"
            onClick={() => onWriteFor(c.service_request_id ? { service_request_id: c.service_request_id } : c.customer_id ? { customer_id: c.customer_id } : { phone: c.quote_phone })}>Write quote</Button>
        ) : null}
        {c.call_now ? <ActionButton className="btn btn--outline btn--small" action={() => callNow(c)}>Call now</ActionButton> : null}
        {!c.can_quote && !c.call_now ? <span className="muted small">No number or record: nothing can be sent</span> : null}
      </div>
    );
  };
  return (
    <>
      <h3 style={{ marginTop: 24 }}>Callers who want a price (nothing booked)</h3>
      <Note text="People who asked for an exact price, asked what it costs and hung up, or were told a price range and booked no visit. Write the quote with your own price, or call them. Marking one handled is on the Tasks page." />
      {state.callers.length ? (
        <DataTable label="Callers who want a price" head={['When', 'Caller', 'Why', 'What they said', 'Price told', 'Quote', '']}
          rows={state.callers.map((c) => [
            c.age || formatDateTime(c.when),
            <span>{c.customer_name || 'Unknown caller'}{c.phone_last4 ? ` (…${c.phone_last4})` : ''}{c.overdue ? <> <Badge text="Overdue" tone="bad" /></> : null}</span>,
            <Badge text={c.why} tone={CALLER_TONE[c.kind]} />,
            c.what || '-',
            c.price_told || '-',
            <span><Badge text={LABEL[c.quote] || c.quote} tone={TONE[c.quote]} />{c.quote_total ? ` ${c.quote_total}` : ''}</span>,
            actions(c),
          ])} />
      ) : <Empty text="No callers waiting for a price." />}
    </>
  );
}

export default function VisitsToQuote({ tick, onWrite, onWriteFor, onOpenQuote }) {
  const [days, setDays] = useState('14');
  const [show, setShow] = useState('all');
  const [state, setState] = useState({ loading: true });
  const [mine, setMine] = useState(0);
  const seq = useRef(0);
  const canWrite = can('dispatcher', 'admin');

  useEffect(() => {
    seq.current += 1;
    const me = seq.current;
    setState({ loading: true });
    (async () => {
      try {
        const { visits } = await api('/v1/billing/visits-to-quote', { params: { days, only_without_quote: show === 'open' || undefined } });
        if (me === seq.current) setState({ visits });
      } catch (error) {
        if (me === seq.current) setState({ error });
      }
    })();
    return () => { seq.current += 1; };
  }, [days, show, tick, mine]);

  const fromPriceBook = async (v) => {
    try {
      const quote = await api('/v1/billing/quotes', { method: 'POST', body: { job_id: v.job_id } });
      toast('Draft quote made from the price book. Check it, then Send.');
      setMine((n) => n + 1);
      onOpenQuote(quote.id);
    } catch (error) {
      toast(`${error.message || 'The price book has no lines for this service'}. Write the quote instead.`, 'warn');
      onWrite(v.job_id);
    }
  };

  if (state.loading) return <Spinner />;
  if (state.error) return state.error.status === 404 ? <Note text="This list could not be loaded: the server does not have it yet (it may need an update). If billing is switched off, the Quotes tab says so." tone="warn" /> : <ErrorBox error={state.error} />;
  const waiting = state.visits.filter((v) => ['none', 'expired', 'declined'].includes(v.quote)).length;
  const actions = (v) => {
    if (v.quote_id && !['expired', 'declined'].includes(v.quote)) return <Button className="btn btn--outline btn--small" onClick={() => onOpenQuote(v.quote_id)}>Open quote</Button>;
    if (!canWrite) return '-';
    return (
      <div className="row">
        <ActionButton className="btn btn--primary btn--small" action={() => fromPriceBook(v)}>Quote from price book</ActionButton>
        <Button className="btn btn--outline btn--small" onClick={() => onWrite(v.job_id)}>Write quote</Button>
      </div>
    );
  };
  return (
    <>
      <div className="toolbar">
        <Select options={DAYS} value={days} aria-label="How far ahead" onChange={(e) => setDays(e.target.value)} />
        <Select options={SHOW} value={show} aria-label="Which visits" onChange={(e) => setShow(e.target.value)} />
      </div>
      <Note text={`${state.visits.length} booked visit(s), ${waiting} still need a quote. You can also ask the AI Coworker: "Which booked customers still need a quote?"`} />
      {state.visits.length ? (
        <DataTable label="Visits to quote" head={['Visit', 'Customer', 'Service', 'Technician', 'Price told on the call', 'Quote', '']}
          rows={state.visits.map((v) => [
            v.scheduled_at ? formatDateTime(v.scheduled_at) : '-',
            <span>{v.customer_name || 'Customer'}{v.phone_last4 ? ` (…${v.phone_last4})` : ''}{v.asked_for_quote ? <> <Badge text="Asked for exact price" tone="info" /></> : null}</span>,
            v.service || '-',
            v.technician_name || '-',
            v.price_told || '-',
            <span><Badge text={LABEL[v.quote] || v.quote} tone={TONE[v.quote]} />{v.quote_total ? ` ${v.quote_total}` : ''}</span>,
            actions(v),
          ])} />
      ) : <Empty text="No booked visits in this time." />}
      <CallersToQuote tick={tick} onWriteFor={onWriteFor} onOpenQuote={onOpenQuote} />
    </>
  );
}
