// AI performance dashboard: what the AI front office achieved (calls, bookings, missed-call
// recovery, follow-ups, money), read-only. Booked/completed/invoiced/paid are separate figures -
// only money actually received (paid, net of refunds) is ever shown as "revenue".
// GET /v1/reports/performance?from=YYYY-MM-DD&to=YYYY-MM-DD (both optional; default = last 30 days,
// longest range 366 days). Roles: admin, dispatcher, approver.
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { addDays, formatDateTime, percent, formatMinor, todayIn } from '../lib/format.js';
import { can } from '../lib/session.js';
import { Badge, DataTable, Empty, ErrorBox, Note, Panel, Spinner } from '../components/index.js';

const PRESETS = [
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
  { id: '90', label: 'Last 90 days', days: 90 },
];

function firstDefined(...values) {
  for (const v of values) if (v !== undefined && v !== null) return v;
  return undefined;
}

function durationText(seconds) {
  if (seconds === null || seconds === undefined) return '-';
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m} m ${s} s` : `${s} s`;
}

function money(minor, currency, moneyShown) {
  if (!moneyShown || minor === null || minor === undefined) return '-';
  return formatMinor(minor, currency);
}

// A label with a "ⓘ" marker carrying the backend's own definition text as a native tooltip -
// this codebase has no dedicated tooltip component, so a title attribute is the whole job.
function MetricLabel({ text, definition }) {
  return (
    <span>
      {text}
      {definition ? <span title={definition} aria-label={definition} style={{ marginLeft: 4, color: 'var(--muted)', cursor: 'help' }}>ⓘ</span> : null}
    </span>
  );
}

// Same visual shape as components/Card.jsx's StatGrid, built by hand here because a card's label
// needs to carry a tooltip marker (StatGrid uses the label as React's `key`, which must stay a
// plain string, not a node).
function MetricCard({ label, definition, value, hint }) {
  return (
    <div className="card stat">
      <div className="stat__head">
        <h3><MetricLabel text={label} definition={definition} /></h3>
      </div>
      <p className="stat__value">{value}</p>
      {hint ? <small className="muted">{hint}</small> : null}
    </div>
  );
}

function RateCard({ label, rate, fraction, total, unit }) {
  return (
    <MetricCard
      label={label}
      value={percent(rate)}
      hint={total ? `${fraction ?? 0} of ${total} ${unit}` : null}
    />
  );
}

function rangeFor(presetId) {
  if (presetId === '30') return {}; // the backend's own default - no params at all
  const preset = PRESETS.find((p) => p.id === presetId);
  const to = todayIn();
  const from = addDays(to, -(preset ? preset.days - 1 : 29));
  return { from, to };
}

// by_source / by_campaign rows: the backend team hasn't pushed the endpoint yet, so the exact
// field names beyond the row's own name, `leads` and `paid` aren't confirmed - render whichever of
// these common counts a row actually carries, and drop a column entirely if no row has it.
const SOURCE_COLUMNS = [
  ['leads', 'Leads'],
  ['booked', 'Booked'],
  ['completed', 'Completed'],
  ['invoiced', 'Invoiced'],
  ['paid', 'Paid'],
];

function BreakdownTable({ label, rows, nameKey, currency, moneyShown }) {
  if (!rows?.length) return <Empty text={`No ${label.toLowerCase()} data for this period.`} />;
  const presentColumns = SOURCE_COLUMNS.filter(([key]) => rows.some((r) => r[key] !== undefined));
  const isMoneyColumn = (key) => key === 'paid' || key === 'invoiced';
  return (
    <DataTable
      label={label}
      head={[label === 'By source' ? 'Source' : 'Campaign', ...presentColumns.map(([, colLabel]) => colLabel)]}
      rows={rows.map((r) => [
        r[nameKey] || r.name || '-',
        ...presentColumns.map(([key]) => {
          const v = r[key];
          if (v === undefined || v === null) return '-';
          return isMoneyColumn(key) ? money(v, currency, moneyShown) : v;
        }),
      ])}
    />
  );
}

function LeaksCard({ leaks, currency, moneyShown }) {
  if (!leaks || typeof leaks !== 'object') return null;
  const LABELS = {
    requests_not_booked: 'Requests not booked',
    missed_calls_not_recovered: 'Missed calls not recovered',
    cancelled_visits: 'Cancelled visits',
    completed_not_invoiced: 'Completed but not invoiced',
    owed_now: 'Owed now',
  };
  const entries = Object.entries(LABELS)
    .map(([key, text]) => ({ key, text, entry: leaks[key] }))
    .filter((e) => e.entry !== undefined && e.entry !== null);
  if (!entries.length) return null;
  return (
    <Panel aria-label="Revenue leaks">
      <h3 style={{ marginTop: 0 }}>Revenue leaks</h3>
      <ul className="plain">
        {entries.map(({ key, text, entry }) => {
          const count = typeof entry === 'object' ? firstDefined(entry.count, entry.value) : entry;
          const amountMinor = typeof entry === 'object' ? firstDefined(entry.amount_minor, entry.money_minor) : undefined;
          return (
            <li key={key} style={{ marginBottom: 6 }}>
              <Badge text={text} tone={key === 'owed_now' ? 'bad' : 'warn'} />
              {' '}
              {count != null ? <strong>{count}</strong> : null}
              {amountMinor != null ? <span className="muted"> {`· ${money(amountMinor, currency, moneyShown)}`}</span> : null}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

export default function PerformanceReport() {
  const allowed = can('admin', 'dispatcher', 'approver');
  const [presetId, setPresetId] = useState('30');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [state, setState] = useState({ status: 'loading' });
  const seq = useRef(0);

  const range = presetId === 'custom' ? { from: customFrom || undefined, to: customTo || undefined } : rangeFor(presetId);

  useEffect(() => {
    if (!allowed) return undefined;
    const n = ++seq.current;
    setState({ status: 'loading' });
    api('/v1/reports/performance', { params: range }).then(
      (data) => { if (n === seq.current) setState({ status: 'ready', data }); },
      (error) => { if (n === seq.current) setState({ status: 'error', error }); },
    );
    return () => { seq.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, presetId, customFrom, customTo]);

  if (!allowed) {
    return <Note tone="neutral" text="Only an admin, dispatcher or approver can see the AI performance dashboard." />;
  }

  const data = state.status === 'ready' ? state.data : null;
  const currency = data?.currency;
  const moneyShown = data?.money_shown !== false;

  return (
    <div className="stack">
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`filter ${presetId === p.id ? 'filter--on' : ''}`}
            onClick={() => setPresetId(p.id)}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className={`filter ${presetId === 'custom' ? 'filter--on' : ''}`}
          onClick={() => setPresetId('custom')}
        >
          Custom
        </button>
        {presetId === 'custom' ? (
          <>
            <input type="date" aria-label="From" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
            <input type="date" aria-label="To" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
          </>
        ) : null}
      </div>

      {state.status === 'loading' ? <Spinner text="Loading AI performance…" /> : null}
      {state.status === 'error' ? <ErrorBox error={state.error} /> : null}

      {data ? (
        <>
          <p className="muted small">
            {`${data.from || 'the start'} to ${data.to || 'today'}${data.generated_at ? ` · generated ${formatDateTime(data.generated_at)}` : ''}`}
          </p>

          <div className="cards">
            <MetricCard label="Calls handled" definition={data.headline?.calls_handled?.definition} value={firstDefined(data.headline?.calls_handled?.value, '-')} />
            <MetricCard label="Jobs booked" definition={data.headline?.jobs_booked?.definition} value={firstDefined(data.headline?.jobs_booked?.value, '-')} />
            <MetricCard label="Missed calls recovered" definition={data.headline?.missed_calls_recovered?.definition} value={firstDefined(data.headline?.missed_calls_recovered?.value, '-')} />
            <MetricCard
              label="Follow-ups completed"
              definition={data.headline?.follow_ups_completed?.definition}
              value={firstDefined(data.headline?.follow_ups_completed?.value, '-')}
              hint={data.headline?.follow_ups_completed?.office != null || data.headline?.follow_ups_completed?.ai_calls_answered != null
                ? `${firstDefined(data.headline?.follow_ups_completed?.office, 0)} by office · ${firstDefined(data.headline?.follow_ups_completed?.ai_calls_answered, 0)} by AI calls`
                : null}
            />
            <MetricCard label="Revenue (paid)" definition={data.headline?.revenue_attributed?.definition} value={money(data.headline?.revenue_attributed?.value, currency, moneyShown)} />
          </div>

          <Panel aria-label="Money pipeline">
            <h3 style={{ marginTop: 0 }}>Money pipeline</h3>
            <p className="muted small" style={{ marginTop: 0 }}>Each stage is counted on its own; a booking is never revenue - only Paid is money actually received.</p>
            <div className="cards">
              <MetricCard label="Booked" value={firstDefined(data.pipeline?.booked?.value, '-')} />
              <MetricCard label="Completed" value={firstDefined(data.pipeline?.completed?.value, '-')} />
              <MetricCard label="Invoiced" value={money(data.pipeline?.invoiced?.value, currency, moneyShown)} hint={data.pipeline?.invoiced?.count != null ? `${data.pipeline.invoiced.count} invoice(s)` : null} />
              <MetricCard label="Paid" value={money(data.pipeline?.paid?.value, currency, moneyShown)} />
              <MetricCard label="Owed now" value={money(data.pipeline?.owed_now?.value, currency, moneyShown)} hint={data.pipeline?.owed_now?.count != null ? `${data.pipeline.owed_now.count} invoice(s)` : null} />
            </div>
          </Panel>

          <Panel aria-label="Rates">
            <h3 style={{ marginTop: 0 }}>Rates</h3>
            <div className="cards">
              <RateCard label="Call → booking" rate={data.rates?.call_to_booking?.value} fraction={data.rates?.call_to_booking?.booked} total={data.rates?.call_to_booking?.calls} unit="calls" />
              <RateCard label="Request → booking" rate={data.rates?.request_to_booking?.value} fraction={data.rates?.request_to_booking?.booked} total={data.rates?.request_to_booking?.requests} unit="requests" />
              <RateCard label="Cancellation" rate={data.rates?.cancellation?.value} fraction={data.rates?.cancellation?.cancelled} total={data.rates?.cancellation?.booked} unit="booked" />
              <RateCard label="Appointment completion" rate={data.rates?.appointment_completion?.value} fraction={data.rates?.appointment_completion?.completed} total={data.rates?.appointment_completion?.due} unit="due" />
            </div>
          </Panel>

          <div className="row wrap" style={{ gap: 16, alignItems: 'stretch' }}>
            <Panel aria-label="Response time" style={{ flex: 1, minWidth: 220 }}>
              <h3 style={{ marginTop: 0 }}>Response time</h3>
              <p>{`Average: ${durationText(data.response_time?.average_seconds)}`}</p>
              <p>{`Median: ${durationText(data.response_time?.median_seconds)}`}</p>
              <p className="muted small">{`${firstDefined(data.response_time?.called, 0)} of ${firstDefined(data.response_time?.leads, 0)} leads called`}</p>
            </Panel>
            <Panel aria-label="Missed-call recovery" style={{ flex: 1, minWidth: 220 }}>
              <h3 style={{ marginTop: 0 }}>Missed-call recovery</h3>
              <p>{`Called back: ${firstDefined(data.missed_calls?.called_back, '-')}`}</p>
              <p>{`Reached: ${firstDefined(data.missed_calls?.reached, '-')}`}</p>
              <p>{`Recovered: ${firstDefined(data.missed_calls?.recovered, '-')}`}</p>
            </Panel>
          </div>

          <Panel aria-label="By source">
            <h3 style={{ marginTop: 0 }}>By lead source</h3>
            <BreakdownTable label="By source" rows={data.by_source} nameKey="source" currency={currency} moneyShown={moneyShown} />
          </Panel>

          <Panel aria-label="By campaign">
            <h3 style={{ marginTop: 0 }}>By campaign</h3>
            <BreakdownTable label="By campaign" rows={data.by_campaign} nameKey="campaign" currency={currency} moneyShown={moneyShown} />
          </Panel>

          <LeaksCard leaks={data.leaks} currency={currency} moneyShown={moneyShown} />
        </>
      ) : null}
    </div>
  );
}
