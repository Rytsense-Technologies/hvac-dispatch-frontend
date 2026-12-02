// Super-admin (Internal Control) Calls & numbers - wired to the real /internal/v1 API
// (GET /calls, GET /calls/{company}/{call_id}, GET /numbers).
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 20;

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
    <Dialog title={c ? `Call · ${c.code || c.id}` : 'Call'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {c ? (
        <div style={{ padding: '4px 0' }}>
          {c.caller || c.phone ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Caller</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{[c.caller, c.phone].filter(Boolean).join(' · ')}</span>
            </div>
          ) : null}
          {c.type || c.agent ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Type / Agent</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{[c.type, c.agent].filter(Boolean).join(' · ')}</span>
            </div>
          ) : null}
          {c.duration ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Duration</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{c.duration}</span>
            </div>
          ) : null}
          {c.outcome ? (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Outcome</span>
              <span className="admin-badge">{c.outcome}</span>
            </div>
          ) : null}
          {c.transcript ? (
            <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12, marginBottom: 16 }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0f172a', display: 'block', marginBottom: 4 }}>Transcript</span>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{c.transcript}</p>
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
  const [companies, setCompanies] = useState([]);
  const [callsOffset, setCallsOffset] = useState(0);
  const [numbersOffset, setNumbersOffset] = useState(0);
  const [calls, setCalls] = useState({ status: 'loading' });
  const [numbers, setNumbers] = useState({ status: 'loading' });
  const [inspectCall, setInspectCall] = useState(null); // {companyId, callId} | null

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 100 } }).then((data) => setCompanies(data.items || [])).catch(() => {});
  }, [canRead]);

  const loadCalls = () => {
    setCalls((s) => ({ ...s, status: 'loading' }));
    internalApi('/calls', { params: { company: company || undefined, limit: PAGE_SIZE, offset: callsOffset } })
      .then((data) => setCalls({ status: 'ready', data }))
      .catch((error) => setCalls({ status: 'error', error }));
  };
  const loadNumbers = () => {
    setNumbers((s) => ({ ...s, status: 'loading' }));
    internalApi('/numbers', { params: { company: company || undefined, limit: PAGE_SIZE, offset: numbersOffset } })
      .then((data) => setNumbers({ status: 'ready', data }))
      .catch((error) => setNumbers({ status: 'error', error }));
  };

  useEffect(() => { if (canRead && tab === 'calls') loadCalls(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, tab, company, callsOffset]);
  useEffect(() => { if (canRead && tab === 'numbers') loadNumbers(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, tab, company, numbersOffset]);

  const resetFilters = () => { setCompany(''); setCallsOffset(0); setNumbersOffset(0); toast('Filters reset.'); };

  const callItems = calls.status === 'ready' ? (calls.data.items || []) : [];
  const callTotal = calls.status === 'ready' ? (calls.data.total ?? callItems.length) : 0;
  const numberItems = numbers.status === 'ready' ? (numbers.data.items || []) : [];
  const numberTotal = numbers.status === 'ready' ? (numbers.data.total ?? numberItems.length) : 0;

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Calls & numbers" />

      {!canRead ? (
        <div className="admin-card" style={{ marginTop: 16 }}><p className="muted">Your role cannot see this.</p></div>
      ) : (
        <>
          <div className="admin-filters-bar">
            <div className="admin-filter-group">
              <label className="admin-filter-label">Company</label>
              <select className="admin-select" value={company} onChange={(e) => { setCallsOffset(0); setNumbersOffset(0); setCompany(e.target.value); }}>
                <option value="">All companies</option>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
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
                        <th className="admin-th" style={{ width: 110 }}>CALL</th>
                        <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                        <th className="admin-th" style={{ width: 180 }}>TYPE / AGENT</th>
                        <th className="admin-th" style={{ width: 110 }}>DURATION</th>
                        <th className="admin-th" style={{ width: 160 }}>OUTCOME</th>
                        <th className="admin-th" style={{ width: 80 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {callItems.length === 0 ? (
                        <tr><td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No calls found.</td></tr>
                      ) : (
                        callItems.map((call) => (
                          <tr key={call.id}>
                            {call.error ? (
                              <td className="admin-td" colSpan={6} style={{ color: '#b91c1c' }}>{call.code || call.id}: {call.error}</td>
                            ) : (
                              <>
                                <td className="admin-td"><span className="admin-call-id">{call.code || call.id}</span></td>
                                <td className="admin-td">
                                  <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspectCall({ companyId: call.company_id, callId: call.id }); }}>{call.company_name}</a>
                                </td>
                                <td className="admin-td">
                                  <div className="admin-type-main">{call.type}</div>
                                  <div className="admin-type-sub">{call.agent}</div>
                                </td>
                                <td className="admin-td"><span className="admin-duration">{call.duration}</span></td>
                                <td className="admin-td">{call.outcome ? <span className="admin-badge">{call.outcome}</span> : null}</td>
                                <td className="admin-td" style={{ textAlign: 'right' }}>
                                  <button type="button" className="admin-action-btn" onClick={() => setInspectCall({ companyId: call.company_id, callId: call.id })}>Inspect</button>
                                </td>
                              </>
                            )}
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
                        <th className="admin-th" style={{ width: 200 }}>PHONE NUMBER</th>
                        <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                        <th className="admin-th" style={{ width: 180 }}>ASSIGNED AGENT</th>
                        <th className="admin-th" style={{ width: 160 }}>TYPE</th>
                        <th className="admin-th" style={{ width: 120 }}>STATUS</th>
                      </tr>
                    </thead>
                    <tbody>
                      {numberItems.length === 0 ? (
                        <tr><td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No phone numbers found.</td></tr>
                      ) : (
                        numberItems.map((n) => (
                          <tr key={n.id}>
                            {n.error ? (
                              <td className="admin-td" colSpan={5} style={{ color: '#b91c1c' }}>{n.number || n.id}: {n.error}</td>
                            ) : (
                              <>
                                <td className="admin-td" style={{ fontWeight: 600, color: '#0f172a' }}>{n.number}</td>
                                <td className="admin-td"><span style={{ color: '#0284c7', fontWeight: 500 }}>{n.company_name}</span></td>
                                <td className="admin-td" style={{ color: '#334155' }}>{n.assigned_agent}</td>
                                <td className="admin-td" style={{ color: '#64748b' }}>{n.type}</td>
                                <td className="admin-td">{n.status ? <span className="admin-badge">{n.status}</span> : null}</td>
                              </>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {numbers.status === 'ready' && numberTotal > PAGE_SIZE ? (
                <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <span className="muted small">{numbersOffset + 1}–{Math.min(numbersOffset + PAGE_SIZE, numberTotal)} of {numberTotal}</span>
                  <button type="button" className="admin-action-btn" disabled={numbersOffset === 0} onClick={() => setNumbersOffset(Math.max(0, numbersOffset - PAGE_SIZE))}>Prev</button>
                  <button type="button" className="admin-action-btn" disabled={numbersOffset + PAGE_SIZE >= numberTotal} onClick={() => setNumbersOffset(numbersOffset + PAGE_SIZE)}>Next</button>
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
