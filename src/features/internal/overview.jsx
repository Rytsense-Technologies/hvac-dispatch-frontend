// Super-admin (Internal Control) Platform Overview - wired to the real /internal/v1/overview API.
// Styling matches the earlier reference design; the data underneath is now real, not sample rows.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

function outcomeBadgeClass(code) {
  if (code === 'booked') return 'admin-badge--booked';
  if (code === 'callback') return 'admin-badge--callback';
  if (code === 'review') return 'admin-badge--review';
  return 'admin-badge--failed';
}

export default function PlatformOverview() {
  const [companyScope, setCompanyScope] = useState('');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [companies, setCompanies] = useState([]);
  const [state, setState] = useState({ status: 'loading' });
  const [inspectItem, setInspectItem] = useState(null);
  const [inspectCall, setInspectCall] = useState(null);
  const [showSystemsModal, setShowSystemsModal] = useState(false);

  const canRead = canInternal('overview.read');

  // A light company list, just for the scope dropdown - not the Companies screen's own paging.
  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 100 } })
      .then((data) => setCompanies(data.items || []))
      .catch(() => {});
  }, [canRead]);

  const load = () => {
    setState({ status: 'loading' });
    internalApi('/overview', { params: { period: activityPeriod, company: companyScope || undefined } })
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => {
    if (!canRead) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, activityPeriod, companyScope]);

  const resetFilters = () => {
    setCompanyScope('');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Overview" />
        <p className="note-line" role="alert" style={{ marginTop: 24 }}>Your role cannot see this.</p>
      </div>
    );
  }

  const data = state.status === 'ready' ? state.data : null;
  const metrics = data?.metrics || null;
  const attentionList = data?.attention || [];
  const distribution = data?.distribution || [];
  const conversations = data?.conversations || [];
  const scopeLabel = companyScope ? (companies.find((c) => c.id === companyScope)?.name || companyScope) : 'All companies';

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Overview" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select className="admin-select" value={companyScope} onChange={(e) => setCompanyScope(e.target.value)}>
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <div className="admin-filter-group">
          <label className="admin-filter-label">Activity period</label>
          <select className="admin-select" value={activityPeriod} onChange={(e) => setActivityPeriod(e.target.value)}>
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </div>

        <button type="button" className="admin-reset-btn" onClick={resetFilters}>
          Reset filters
        </button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Platform overview</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Monitor customer workspaces and the exceptions that need your team.
        </p>
      </div>

      {state.status === 'loading' ? <p className="muted" style={{ padding: '24px 0' }}>Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack" style={{ padding: '24px 0' }}>
          <p className="note-line" role="alert">{state.error.message}</p>
          <div><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}

      {data ? (
        <>
          {metrics ? (
            <div className="admin-kpi-grid">
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Companies</div>
                <div className="admin-kpi-val">{metrics.companies ?? ''}</div>
                <div className="admin-kpi-sub">Current account snapshot</div>
              </div>
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Conversations</div>
                <div className="admin-kpi-val">{metrics.conversations ?? ''}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Booked outcomes</div>
                <div className="admin-kpi-val">{metrics.booked ?? ''}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Call failures</div>
                <div className="admin-kpi-val">{metrics.failures ?? ''}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
            </div>
          ) : null}

          <div className="admin-mid-grid">
            <div className="admin-card">
              <div className="admin-card-head">
                <h2 className="admin-card-title">Needs attention</h2>
                {distribution.length ? (
                  <button type="button" className="admin-card-link" onClick={() => setShowSystemsModal(true)}>
                    Systems view →
                  </button>
                ) : null}
              </div>

              <div>
                {attentionList.length === 0 ? (
                  <p className="muted" style={{ margin: '14px 0' }}>Nothing needs attention right now.</p>
                ) : (
                  attentionList.map((item) => (
                    <div key={item.id} className="admin-attention-item">
                      <div>
                        <div className="admin-attention-title">{item.title || item.name}</div>
                        {item.error ? (
                          <div className="admin-attention-sub" style={{ color: '#b91c1c' }}>{item.error}</div>
                        ) : (
                          <div className="admin-attention-sub">{item.subtitle}</div>
                        )}
                      </div>
                      {!item.error ? (
                        <button type="button" className="admin-action-btn" onClick={() => setInspectItem(item)}>
                          {item.actionLabel || 'Inspect'}
                        </button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="admin-card">
              <div className="admin-card-head">
                <h2 className="admin-card-title">Workspace distribution</h2>
              </div>

              <div>
                {distribution.length === 0 ? (
                  <p className="muted" style={{ margin: '14px 0' }}>No data yet.</p>
                ) : (
                  distribution.map((row) => (
                    <div key={row.label} className="admin-dist-row">
                      <span className="admin-dist-label">{row.label}</span>
                      <span className="admin-dist-count">{row.count}</span>
                    </div>
                  ))
                )}
                <p className="admin-dist-foot">
                  Account status is separate from integration and agent health.
                </p>
              </div>
            </div>
          </div>

          <div className="admin-card" style={{ marginBottom: 20 }}>
            <div className="admin-card-head">
              <h2 className="admin-card-title">Recent conversations</h2>
              <a href="/internal/calls" className="admin-card-link">View calls →</a>
            </div>

            {conversations.length === 0 ? (
              <p className="muted" style={{ padding: '14px 0' }}>No conversations in this period.</p>
            ) : (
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
                    {conversations.map((call) => (
                      <tr key={call.id}>
                        <td className="admin-td"><span className="admin-call-id">{call.code}</span></td>
                        <td className="admin-td">
                          {call.error ? (
                            <span style={{ color: '#b91c1c' }}>{call.company || call.name} · {call.error}</span>
                          ) : (
                            <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspectCall(call); }}>{call.company}</a>
                          )}
                        </td>
                        <td className="admin-td">
                          <div className="admin-type-main">{call.type}</div>
                          <div className="admin-type-sub">{call.agent}</div>
                        </td>
                        <td className="admin-td"><span className="admin-duration">{call.duration}</span></td>
                        <td className="admin-td">
                          {call.outcome ? <span className={`admin-badge ${outcomeBadgeClass(call.outcomeCode)}`}>{call.outcome}</span> : null}
                        </td>
                        <td className="admin-td" style={{ textAlign: 'right' }}>
                          {!call.error ? <button type="button" className="admin-action-btn" onClick={() => setInspectCall(call)}>Inspect</button> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {inspectItem && (
        <Dialog title={`Inspect · ${inspectItem.title || inspectItem.name}`} onClose={() => setInspectItem(null)}>
          <div style={{ padding: '4px 0' }}>
            {inspectItem.company ? (
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Workspace</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{inspectItem.company}</div>
              </div>
            ) : null}
            {inspectItem.system ? (
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>System</span>
                <div style={{ fontSize: '0.9rem', color: '#0f172a' }}>{inspectItem.system}</div>
              </div>
            ) : null}
            {inspectItem.issue ? (
              <div style={{ marginBottom: 16 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Diagnostic Finding</span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{inspectItem.issue}</p>
              </div>
            ) : null}
            {inspectItem.actionRequired ? (
              <div style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 16 }}>
                <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Recommended Action</strong>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>{inspectItem.actionRequired}</p>
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectItem(null)}>Dismiss</Button>
            </div>
          </div>
        </Dialog>
      )}

      {inspectCall && (
        <Dialog title={`Conversation · ${inspectCall.code}`} onClose={() => setInspectCall(null)}>
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Company</span>
              <strong style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.company}</strong>
            </div>
            {inspectCall.caller ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Caller</span>
                <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.caller}{inspectCall.phone ? ` (${inspectCall.phone})` : ''}</span>
              </div>
            ) : null}
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Type / Agent</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{[inspectCall.type, inspectCall.agent].filter(Boolean).join(' · ')}</span>
            </div>
            {inspectCall.duration ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Duration</span>
                <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.duration}</span>
              </div>
            ) : null}
            {inspectCall.outcome ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
                <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Outcome</span>
                <span className={`admin-badge ${outcomeBadgeClass(inspectCall.outcomeCode)}`}>{inspectCall.outcome}</span>
              </div>
            ) : null}
            {inspectCall.transcript ? (
              <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12, marginBottom: 16 }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0f172a', display: 'block', marginBottom: 4 }}>Transcript Summary</span>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{inspectCall.transcript}</p>
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <a href="/internal/calls" className="btn btn--outline btn--small" style={{ textDecoration: 'none' }}>Open in Calls</a>
              <Button className="btn btn--primary btn--small" onClick={() => setInspectCall(null)}>Done</Button>
            </div>
          </div>
        </Dialog>
      )}

      {showSystemsModal && (
        <Dialog title="Systems View · Workspace Health" onClose={() => setShowSystemsModal(false)}>
          <div style={{ padding: '4px 0' }}>
            <p style={{ margin: '0 0 14px 0', fontSize: '0.88rem', color: '#475569' }}>
              Workspace distribution for the selected activity period and company scope.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              {distribution.map((row) => (
                <div key={row.label} style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{row.label}</strong>
                  <span className="admin-badge">{row.count}</span>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button className="btn btn--primary btn--small" onClick={() => setShowSystemsModal(false)}>Close</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
