// Super-admin (Internal Control) Calls & numbers - wired to the real /internal/v1 API
// (GET /calls, GET /calls/{company}/{call_id}, GET /numbers).
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi, InternalApiError } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 20;

const PERIOD_LABEL = { '24h': 'the last 24 hours', '7d': 'the last 7 days', '30d': 'the last 30 days' };

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '';
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatSeconds(ms) {
  if (ms === null || ms === undefined) return '';
  return `${(ms / 1000).toFixed(1)} s`;
}

function latencyTitle(latency) {
  if (!latency) return undefined;
  return `median ${formatSeconds(latency.median_ms)} · worst ${formatSeconds(latency.max_ms)} · ${latency.replies} repl${latency.replies === 1 ? 'y' : 'ies'}`;
}

// Real outcome codes: booked, follow_up, escalated, completed, cancelled, no_request, no_answer.
function outcomeBadgeClass(code) {
  if (code === 'booked' || code === 'completed') return `admin-badge--${code}`;
  if (code === 'follow_up') return 'admin-badge--review';
  if (code === 'escalated') return 'admin-badge--failed';
  if (code === 'no_answer') return 'admin-badge--callback';
  return ''; // cancelled, no_request, or anything else: neutral
}

function CallDetail({ companyId, callId, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/calls/${companyId}/${callId}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, callId]);

  const c = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={c ? `Call · ${c.reference}` : 'Call'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {c ? (
        <div style={{ padding: '4px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Direction / Channel</span>
            <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{[c.direction, c.channel].filter(Boolean).join(' · ')}</span>
          </div>
          {c.duration_seconds !== undefined ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Duration</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{formatDuration(c.duration_seconds)}</span>
            </div>
          ) : null}
          {c.turns !== undefined ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Exchanges</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{c.turns}</span>
            </div>
          ) : null}
          {c.outcome ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Outcome</span>
              <span className={`admin-badge ${outcomeBadgeClass(c.outcome.code)}`}>{c.outcome.label}</span>
            </div>
          ) : null}
          {c.reason ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Reason</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{c.reason}</span>
            </div>
          ) : null}
          {c.latency !== undefined ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Reply time</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }} title={latencyTitle(c.latency)}>
                {c.latency ? `avg ${formatSeconds(c.latency.avg_ms)} · median ${formatSeconds(c.latency.median_ms)} · worst ${formatSeconds(c.latency.max_ms)}` : '—'}
                {c.slow_call ? <span className="admin-badge" style={{ color: '#b91c1c', marginLeft: 8 }}>Slow</span> : null}
              </span>
            </div>
          ) : null}
          {c.short_call ? (
            <div style={{ marginBottom: 12 }}>
              <span className="admin-badge" style={{ color: '#b91c1c' }}>Short call</span>
            </div>
          ) : null}
          {c.long_call ? (
            <div style={{ marginBottom: 12 }}>
              <span className="admin-badge" style={{ color: '#b45309' }}>Long call</span>
            </div>
          ) : null}
          <div className="right"><Button className="btn btn--primary btn--small" onClick={onClose}>Done</Button></div>
        </div>
      ) : null}
    </Dialog>
  );
}

