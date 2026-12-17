// Super-admin (Internal Control) Platform Overview - wired to the real /internal/v1/overview API.
// Styling matches the earlier reference design; the data underneath is now real, not sample rows.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi, InternalApiError } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

// Real outcome codes: booked, follow_up, escalated, completed, cancelled, no_request, no_answer.
function outcomeBadgeClass(code) {
  if (code === 'booked' || code === 'completed') return `admin-badge--${code}`;
  if (code === 'follow_up') return 'admin-badge--review';
  if (code === 'escalated') return 'admin-badge--failed';
  if (code === 'no_answer') return 'admin-badge--callback';
  return ''; // cancelled, no_request, or anything else: neutral
}

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '';
  const total = Math.max(0, Math.round(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatSeconds(ms) {
  if (ms === null || ms === undefined) return '—';
  return `${(ms / 1000).toFixed(1)} s`;
}

const DISTRIBUTION_LABELS = {
  active: 'Active', trial: 'Trial', past_due: 'Past due', cancelled: 'Cancelled',
  no_plan: 'No plan', suspended: 'Suspended', other: 'Other',
};

export default function PlatformOverview() {
  const [companyScope, setCompanyScope] = useState('');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [companies, setCompanies] = useState([]);
  const [companyScopeHidden, setCompanyScopeHidden] = useState(false);
  const [state, setState] = useState({ status: 'loading' });
  const [inspectItem, setInspectItem] = useState(null);
  const [inspectCall, setInspectCall] = useState(null);
  const [showSystemsModal, setShowSystemsModal] = useState(false);

  const canRead = canInternal('overview.read');

  // A light company list, just for the scope dropdown - not the Companies screen's own paging.
  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 200 } })
      .then((data) => setCompanies(data.items || []))
      .catch((error) => {
        if (error instanceof InternalApiError && error.status === 403) setCompanyScopeHidden(true);
      });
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
  const needsAttention = data?.needs_attention || [];
  const workspaceDistribution = data?.workspace_distribution || null;
  const recentConversations = data?.recent_conversations;
  const scopeLabel = companyScope ? (companies.find((c) => c.id === companyScope)?.name || companyScope) : 'All companies';

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Overview" />

      <div className="admin-filters-bar">
        {!companyScopeHidden ? (
          <div className="admin-filter-group">
            <label className="admin-filter-label">Company scope</label>
            <select className="admin-select" value={companyScope} onChange={(e) => setCompanyScope(e.target.value)}>
              <option value="">All companies</option>
              {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        ) : null}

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
          <div className="admin-kpi-grid">
            <div className="admin-kpi-card">
              <div className="admin-kpi-label">Companies</div>
              <div className="admin-kpi-val">{data.companies ?? ''}</div>
              <div className="admin-kpi-sub">Current account snapshot</div>
            </div>
            {data.conversations !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Conversations</div>
                <div className="admin-kpi-val">{data.conversations}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
            ) : null}
            {data.booked_outcomes !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Booked outcomes</div>
                <div className="admin-kpi-val">{data.booked_outcomes}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
            ) : null}
            {data.call_failures !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Call failures</div>
                <div className="admin-kpi-val">{data.call_failures}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
            ) : null}
            {data.unanswered_outbound !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Unanswered outbound</div>
                <div className="admin-kpi-val">{data.unanswered_outbound}</div>
                <div className="admin-kpi-sub">Within selected activity period</div>
              </div>
            ) : null}
            {data.long_calls !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Long calls</div>
                <div className="admin-kpi-val">{data.long_calls}</div>
                <div className="admin-kpi-sub">Over {data.long_call_seconds ? Math.round(data.long_call_seconds / 60) : 5} min, within selected activity period</div>
              </div>
            ) : null}
            {data.latency ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Average AI reply</div>
                <div className="admin-kpi-val">{formatSeconds(data.latency.average_reply_ms)}</div>
                <div className="admin-kpi-sub">worst {formatSeconds(data.latency.worst_reply_ms)}</div>
              </div>
            ) : null}
            {data.slow_calls !== undefined ? (
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Slow calls</div>
                <div className="admin-kpi-val">{data.slow_calls}</div>
                <div className="admin-kpi-sub">Reply time over {data.latency?.slow_call_ms ? (data.latency.slow_call_ms / 1000).toFixed(1) : '3.0'} s on average</div>
              </div>
            ) : null}
          </div>

          <div className="admin-mid-grid">
            <div className="admin-card">
              <div className="admin-card-head">
                <h2 className="admin-card-title">Needs attention</h2>
                {workspaceDistribution ? (
                  <button type="button" className="admin-card-link" onClick={() => setShowSystemsModal(true)}>
                    Systems view →
                  </button>
                ) : null}
              </div>

              <div>
                {needsAttention.length === 0 ? (
                  <p className="muted" style={{ margin: '14px 0' }}>Nothing needs attention right now.</p>
                ) : (
                  needsAttention.map((item, i) => (
                    <div key={`${item.kind}-${item.company_id || i}-${i}`} className="admin-attention-item">
                      <div>
                        <div className="admin-attention-title">{item.title}</div>
                        <div className="admin-attention-sub" style={item.severity === 'bad' ? { color: '#b91c1c' } : undefined}>
                          {item.detail}
                        </div>
                      </div>
                      <button type="button" className="admin-action-btn" onClick={() => setInspectItem(item)}>
                        Inspect
                      </button>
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
                {!workspaceDistribution ? (
                  <p className="muted" style={{ margin: '14px 0' }}>No data yet.</p>
                ) : (
                  Object.entries(workspaceDistribution).map(([key, count]) => (
                    <div key={key} className="admin-dist-row">
                      <span className="admin-dist-label">{DISTRIBUTION_LABELS[key] || key}</span>
                      <span className="admin-dist-count">{count}</span>
                    </div>
                  ))
                )}
                <p className="admin-dist-foot">
                  Account status is separate from integration and agent health.
                </p>
              </div>
            </div>
          </div>

          {(data.long_calls_by_company?.length || data.slow_calls_by_company?.length) ? (
            <div className="admin-mid-grid">
              {data.long_calls_by_company?.length ? (
                <div className="admin-card">
                  <div className="admin-card-head">
                    <h2 className="admin-card-title">Long calls by company</h2>
                    <a href="/internal/calls" className="admin-card-link">View calls →</a>
                  </div>
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th className="admin-th">COMPANY</th>
                          <th className="admin-th" style={{ width: 100 }}>LONG CALLS</th>
                          <th className="admin-th" style={{ width: 100 }}>LONGEST</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.long_calls_by_company.map((row) => (
                          <tr key={row.company_id}>
                            <td className="admin-td">{row.company_name}</td>
                            <td className="admin-td">{row.long_calls}</td>
                            <td className="admin-td">{formatDuration(row.longest_seconds)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {data.slow_calls_by_company?.length ? (
                <div className="admin-card">
                  <div className="admin-card-head">
                    <h2 className="admin-card-title">Slow calls by company</h2>
                    <a href="/internal/calls" className="admin-card-link">View calls →</a>
                  </div>
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th className="admin-th">COMPANY</th>
                          <th className="admin-th" style={{ width: 100 }}>SLOW CALLS</th>
                          <th className="admin-th" style={{ width: 100 }}>WORST AVG</th>
                          <th className="admin-th" style={{ width: 100 }}>WORST REPLY</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.slow_calls_by_company.map((row) => (
                          <tr key={row.company_id}>
                            <td className="admin-td">{row.company_name}</td>
                            <td className="admin-td">{row.slow_calls}</td>
                            <td className="admin-td">{formatSeconds(row.worst_avg_ms)}</td>
                            <td className="admin-td">{formatSeconds(row.worst_reply_ms)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {recentConversations !== undefined ? (
            <div className="admin-card" style={{ marginBottom: 20 }}>
              <div className="admin-card-head">
                <h2 className="admin-card-title">Recent conversations</h2>
                <a href="/internal/calls" className="admin-card-link">View calls →</a>
              </div>

              {recentConversations.length === 0 ? (
                <p className="muted" style={{ padding: '14px 0' }}>No conversations in this period.</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th className="admin-th" style={{ width: 110 }}>CALL</th>
                        <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                        <th className="admin-th" style={{ width: 140 }}>DIRECTION</th>
                        <th className="admin-th" style={{ width: 110 }}>CHANNEL</th>
                        <th className="admin-th" style={{ width: 110 }}>DURATION</th>
                        <th className="admin-th" style={{ width: 160 }}>OUTCOME</th>
                        <th className="admin-th" style={{ width: 80 }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentConversations.map((call) => (
                        <tr key={`${call.company_id}:${call.id}`}>
                          <td className="admin-td"><span className="admin-call-id">{call.id}</span></td>
                          <td className="admin-td">
                            {call.kind === 'call' ? (
                              <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspectCall(call); }}>{call.company_name}</a>
                            ) : (
                              <span>{call.company_name}</span>
                            )}
                          </td>
                          <td className="admin-td">{call.direction}</td>
                          <td className="admin-td">{call.channel}</td>
                          <td className="admin-td"><span className="admin-duration">{formatDuration(call.duration_seconds)}</span></td>
                          <td className="admin-td">
                            {call.outcome ? <span className={`admin-badge ${outcomeBadgeClass(call.outcome.code)}`}>{call.outcome.label}</span> : null}
                          </td>
                          <td className="admin-td" style={{ textAlign: 'right' }}>
                            {call.kind === 'call' ? <button type="button" className="admin-action-btn" onClick={() => setInspectCall(call)}>Inspect</button> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </>
      ) : null}

      {inspectItem && (
        <Dialog title={`Inspect · ${inspectItem.title}`} onClose={() => setInspectItem(null)}>
          <div style={{ padding: '4px 0' }}>
            {inspectItem.company_name ? (
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Workspace</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{inspectItem.company_name}</div>
              </div>
            ) : null}
            {inspectItem.kind ? (
              <div style={{ marginBottom: 12 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Kind</span>
                <div style={{ fontSize: '0.9rem', color: '#0f172a' }}>{inspectItem.kind}</div>
              </div>
            ) : null}
            {inspectItem.detail ? (
              <div style={{ marginBottom: 16 }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Diagnostic Finding</span>
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{inspectItem.detail}</p>
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectItem(null)}>Dismiss</Button>
            </div>
          </div>
        </Dialog>
      )}

      {inspectCall && (
        <Dialog title={`Conversation · ${inspectCall.id}`} onClose={() => setInspectCall(null)}>
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Company</span>
              <strong style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.company_name}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Direction / Channel</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{[inspectCall.direction, inspectCall.channel].filter(Boolean).join(' · ')}</span>
            </div>
            {inspectCall.duration_seconds !== undefined ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Duration</span>
                <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{formatDuration(inspectCall.duration_seconds)}</span>
              </div>
            ) : null}
            {inspectCall.outcome ? (
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
                <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Outcome</span>
                <span className={`admin-badge ${outcomeBadgeClass(inspectCall.outcome.code)}`}>{inspectCall.outcome.label}</span>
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
              {workspaceDistribution ? Object.entries(workspaceDistribution).map(([key, count]) => (
                <div key={key} style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong>{DISTRIBUTION_LABELS[key] || key}</strong>
                  <span className="admin-badge">{count}</span>
                </div>
              )) : null}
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
