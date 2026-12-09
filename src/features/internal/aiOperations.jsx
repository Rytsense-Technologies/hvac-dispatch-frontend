// Super-admin (Internal Control) AI operations - wired to the real /internal/v1/agents API.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';


// `choices`/`schedule` on the agent-detail response can be an object keyed by setting (e.g. the
// receptionist's {hours, voice, closed_message, ...}) - rendering an object directly as JSX
// children throws ("Objects are not valid as a React child"), which is what used to blank this
// whole page's content down to the SectionBoundary fallback. Render any non-primitive value as
// JSON instead of guessing its shape.
function renderDetailValue(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'object') {
    return (
      <pre style={{ margin: 0, fontSize: '0.8rem', color: '#334155', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, padding: 8, whiteSpace: 'pre-wrap' }}>
        {JSON.stringify(value, null, 2)}
      </pre>
    );
  }
  return String(value);
}

function KeyValueRows({ data }) {
  return (
    <div style={{ marginTop: 4 }}>
      {Object.entries(data).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '4px 0', borderBottom: '1px solid #f1f5f9' }}>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>{k}</span>
          <span style={{ fontSize: '0.85rem', color: '#334155', textAlign: 'right' }}>{renderDetailValue(v)}</span>
        </div>
      ))}
    </div>
  );
}

function AgentDetail({ companyId, agentId, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/agents/${companyId}/${agentId}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, agentId]);

  const a = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={a ? `Agent · ${a.name}` : 'Agent'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {a ? (
        <div style={{ padding: '4px 0' }}>
          {a.role ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Role</span>
              <div style={{ fontSize: '0.9rem', color: '#0f172a' }}>{a.role}</div>
            </div>
          ) : null}
          {a.status ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
              <div><span className="admin-badge">{a.status}</span></div>
            </div>
          ) : null}
          {a.group ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Group</span>
              <div style={{ fontSize: '0.9rem', color: '#0f172a' }}>{a.group}</div>
            </div>
          ) : null}
          {a.does ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Does</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{a.does}</p>
            </div>
          ) : null}
          {a.choices ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Choices</span>
              {typeof a.choices === 'object' ? (
                <KeyValueRows data={a.choices} />
              ) : (
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{a.choices}</p>
              )}
            </div>
          ) : null}
          {a.schedule ? (
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Schedule</span>
              {typeof a.schedule === 'object' ? (
                <KeyValueRows data={a.schedule} />
              ) : (
                <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{a.schedule}</p>
              )}
            </div>
          ) : null}
          <div className="right"><Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button></div>
        </div>
      ) : null}
    </Dialog>
  );
}

export default function InternalAiOperations() {
  const canRead = canInternal('agents.read');
  const [company, setCompany] = useState('');
  const [companies, setCompanies] = useState([]);
  const [showCompanyFilter, setShowCompanyFilter] = useState(true);
  const [list, setList] = useState({ status: 'loading' });
  const [selected, setSelected] = useState(null); // {companyId, agentId} | null

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 200 } })
      .then((data) => setCompanies(data.items || []))
      .catch((error) => { if (error.status === 403) setShowCompanyFilter(false); });
  }, [canRead]);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/agents', { params: { company: company || undefined } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { if (canRead) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, company]);

  const resetFilters = () => { setCompany(''); toast('Filters reset.'); };

  const items = list.status === 'ready' ? (list.data.items || []) : [];

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="AI operations" />

      {!canRead ? (
        <div className="admin-card" style={{ marginTop: 16 }}><p className="muted">Your role cannot see this.</p></div>
      ) : (
        <>
          <div className="admin-filters-bar">
            {showCompanyFilter ? (
              <div className="admin-filter-group">
                <label className="admin-filter-label">Company</label>
                <select className="admin-select" value={company} onChange={(e) => setCompany(e.target.value)}>
                  <option value="">All companies</option>
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            ) : null}
            <button type="button" className="admin-reset-btn" onClick={resetFilters}>Reset filters</button>
          </div>

          <div className="admin-header-area">
            <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
            <div className="admin-title-row">
              <h1 className="admin-title">AI operations</h1>
            </div>
            <p className="admin-subtitle">Inspect agent configuration across workspaces.</p>
          </div>

          {list.status === 'ready' ? (
            <div className="admin-kpi-grid">
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Active</div>
                <div className="admin-kpi-val">{list.data.active ?? ''}</div>
              </div>
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Paused</div>
                <div className="admin-kpi-val">{list.data.paused ?? ''}</div>
              </div>
              <div className="admin-kpi-card">
                <div className="admin-kpi-label">Off</div>
                <div className="admin-kpi-val">{list.data.off ?? ''}</div>
              </div>
            </div>
          ) : null}

          <div className="admin-card">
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
                      <th className="admin-th" style={{ width: 200 }}>AGENT</th>
                      <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                      <th className="admin-th" style={{ width: 260 }}>ROLE</th>
                      <th className="admin-th" style={{ width: 160 }}>STATUS</th>
                      <th className="admin-th" style={{ width: 120 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.length === 0 ? (
                      <tr><td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No agents found.</td></tr>
                    ) : (
                      items.map((item) => (
                        <tr key={`${item.company_id}:${item.agent_id}`}>
                          {item.error ? (
                            <td className="admin-td" colSpan={5} style={{ color: '#b91c1c' }}>{item.name || item.agent_id}: {item.error}</td>
                          ) : (
                            <>
                              <td className="admin-td" style={{ color: '#334155' }}>{item.name}</td>
                              <td className="admin-td" style={{ color: '#334155' }}>{item.company_name}</td>
                              <td className="admin-td" style={{ color: '#334155' }}>{item.role}</td>
                              <td className="admin-td">{item.status ? <span className="admin-badge">{item.status}</span> : null}</td>
                              <td className="admin-td" style={{ textAlign: 'right' }}>
                                <button type="button" className="admin-action-btn" onClick={() => setSelected({ companyId: item.company_id, agentId: item.agent_id })}>Inspect agent</button>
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
          </div>
        </>
      )}

      {selected ? <AgentDetail companyId={selected.companyId} agentId={selected.agentId} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
