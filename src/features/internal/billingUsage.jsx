// Super-admin Billing: usage by company (calls and minutes, plan use, extra calls, estimated invoice) and one company's billing details.
// Read-only: the invoice actions stay in the invoice dialog of billing.jsx (opened through onInspectInvoice).
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Dialog, Button } from '../../components/index.js';
import { internalApi } from '../../lib/internalApi.js';

const PERIODS = [['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['90d', 'Last 90 days']];
const SORTS = [['calls', 'Most calls'], ['percent', 'Highest plan use'], ['extra', 'Highest extra charge'], ['name', 'Company name']];

// AI usage cost (requests/tokens by Claude on this company's behalf) is additive to the usage
// response above - a plain USD number (not minor units), unlike the call/invoice money fields.
function usdLabel(amount) {
  if (amount === undefined || amount === null) return null;
  return `$${amount.toFixed(2)}`;
}

function formatTokens(count) {
  if (count === undefined || count === null) return '—';
  if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return String(count);
}

const AI_SOURCE_LABELS = {
  voice_calls: 'Phone calls',
  coworker_chat: 'Office coworker',
  tech_coworker: 'Technician coworker',
  ai_tasks: 'Background AI',
  coworker_voice: 'Live voice',
};

// Cost when prices are set on the server, otherwise total tokens plus a hint that they need to be.
function AiCostValue({ ai }) {
  if (!ai) return <span style={{ color: '#64748b' }}>—</span>;
  const cost = usdLabel(ai.estimated_cost_usd);
  if (cost) return <span>{cost}</span>;
  return (
    <span title="Set the AI prices to see cost.">
      {formatTokens((ai.input_tokens || 0) + (ai.output_tokens || 0))} tokens
      <span className="muted small" style={{ marginLeft: 6 }}>Set the AI prices to see cost.</span>
    </span>
  );
}

function AiSourceBreakdown({ bySource }) {
  const entries = Object.entries(bySource || {});
  if (entries.length === 0) return <p className="muted small" style={{ margin: '8px 14px' }}>No AI usage recorded.</p>;
  return (
    <div className="admin-table-wrap" style={{ margin: '0 14px 10px 14px' }}>
      <table className="admin-table">
        <thead>
          <tr>
            <th className="admin-th">SOURCE</th>
            <th className="admin-th">REQUESTS</th>
            <th className="admin-th">INPUT TOKENS</th>
            <th className="admin-th">CACHED TOKENS</th>
            <th className="admin-th">OUTPUT TOKENS</th>
            <th className="admin-th">COST</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(([key, v]) => (
            <tr key={key}>
              <td className="admin-td">{AI_SOURCE_LABELS[key] || key}</td>
              <td className="admin-td" style={{ color: '#334155' }}>{v?.requests ?? 0}</td>
              <td className="admin-td" style={{ color: '#334155' }}>{formatTokens(v?.input_tokens)}</td>
              <td className="admin-td" style={{ color: '#334155' }}>{formatTokens(v?.cached_tokens)}</td>
              <td className="admin-td" style={{ color: '#334155' }}>{formatTokens(v?.output_tokens)}</td>
              <td className="admin-td" style={{ color: '#334155' }}>{usdLabel(v?.estimated_cost_usd) || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const label = { fontSize: '0.78rem', color: '#64748b' };
const value = { fontWeight: 600, color: '#0f172a' };

function day(iso) { return iso ? new Date(iso).toLocaleDateString() : ''; }

function percentColor(pct) {
  if (pct === null || pct === undefined) return '#334155';
  if (pct >= 100) return '#b91c1c';
  if (pct >= 80) return '#c2410c';
  return '#334155';
}

function UseBar({ pct }) {
  if (pct === null || pct === undefined) return <span className="muted small">No limit</span>;
  const width = Math.min(100, Math.max(0, pct));
  const color = pct >= 100 ? '#dc2626' : pct >= 80 ? '#f97316' : '#16a34a';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ width: 70, height: 6, background: '#e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ width: `${width}%`, height: '100%', background: color }} />
      </div>
      <span style={{ color: percentColor(pct), fontWeight: pct >= 80 ? 600 : 400 }}>{pct}%</span>
    </div>
  );
}

function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(items, period) {
  const head = ['Company', 'Plan', 'State', 'Calls', 'Minutes', 'Avg call (min)', 'Inbound', 'Outbound', 'Plan calls used', 'Plan calls included', 'Plan use %', 'Extra calls', 'Extra charge', 'Estimated invoice'];
  const rows = items.map((r) => [r.company_name, r.plan_label || r.plan || 'No plan', r.state || '', r.calls, r.minutes, r.avg_call_minutes ?? '', r.inbound_calls, r.outbound_calls,
    r.plan_calls?.used ?? '', r.plan_calls?.included ?? '', r.plan_calls?.percent ?? '', r.plan_calls?.extra ?? 0, r.extra_text || '', r.estimated_total_text || '']);
  const text = [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `usage-by-company-${period}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function UsageTab({ companyId, onOpenCompany }) {
  const [period, setPeriod] = useState('30d');
  const [sort, setSort] = useState('calls');
  const [list, setList] = useState({ status: 'loading' });
  const [expanded, setExpanded] = useState(null); // company id whose AI usage breakdown is open

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/billing/usage', { params: { company: companyId || undefined, period } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, period]);

  const data = list.status === 'ready' ? list.data : null;
  const items = useMemo(() => {
    const rows = [...(data?.items || [])];
    const by = {
      calls: (a, b) => b.calls - a.calls,
      percent: (a, b) => (b.plan_calls?.percent ?? -1) - (a.plan_calls?.percent ?? -1),
      extra: (a, b) => (b.extra_minor || 0) - (a.extra_minor || 0),
      name: (a, b) => (a.company_name || '').localeCompare(b.company_name || ''),
    }[sort];
    return rows.sort((a, b) => by(a, b) || (a.company_name || '').localeCompare(b.company_name || ''));
  }, [data, sort]);

  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="admin-select" style={{ width: 'auto' }} aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {PERIODS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select className="admin-select" style={{ width: 'auto' }} aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
          {SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button type="button" className="admin-action-btn" disabled={!items.length} onClick={() => downloadCsv(items, period)}>Download CSV</button>
      </div>

      {data ? (
        <div className="admin-kpi-grid" style={{ marginBottom: 12 }}>
          <div className="admin-kpi-card"><div className="admin-kpi-label">Calls</div><div className="admin-kpi-val">{data.calls}</div></div>
          <div className="admin-kpi-card"><div className="admin-kpi-label">Minutes</div><div className="admin-kpi-val">{data.minutes}</div></div>
          <div className="admin-kpi-card"><div className="admin-kpi-label">Near the limit (80%+)</div><div className="admin-kpi-val" style={{ color: data.near_limit ? '#c2410c' : undefined }}>{data.near_limit}</div></div>
          <div className="admin-kpi-card"><div className="admin-kpi-label">Over the plan</div><div className="admin-kpi-val" style={{ color: data.over_plan ? '#b91c1c' : undefined }}>{data.over_plan}</div></div>
          <div className="admin-kpi-card"><div className="admin-kpi-label">AI cost</div><div className="admin-kpi-val" style={{ fontSize: '1.1rem' }}><AiCostValue ai={data.ai} /></div></div>
          <div className="admin-kpi-card"><div className="admin-kpi-label">AI requests</div><div className="admin-kpi-val">{data.ai?.requests ?? '—'}</div></div>
        </div>
      ) : null}

      {list.status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
      {list.status === 'error' ? (
        <div className="stack" style={{ padding: '24px 14px' }}>
          <p className="note-line" role="alert">{list.error.message}</p>
          <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
        </div>
      ) : null}

      {list.status === 'ready' ? (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th">COMPANY</th>
                <th className="admin-th">PLAN</th>
                <th className="admin-th">CALLS</th>
                <th className="admin-th">MINUTES</th>
                <th className="admin-th">AVG CALL</th>
                <th className="admin-th">IN / OUT</th>
                <th className="admin-th">PLAN USE (THIS MONTH)</th>
                <th className="admin-th">EXTRA CALLS</th>
                <th className="admin-th">EXTRA CHARGE</th>
                <th className="admin-th">EST. INVOICE</th>
                <th className="admin-th">AI REQUESTS</th>
                <th className="admin-th">AI COST</th>
                <th className="admin-th"></th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={13} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No companies found.</td></tr>
              ) : items.map((r) => (
                <Fragment key={r.company_id}>
                  <tr>
                    <td className="admin-td">
                      <a href="#company" className="admin-company-link" onClick={(e) => { e.preventDefault(); onOpenCompany(r.company_id); }}>{r.company_name}</a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.managed ? (r.plan_label || r.plan) : <span className="muted">No plan</span>}{r.state ? <div className="muted small">{r.state}</div> : null}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.calls}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.minutes}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.avg_call_minutes !== null && r.avg_call_minutes !== undefined ? `${r.avg_call_minutes} min` : '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.inbound_calls} / {r.outbound_calls}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {r.managed ? (
                        <>
                          <UseBar pct={r.plan_calls?.percent} />
                          {r.plan_calls?.included !== null && r.plan_calls?.included !== undefined ? <div className="muted small">{r.plan_calls.used} of {r.plan_calls.included} calls</div> : null}
                        </>
                      ) : '—'}
                    </td>
                    <td className="admin-td" style={{ color: r.plan_calls?.extra ? '#b91c1c' : '#334155' }}>{r.plan_calls?.extra || 0}</td>
                    <td className="admin-td" style={{ color: r.extra_minor ? '#b91c1c' : '#334155' }}>{r.extra_text || '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.estimated_total_text || '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.ai?.requests ?? '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}><AiCostValue ai={r.ai} /></td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      {r.ai ? (
                        <button type="button" className="admin-action-btn" onClick={() => setExpanded(expanded === r.company_id ? null : r.company_id)}>
                          {expanded === r.company_id ? 'Hide' : 'AI detail'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {expanded === r.company_id && r.ai ? (
                    <tr>
                      <td colSpan={13} style={{ padding: 0 }}>
                        <AiSourceBreakdown bySource={r.ai.by_source} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="muted small" style={{ marginTop: 8 }}>Calls and minutes are for the period chosen. Plan use, extra calls and the estimated invoice are for each company's current plan month. Calls under a few seconds and browser test calls are not counted, the same as on the bill.</p>
    </>
  );
}

function CallsByDay({ days }) {
  if (!days || days.length === 0) return <p className="muted small">No calls in the last 30 days.</p>;
  const max = Math.max(...days.map((d) => d.calls), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 60 }} aria-label="Calls per day, last 30 days">
      {days.map((d) => (
        <div key={d.date} title={`${d.date}: ${d.calls} call${d.calls === 1 ? '' : 's'}`}
          style={{ flex: 1, minWidth: 4, height: `${Math.max(4, (d.calls / max) * 100)}%`, background: '#3b82f6', borderRadius: 2 }} />
      ))}
    </div>
  );
}

function Fact({ name, children }) {
  if (children === null || children === undefined || children === '') return null;
  return <div><span style={label}>{name}</span><div style={value}>{children}</div></div>;
}

export function CompanyBillingDialog({ companyId, onClose, onInspectInvoice }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/billing/companies/${encodeURIComponent(companyId)}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  const b = state.status === 'ready' ? state.data : null;
  const plan = b?.plan;
  const usage = b?.usage;
  const outstanding = Object.values(b?.outstanding || {}).map((v) => v.text).join(', ');

  return (
    <Dialog title={b ? `Billing · ${b.company_name}` : 'Billing'} onClose={onClose} wide>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {b ? (
        <div className="stack">
          {b.mode === 'sandbox' ? <span className="admin-badge" style={{ alignSelf: 'flex-start' }}>Test mode</span> : null}
          {(plan.warnings || []).map((w) => <p key={w.code} className="note-line" role="status">{w.text}</p>)}
          {plan.message ? <p className="note-line" role="alert">{plan.message}</p> : null}

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Plan</h3>
          {plan.managed ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              <Fact name="Plan">{plan.plan_label || plan.plan}</Fact>
              <Fact name="State"><span className="admin-badge">{plan.state}</span></Fact>
              <Fact name="Assistant answering">{plan.allowed === false ? 'No' : 'Yes'}</Fact>
              <Fact name="Trial ends">{day(plan.trial_ends_at)}</Fact>
              <Fact name="Renews">{day(plan.renews_at)}</Fact>
              <Fact name="Plan ends">{day(plan.ends_at)}</Fact>
              <Fact name="Changing to">{plan.pending ? `${plan.pending.name} on ${day(plan.pending.from)}` : null}</Fact>
              <Fact name="Payment grace ends">{plan.grace ? day(plan.grace.ends_at) : null}</Fact>
            </div>
          ) : <p className="muted">This company has no plan record, so it is not billed or limited.</p>}

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>This plan month</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <Fact name="Month">{plan.period ? `${day(plan.period.start)} – ${day(plan.period.end)}` : null}</Fact>
            <Fact name="Plan use">{usage.plan_calls?.used !== null && usage.plan_calls?.used !== undefined
              ? (usage.plan_calls.included !== null && usage.plan_calls.included !== undefined ? `${usage.plan_calls.used} of ${usage.plan_calls.included} calls` : `${usage.plan_calls.used} calls`) : null}</Fact>
            <Fact name="Extra calls">{usage.plan_calls?.extra ?? 0}</Fact>
            <Fact name="Extra charge">{usage.extra_text}</Fact>
            <Fact name="Estimated next invoice">{usage.estimated_total_text}</Fact>
          </div>
          {plan.managed ? <UseBar pct={usage.plan_calls?.percent} /> : null}

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Last 30 days</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
            <Fact name="Calls">{usage.calls}</Fact>
            <Fact name="Minutes">{usage.minutes}</Fact>
            <Fact name="Average call">{usage.avg_call_minutes !== null && usage.avg_call_minutes !== undefined ? `${usage.avg_call_minutes} min` : '—'}</Fact>
            <Fact name="Inbound / outbound">{`${usage.inbound_calls} / ${usage.outbound_calls}`}</Fact>
          </div>
          <CallsByDay days={b.calls_by_day} />

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Payment</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            <Fact name="Outstanding">{outstanding || 'Nothing owed'}</Fact>
            <Fact name="Last paid invoice">{b.last_paid_invoice ? `${b.last_paid_invoice.number} · ${day(b.last_paid_invoice.paid_at || b.last_paid_invoice.created_at)}` : 'None yet'}</Fact>
            {b.payment ? (
              <>
                <Fact name="PayPal subscription">{b.payment.status}</Fact>
                <Fact name="Monthly charge">{b.payment.amount_text}</Fact>
                <Fact name="Last charge">{b.payment.last_paid_at ? `${b.payment.last_paid_text || ''} · ${day(b.payment.last_paid_at)}` : null}</Fact>
                <Fact name="Next charge">{day(b.payment.next_charge_at)}</Fact>
              </>
            ) : <Fact name="PayPal subscription">Not set up</Fact>}
          </div>

          <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Invoices</h3>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th className="admin-th">INVOICE</th>
                  <th className="admin-th">PERIOD</th>
                  <th className="admin-th">CALLS</th>
                  <th className="admin-th">AMOUNT</th>
                  <th className="admin-th">DUE</th>
                  <th className="admin-th">STATUS</th>
                </tr>
              </thead>
              <tbody>
                {b.invoices.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '16px 14px', textAlign: 'center', color: '#64748b' }}>No invoices yet.</td></tr>
                ) : b.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="admin-td" style={{ whiteSpace: 'nowrap' }}>
                      <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); onInspectInvoice({ companyId: inv.company_id, invoiceId: inv.id }); }}>{inv.number || inv.id}</a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155', whiteSpace: 'nowrap' }}>{day(inv.period_start)} – {day(inv.period_end)}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{inv.calls_used}{inv.extra_calls ? <div className="muted small">{inv.extra_calls} extra</div> : null}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{((inv.total_minor || 0) / 100).toFixed(2)} {inv.currency}</td>
                    <td className="admin-td" style={{ color: inv.collect_error ? '#b91c1c' : '#334155' }}>{inv.collect_error || inv.due_text}</td>
                    <td className="admin-td"><span className="admin-badge">{inv.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {b.requests.length ? (
            <>
              <h3 style={{ margin: 0, fontSize: '0.95rem' }}>Plan requests</h3>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {b.requests.map((r) => (
                  <li key={r.id} style={{ color: '#334155' }}>{r.plan || 'Plan'} · <span className="admin-badge">{r.status}</span> · {day(r.created_at)}{r.message ? ` · ${r.message}` : ''}</li>
                ))}
              </ul>
            </>
          ) : null}

          <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
        </div>
      ) : null}
    </Dialog>
  );
}