export default function CallsNumbers() {
  const canRead = canInternal('calls.read');
  const [tab, setTab] = useState('calls');
  const [company, setCompany] = useState('');
  const [period, setPeriod] = useState('7d');
  const [longOnly, setLongOnly] = useState(false);
  const [slowOnly, setSlowOnly] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [companyScopeHidden, setCompanyScopeHidden] = useState(false);
  const [callsOffset, setCallsOffset] = useState(0);
  const [calls, setCalls] = useState({ status: 'loading' });
  const [numbers, setNumbers] = useState({ status: 'loading' });
  const [inspectCall, setInspectCall] = useState(null); // {companyId, callId} | null

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 200 } })
      .then((data) => setCompanies(data.items || []))
      .catch((error) => {
        if (error instanceof InternalApiError && error.status === 403) setCompanyScopeHidden(true);
      });
  }, [canRead]);

  const loadCalls = () => {
    setCalls((s) => ({ ...s, status: 'loading' }));
    internalApi('/calls', { params: { company: company || undefined, period, limit: PAGE_SIZE, offset: callsOffset, long: longOnly || undefined, slow: slowOnly || undefined } })
      .then((data) => setCalls({ status: 'ready', data }))
      .catch((error) => setCalls({ status: 'error', error }));
  };
  const loadNumbers = () => {
    setNumbers((s) => ({ ...s, status: 'loading' }));
    internalApi('/numbers', { params: { company: company || undefined } })
      .then((data) => setNumbers({ status: 'ready', data }))
      .catch((error) => setNumbers({ status: 'error', error }));
  };

  useEffect(() => { if (canRead && tab === 'calls') loadCalls(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, tab, company, period, callsOffset, longOnly, slowOnly]);
  useEffect(() => { if (canRead && tab === 'numbers') loadNumbers(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, tab, company]);

  const resetFilters = () => { setCompany(''); setPeriod('7d'); setCallsOffset(0); setLongOnly(false); setSlowOnly(false); toast('Filters reset.'); };

  const callItems = calls.status === 'ready' ? (calls.data.items || []) : [];
  const callTotal = calls.status === 'ready' ? (calls.data.total ?? callItems.length) : 0;
  const numberItems = numbers.status === 'ready' ? (numbers.data.items || []) : [];
  const longCallSeconds = calls.status === 'ready' ? calls.data.long_call_seconds : undefined;
  const longCallMinutes = longCallSeconds ? Math.round(longCallSeconds / 60) : 5;

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Calls & numbers" />

      {!canRead ? (
        <div className="admin-card" style={{ marginTop: 16 }}><p className="muted">Your role cannot see this.</p></div>
      ) : (
        <>
          <div className="admin-filters-bar">
            {!companyScopeHidden ? (
              <div className="admin-filter-group">
                <label className="admin-filter-label">Company</label>
                <select className="admin-select" value={company} onChange={(e) => { setCallsOffset(0); setCompany(e.target.value); }}>
                  <option value="">All companies</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ) : null}

            <div className="admin-filter-group">
              <label className="admin-filter-label">Activity period</label>
              <select className="admin-select" value={period} onChange={(e) => { setCallsOffset(0); setPeriod(e.target.value); }}>
                <option value="24h">Last 24 hours</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            </div>

            {tab === 'calls' ? (
              <div className="admin-filter-group">
                <label className="admin-filter-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={longOnly} onChange={(e) => { setCallsOffset(0); setLongOnly(e.target.checked); }} />
                  Long calls only (over {longCallMinutes} min)
                </label>
              </div>
            ) : null}

            {tab === 'calls' ? (
              <div className="admin-filter-group">
                <label className="admin-filter-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={slowOnly} onChange={(e) => { setCallsOffset(0); setSlowOnly(e.target.checked); }} />
                  Slow calls only
                </label>
              </div>
            ) : null}

            <button type="button" className="admin-reset-btn" onClick={resetFilters}>Reset filters</button>
          </div>

          <div className="admin-header-area">
            <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
            <div className="admin-title-row">
              <h1 className="admin-title">Calls & numbers</h1>
            </div>
            <p className="admin-subtitle">Monitor call volume and phone numbers across workspaces.</p>
          </div>

          <div className="row" style={{ gap: 8, marginBottom: 14 }}>
            <button type="button" className={`admin-action-btn ${tab === 'calls' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('calls')}>Calls</button>
            <button type="button" className={`admin-action-btn ${tab === 'numbers' ? 'admin-nav-item--on' : ''}`} onClick={() => setTab('numbers')}>Phone numbers</button>
          </div>

          {tab === 'calls' ? (
            <div className="admin-card">
              {calls.status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
              {calls.status === 'error' ? (
                <div className="stack" style={{ padding: '24px 14px' }}>
                  <p className="note-line" role="alert">{calls.error.message}</p>
                  <Button className="btn btn--outline btn--small" onClick={loadCalls}>Retry</Button>
                </div>
              ) : null}
              {calls.status === 'ready' ? (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th className="admin-th" style={{ width: 90 }}>CALL</th>
                        <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                        <th className="admin-th" style={{ width: 120 }}>DIRECTION</th>
                        <th className="admin-th" style={{ width: 100 }}>CHANNEL</th>
                        <th className="admin-th" style={{ width: 100 }}>DURATION</th>
                        <th className="admin-th" style={{ width: 110 }}>REPLY TIME</th>
                        <th className="admin-th" style={{ width: 160 }}>OUTCOME</th>
                        <th className="admin-th" style={{ width: 80 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {callItems.length === 0 ? (
                        <tr><td colSpan={8} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>{`No calls in ${PERIOD_LABEL[period] || period}.`}</td></tr>
                      ) : (
                        callItems.map((call) => (
                          <tr key={`${call.company_id}:${call.id}`}>
                            <td className="admin-td"><span className="admin-call-id">{call.id}</span></td>
                            <td className="admin-td">
                              {call.kind === 'call' ? (
                                <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspectCall({ companyId: call.company_id, callId: call.id }); }}>{call.company_name}</a>
                              ) : (
                                <span>{call.company_name}</span>
                              )}
                            </td>
                            <td className="admin-td">{call.direction}</td>
                            <td className="admin-td">{call.channel}</td>
                            <td className="admin-td">
                              <span className="admin-duration">{formatDuration(call.duration_seconds)}</span>
                              {call.long_call ? <span className="admin-badge" style={{ color: '#b45309', marginLeft: 6 }}>Long call</span> : null}
                            </td>
                            <td className="admin-td" title={latencyTitle(call.latency)}>
                              {call.latency ? formatSeconds(call.latency.avg_ms) : '—'}
                              {call.slow_call ? <span className="admin-badge" style={{ color: '#b91c1c', marginLeft: 6 }}>Slow</span> : null}
                            </td>
                            <td className="admin-td">{call.outcome ? <span className={`admin-badge ${outcomeBadgeClass(call.outcome.code)}`}>{call.outcome.label}</span> : null}</td>
                            <td className="admin-td" style={{ textAlign: 'right' }}>
                              {call.kind === 'call' ? (
                                <button type="button" className="admin-action-btn" onClick={() => setInspectCall({ companyId: call.company_id, callId: call.id })}>Inspect</button>
                              ) : null}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {calls.status === 'ready' && callTotal > PAGE_SIZE ? (
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <span className="muted small">{callsOffset + 1}–{Math.min(callsOffset + PAGE_SIZE, callTotal)} of {callTotal}</span>
                  <button type="button" className="admin-action-btn" disabled={callsOffset === 0} onClick={() => setCallsOffset(Math.max(0, callsOffset - PAGE_SIZE))}>Prev</button>
                  <button type="button" className="admin-action-btn" disabled={callsOffset + PAGE_SIZE >= callTotal} onClick={() => setCallsOffset(callsOffset + PAGE_SIZE)}>Next</button>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="admin-card">
              {numbers.status === 'loading' ? <p className="muted" style={{ padding: '24px 14px' }}>Loading…</p> : null}
              {numbers.status === 'error' ? (
                <div className="stack" style={{ padding: '24px 14px' }}>
                  <p className="note-line" role="alert">{numbers.error.message}</p>
                  <Button className="btn btn--outline btn--small" onClick={loadNumbers}>Retry</Button>
                </div>
              ) : null}
              {numbers.status === 'ready' ? (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th className="admin-th" style={{ width: 160 }}>PHONE NUMBER</th>
                        <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                        <th className="admin-th" style={{ width: 100 }}>COUNTRY</th>
                        <th className="admin-th" style={{ width: 140 }}>CONNECTION</th>
                        <th className="admin-th" style={{ width: 120 }}>ROUTING</th>
                        <th className="admin-th" style={{ width: 110 }}>STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {numberItems.length === 0 ? (
                        <tr><td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No phone numbers found.</td></tr>
                      ) : (
                        numberItems.map((n) => (
                          <tr key={n.phone_number}>
                            <td className="admin-td" style={{ fontWeight: 600, color: '#0f172a' }}>{n.phone_number}</td>
                            <td className="admin-td"><span style={{ color: '#0284c7', fontWeight: 500 }}>{n.company_name}</span></td>
                            <td className="admin-td" style={{ color: '#334155' }}>{n.country}</td>
                            <td className="admin-td" style={{ color: '#64748b' }}>{n.connection}</td>
                            <td className="admin-td" style={{ color: '#64748b' }}>{n.routing}</td>
                            <td className="admin-td">{n.status ? <span className="admin-badge">{n.status}</span> : null}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )}
        </>
      )}

      {inspectCall ? <CallDetail companyId={inspectCall.companyId} callId={inspectCall.callId} onClose={() => setInspectCall(null)} /> : null}
    </div>
  );
}
