// Super-admin (Internal Control) Billing - wired to the real /internal/v1/billing API.
import { Fragment, useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi, internalDownload } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';
import { UsageTab, CompanyBillingDialog } from './billingUsage.jsx';

const PAGE_SIZE = 20;

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function CompanyFilter({ value, onChange }) {
  const [companies, setCompanies] = useState([]);
  useEffect(() => {
    internalApi('/companies', { params: { limit: 200 } })
      .then((data) => setCompanies(data.items || []))
      .catch(() => setCompanies([]));
  }, []);
  return (
    <select className="admin-select" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">All companies</option>
      {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

function moneyLabel(amount_minor, currency) {
  if (amount_minor === undefined || amount_minor === null) return null;
  const amount = (amount_minor / 100).toFixed(2);
  return `${currency ? currency.toUpperCase() + ' ' : '$'}${amount}`;
}

// AI usage cost is already a plain USD number (not minor units) - unlike moneyLabel above.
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

// UI action kind -> the API's path segment. "mark-paid" is kept as the internal/UI kind name;
// the API itself answers "Not found" on anything but POST .../paid.
const ACTION_PATHS = { 'mark-paid': 'paid', void: 'void', collect: 'collect' };

// Reason + optional note/bank reference + type-the-company-name confirmation, used for every
// money-moving invoice action. The submit button only enables once the typed name matches exactly.
function MoneyActionDialog({ invoice, kind, onClose, onDone }) {
  const titles = { 'mark-paid': 'Mark paid', void: 'Void invoice', collect: 'Collect payment' };
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const companyName = invoice.company_name || invoice.company?.name || '';
  const nameMatches = companyName !== '' && confirmName.trim() === companyName;
  const canSubmit = nameMatches && reason.trim().length >= 3 && !busy;

  const submit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setError('');
    setBusy(true);
    try {
      const body = { reason: reason.trim() };
      if (note.trim()) body.note = note.trim();
      if (bankRef.trim()) body.reference = bankRef.trim();
      if (kind === 'collect') body.confirm = true;
      await internalApi(`/billing/invoices/${invoice.company_id}/${invoice.id}/${ACTION_PATHS[kind]}`, { method: 'POST', body });
      onClose();
      onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`${titles[kind]} · ${invoice.number || invoice.id}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        {kind === 'collect' ? <p className="note-line" role="alert">This charges the customer's card with real money.</p> : null}
        <div className="field">
          <label htmlFor="moneyReason">Reason (kept in the audit trail)</label>
          <textarea id="moneyReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="field"><label htmlFor="moneyNote">Note (optional)</label><input id="moneyNote" type="text" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="field"><label htmlFor="moneyBankRef">Bank reference (optional)</label><input id="moneyBankRef" type="text" value={bankRef} onChange={(e) => setBankRef(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="moneyConfirmName">Type the company's name ({companyName || 'unknown'}) to confirm</label>
          <input id="moneyConfirmName" type="text" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Button className="btn btn--outline btn--small" type="button" onClick={onClose}>Cancel</Button>
          <Button className={`btn btn--small ${kind === 'void' || kind === 'collect' ? 'btn--danger' : 'btn--primary'}`} type="submit" disabled={!canSubmit}>
            {busy ? 'Sending…' : titles[kind]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function AnswerRequestDialog({ request, onClose, onDone }) {
  const [status, setStatus] = useState('contacted');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { status, reason: reason.trim() };
      if (note.trim()) body.note = note.trim();
      await internalApi(`/billing/requests/${request.company}/${request.id}`, { method: 'PATCH', body });
      onClose();
      onDone();
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <Dialog title={`Answer request · ${request.company_name || request.company}`} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="reqStatus">Status</label>
          <select id="reqStatus" className="admin-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="contacted">Contacted</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div className="field"><label htmlFor="reqNote">Note (optional)</label><textarea id="reqNote" rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="reqReason">Reason (kept in the audit trail)</label>
          <textarea id="reqReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save answer'}</Button></div>
      </form>
    </Dialog>
  );
}

function InvoiceDetail({ companyId, invoiceId, canManage, onClose, onChanged }) {
  const [state, setState] = useState({ status: 'loading' });
  const [action, setAction] = useState(null); // 'mark-paid' | 'void' | 'collect' | null

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/billing/invoices/${companyId}/${invoiceId}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, invoiceId]);

  const inv = state.status === 'ready' ? state.data : null;
  const afterAction = () => { onChanged(); load(); };

  const downloadPdf = async () => {
    try {
      const blob = await internalDownload(`/billing/invoices/${companyId}/${invoiceId}/pdf`);
      downloadBlob(blob, `${inv?.number || invoiceId}.pdf`);
    } catch (err) {
      toast(err.message);
    }
  };

  return (
    <Dialog title={inv ? `Invoice · ${inv.number || inv.id}` : 'Invoice'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {inv ? (
        <div className="stack">
          {inv.company_name ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Company</span><div style={{ fontWeight: 600, color: '#0f172a' }}>{inv.company_name}</div></div> : null}
          {moneyLabel(inv.total_minor, inv.currency) ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Amount</span><div style={{ fontWeight: 600, color: '#0f172a' }}>{moneyLabel(inv.total_minor, inv.currency)}</div></div> : null}
          {inv.due_text ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Still owed</span><div style={{ fontWeight: 600, color: '#0f172a' }}>{inv.due_text}</div></div> : null}
          {inv.status ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span><div><span className="admin-badge">{inv.status}</span></div></div> : null}
          {inv.collect_error ? <div><span style={{ fontSize: '0.78rem', color: '#64748b' }}>Collection error</span><div style={{ color: '#b91c1c' }}>{inv.collect_error}</div></div> : null}

          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button className="btn btn--outline btn--small" onClick={downloadPdf}>Download PDF</Button>
            {canManage && inv.status === 'issued' ? <Button className="btn btn--outline btn--small" onClick={() => setAction('mark-paid')}>Mark paid</Button> : null}
            {canManage && inv.status === 'issued' ? <Button className="btn btn--outline btn--small" onClick={() => setAction('void')}>Void</Button> : null}
            {canManage && inv.status === 'issued' && inv.due_minor > 0 ? <Button className="btn btn--danger btn--small" onClick={() => setAction('collect')}>Collect</Button> : null}
          </div>

          <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
        </div>
      ) : null}

      {action ? (
        <MoneyActionDialog
          invoice={{ ...inv, id: invoiceId, company_id: companyId }}
          kind={action}
          onClose={() => setAction(null)}
          onDone={afterAction}
        />
      ) : null}
    </Dialog>
  );
}

function SummaryKpis({ summary }) {
  if (!summary) return null;
  const outstandingEntries = Object.entries(summary.outstanding || {});
  const cards = [
    ['Companies', summary.companies],
    ['Paid invoices', summary.paid_invoices],
    ['Issued invoices', summary.issued_invoices],
    ['Trial accounts', summary.trial_accounts],
    ['Past due', summary.past_due],
  ].filter(([, v]) => v !== undefined && v !== null);
  if (cards.length === 0 && outstandingEntries.length === 0) return null;
  return (
    <>
      {summary.mode === 'sandbox' ? <span className="admin-badge" style={{ marginBottom: 10, display: 'inline-block' }}>Test mode</span> : null}
      <div className="admin-kpi-grid">
        {outstandingEntries.length ? (
          <div className="admin-kpi-card">
            <div className="admin-kpi-label">Outstanding</div>
            {outstandingEntries.map(([currency, v]) => (
              <div className="admin-kpi-val" key={currency} style={{ fontSize: '1.1rem' }}>{v.text}</div>
            ))}
          </div>
        ) : null}
        {cards.map(([label, val]) => (
          <div className="admin-kpi-card" key={label}>
            <div className="admin-kpi-label">{label}</div>
            <div className="admin-kpi-val">{val}</div>
          </div>
        ))}
      </div>
    </>
  );
}

function SubscriptionsTab({ companyId, onOpenCompany }) {
  const [list, setList] = useState({ status: 'loading' });

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/billing/subscriptions', { params: { company: companyId || undefined } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  const items = list.status === 'ready' ? (list.data.items || []) : [];

  if (list.status === 'loading') return <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p>;
  if (list.status === 'error') return (
    <div className="stack" style={{ padding: '24px 14px' }}>
      <p className="note-line" role="alert">{list.error.message}</p>
      <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
    </div>
  );

  return (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th className="admin-th">COMPANY</th>
              <th className="admin-th">PLAN</th>
              <th className="admin-th">STATE</th>
              <th className="admin-th">RENEWAL</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={4} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No subscriptions found.</td></tr>
            ) : (
              items.map((s) => (
                <tr key={s.company_id || s.id}>
                  <td className="admin-td">{s.error ? <span className="note-line" role="alert">{s.name || s.company_id}: {s.error}</span> : (onOpenCompany && s.company_id
                    ? <a href="#company" className="admin-company-link" onClick={(e) => { e.preventDefault(); onOpenCompany(s.company_id); }}>{s.company_name || s.name}</a>
                    : (s.company_name || s.name))}</td>
                  <td className="admin-td" style={{ color: '#334155' }}>{s.plan_label || s.plan || ''}</td>
                  <td className="admin-td" style={{ color: '#334155' }}>{s.state || ''}</td>
                  <td className="admin-td" style={{ color: '#334155' }}>{s.renews_at ? new Date(s.renews_at).toLocaleDateString() : ''}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function InvoicesTab({ companyId, canManage }) {
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState({ status: 'loading' });
  const [inspect, setInspect] = useState(null); // {companyId, invoiceId} | null

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/billing/invoices', { params: { company: companyId || undefined, limit: PAGE_SIZE, offset } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, offset]);

  const items = list.status === 'ready' ? (list.data.items || []) : [];
  const total = list.status === 'ready' ? (list.data.total ?? items.length) : 0;

  if (list.status === 'loading') return <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p>;
  if (list.status === 'error') return (
    <div className="stack" style={{ padding: '24px 14px' }}>
      <p className="note-line" role="alert">{list.error.message}</p>
      <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
    </div>
  );

  return (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th className="admin-th">COMPANY</th>
              <th className="admin-th">INVOICE</th>
              <th className="admin-th">AMOUNT</th>
              <th className="admin-th">DUE</th>
              <th className="admin-th">STATUS</th>
              <th className="admin-th"></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No invoices found.</td></tr>
            ) : (
              items.map((inv) => (
                <tr key={`${inv.company_id}:${inv.id}`}>
                  <td className="admin-td">{inv.error ? <span className="note-line" role="alert">{inv.name || inv.id}: {inv.error}</span> : (inv.company_name || '—')}</td>
                  <td className="admin-td">
                    <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspect({ companyId: inv.company_id, invoiceId: inv.id }); }}>{inv.number || inv.id}</a>
                  </td>
                  <td className="admin-td" style={{ color: '#334155' }}>{moneyLabel(inv.total_minor, inv.currency) || ''}</td>
                  <td className="admin-td" style={{ color: inv.collect_error ? '#b91c1c' : '#334155' }}>{inv.collect_error || inv.due_text || ''}</td>
                  <td className="admin-td">{inv.status ? <span className="admin-badge">{inv.status}</span> : null}</td>
                  <td className="admin-td" style={{ textAlign: 'right' }}>
                    <button type="button" className="admin-action-btn" onClick={() => setInspect({ companyId: inv.company_id, invoiceId: inv.id })}>Inspect</button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {total > PAGE_SIZE ? (
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
          <span className="muted small">{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}</span>
          <button type="button" className="admin-action-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Prev</button>
          <button type="button" className="admin-action-btn" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
        </div>
      ) : null}

      {inspect ? (
        <InvoiceDetail companyId={inspect.companyId} invoiceId={inspect.invoiceId} canManage={canManage} onClose={() => setInspect(null)} onChanged={load} />
      ) : null}
    </>
  );
}

function RequestsTab({ canManage }) {
  const [status, setStatus] = useState('new');
  const [list, setList] = useState({ status: 'loading' });
  const [answering, setAnswering] = useState(null);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/billing/requests', { params: { status } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status]);

  const items = list.status === 'ready' ? (list.data.requests || []) : [];

  return (
    <>
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <select className="admin-select" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="new">New</option>
          <option value="contacted">Contacted</option>
          <option value="closed">Closed</option>
        </select>
      </div>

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
                <th className="admin-th">CONTACT</th>
                <th className="admin-th">EXPECTED CALLS</th>
                <th className="admin-th">MESSAGE</th>
                <th className="admin-th">STATUS</th>
                {canManage ? <th className="admin-th"></th> : null}
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr><td colSpan={canManage ? 7 : 6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No requests found.</td></tr>
              ) : (
                items.map((r) => (
                  <tr key={`${r.company}:${r.id}`}>
                    <td className="admin-td">{r.company_name || '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.plan || ''}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {r.contact_name || ''}
                      {r.contact_email ? <div className="muted small">{r.contact_email}</div> : null}
                      {r.phone ? <div className="muted small">{r.phone}</div> : null}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.expected_calls ?? ''}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{r.message || r.note || ''}</td>
                    <td className="admin-td">{r.status ? <span className="admin-badge">{r.status}</span> : null}</td>
                    {canManage ? (
                      <td className="admin-td" style={{ textAlign: 'right' }}>
                        {r.status !== 'closed' ? <button type="button" className="admin-action-btn" onClick={() => setAnswering(r)}>Answer</button> : null}
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {answering ? (
        <AnswerRequestDialog request={answering} onClose={() => setAnswering(null)} onDone={() => { setAnswering(null); load(); }} />
      ) : null}
    </>
  );
}

// AI cost line, reused for the top summary and each company row: cost when prices are set,
// otherwise total tokens plus a hint that prices need to be set on the server.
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

const SORTERS = {
  company: (a, b) => (a.company_name || '').localeCompare(b.company_name || ''),
  requests: (a, b) => (a.ai?.requests || 0) - (b.ai?.requests || 0),
  cost: (a, b) => (a.ai?.estimated_cost_usd ?? -1) - (b.ai?.estimated_cost_usd ?? -1),
};

function UsageTab({ companyId }) {
  const [state, setState] = useState({ status: 'loading' });
  const [expanded, setExpanded] = useState(null); // company id currently expanded, or null
  const [sort, setSort] = useState({ key: 'company', dir: 1 });

  const load = () => {
    setState((s) => ({ ...s, status: 'loading' }));
    internalApi('/billing/usage', { params: { company: companyId || undefined } })
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  if (state.status === 'loading') return <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p>;
  if (state.status === 'error') return (
    <div className="stack" style={{ padding: '24px 14px' }}>
      <p className="note-line" role="alert">{state.error.message}</p>
      <Button className="btn btn--outline btn--small" onClick={load}>Retry</Button>
    </div>
  );

  const data = state.data;
  const items = [...(data.items || [])].sort((a, b) => SORTERS[sort.key](a, b) * sort.dir);
  const toggleSort = (key) => setSort((s) => (s.key === key ? { key, dir: -s.dir } : { key, dir: 1 }));
  const sortArrow = (key) => (sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : '');

  return (
    <>
      <div className="admin-kpi-grid" style={{ marginBottom: 14 }}>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">AI cost</div>
          <div className="admin-kpi-val" style={{ fontSize: '1.1rem' }}><AiCostValue ai={data.ai} /></div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">AI requests</div>
          <div className="admin-kpi-val">{data.ai?.requests ?? '—'}</div>
        </div>
      </div>

      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th className="admin-th" style={{ cursor: 'pointer' }} onClick={() => toggleSort('company')}>COMPANY{sortArrow('company')}</th>
              <th className="admin-th" style={{ cursor: 'pointer' }} onClick={() => toggleSort('requests')}>AI REQUESTS{sortArrow('requests')}</th>
              <th className="admin-th" style={{ cursor: 'pointer' }} onClick={() => toggleSort('cost')}>AI COST{sortArrow('cost')}</th>
              <th className="admin-th"></th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan={4} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No usage found.</td></tr>
            ) : (
              items.map((item) => (
                <Fragment key={item.company_id}>
                  <tr>
                    <td className="admin-td">{item.company_name || item.company_id}</td>
                    <td className="admin-td" style={{ color: '#334155' }}>{item.ai?.requests ?? '—'}</td>
                    <td className="admin-td" style={{ color: '#334155' }}><AiCostValue ai={item.ai} /></td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      {item.ai ? (
                        <button type="button" className="admin-action-btn" onClick={() => setExpanded(expanded === item.company_id ? null : item.company_id)}>
                          {expanded === item.company_id ? 'Hide' : 'Details'}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  {expanded === item.company_id && item.ai ? (
                    <tr>
                      <td colSpan={4} style={{ padding: 0 }}>
                        <AiSourceBreakdown bySource={item.ai.by_source} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function InternalBilling() {
  const [companyId, setCompanyId] = useState('');
  const [tab, setTab] = useState('subscriptions');
  const [summary, setSummary] = useState({ status: 'loading' });
  const [openCompany, setOpenCompany] = useState(null); // company id whose billing details are open
  const [inspect, setInspect] = useState(null); // {companyId, invoiceId} opened from the company's billing details
  const canManage = canInternal('billing.manage');

  const loadSummary = () => {
    setSummary({ status: 'loading' });
    internalApi('/billing/summary', { params: { company: companyId || undefined, period: '30d' } })
      .then((data) => setSummary({ status: 'ready', data }))
      .catch((error) => setSummary({ status: 'error', error }));
  };

  useEffect(() => { loadSummary(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId]);

  if (!canInternal('billing.read')) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Billing" />
        <p className="note-line" role="alert" style={{ marginTop: 24 }}>Your role cannot see this.</p>
      </div>
    );
  }

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Billing" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company</label>
          <CompanyFilter value={companyId} onChange={setCompanyId} />
        </div>
        <button type="button" className="admin-reset-btn" onClick={() => setCompanyId('')}>Reset filters</button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row"><h1 className="admin-title">Billing</h1></div>
        <p className="admin-subtitle">Monitor subscriptions, invoices, and plan-change requests.</p>
      </div>

      {summary.status === 'ready' ? <SummaryKpis summary={summary.data} /> : null}
      {summary.status === 'error' ? <p className="note-line" role="alert">{summary.error.message}</p> : null}

      <div className="admin-card">
        <div className="row" style={{ gap: 8, marginBottom: 14, borderBottom: '1px solid #f1f5f9' }}>
          <button type="button" className={`admin-action-btn ${tab === 'subscriptions' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('subscriptions')}>Subscriptions</button>
          <button type="button" className={`admin-action-btn ${tab === 'usage' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('usage')}>Usage</button>
          <button type="button" className={`admin-action-btn ${tab === 'invoices' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('invoices')}>Invoices</button>
          <button type="button" className={`admin-action-btn ${tab === 'requests' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('requests')}>Requests</button>
          <button type="button" className={`admin-action-btn ${tab === 'usage' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('usage')}>Usage</button>
        </div>

        {tab === 'subscriptions' ? <SubscriptionsTab companyId={companyId} onOpenCompany={setOpenCompany} /> : null}
        {tab === 'usage' ? <UsageTab companyId={companyId} onOpenCompany={setOpenCompany} /> : null}
        {tab === 'invoices' ? <InvoicesTab companyId={companyId} canManage={canManage} /> : null}
        {tab === 'requests' ? <RequestsTab canManage={canManage} /> : null}
        {tab === 'usage' ? <UsageTab companyId={companyId} /> : null}
      </div>

      {openCompany ? <CompanyBillingDialog key={openCompany} companyId={openCompany} onClose={() => setOpenCompany(null)} onInspectInvoice={setInspect} /> : null}
      {inspect ? (
        <InvoiceDetail companyId={inspect.companyId} invoiceId={inspect.invoiceId} canManage={canManage} onClose={() => setInspect(null)} onChanged={loadSummary} />
      ) : null}
    </div>
  );
}
