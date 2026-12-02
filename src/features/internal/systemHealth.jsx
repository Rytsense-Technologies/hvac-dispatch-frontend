// Super-admin (Internal Control) System health - wired to the real /internal/v1/health API.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PERIOD_TO_HOURS = { today: 24, '7d': 168, '30d': 720, month: 720 };

function ExceptionDetail({ id, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/health/exceptions/${id}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [id]);

  const d = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={d ? `Investigate exception · ${d.provider || d.title || ''}` : 'Investigate exception'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {d ? (
        <div style={{ padding: '4px 0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
            <div>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Exception</span>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{d.title || d.provider}</div>
            </div>
            {d.severity ? (
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Severity</span>
                <div><span className="admin-badge admin-badge--failed">{d.severity}</span></div>
              </div>
            ) : null}
          </div>
          {d.company_name ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target company</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>{d.company_name}</div>
            </div>
          ) : null}
          {d.detail ? (
            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Technical diagnostic</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{d.detail}</p>
            </div>
          ) : null}
          {d.resolution ? (
            <div style={{ padding: '12px 14px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0', marginBottom: 16 }}>
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Recommended resolution</strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>{d.resolution}</p>
            </div>
          ) : null}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
            <Button className="btn btn--outline btn--small" onClick={onClose}>Dismiss</Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

export default function InternalSystemHealth() {
  const canRead = canInternal('health.read');
  const [company, setCompany] = useState('all');
  const [companies, setCompanies] = useState([]);
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [services, setServices] = useState({ status: 'loading' });
  const [exceptions, setExceptions] = useState({ status: 'loading' });
  const [investigatingId, setInvestigatingId] = useState(null);

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 100 } }).then((data) => setCompanies(data.items || [])).catch(() => {});
  }, [canRead]);

  const loadServices = () => {
    setServices((s) => ({ ...s, status: 'loading' }));
    internalApi('/health').then((data) => setServices({ status: 'ready', data })).catch((error) => setServices({ status: 'error', error }));
  };

  const loadExceptions = () => {
    setExceptions((s) => ({ ...s, status: 'loading' }));
    internalApi('/health/history', { params: { hours: PERIOD_TO_HOURS[activityPeriod], company: company === 'all' ? undefined : company } })
      .then((data) => setExceptions({ status: 'ready', data }))
      .catch((error) => setExceptions({ status: 'error', error }));
  };

  useEffect(() => { if (canRead) loadServices(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead]);
  useEffect(() => { if (canRead) loadExceptions(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, company, activityPeriod]);

  const resetFilters = () => { setCompany('all'); setActivityPeriod('7d'); toast('Filters reset.'); };

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="System health" />
        <p className="muted" style={{ padding: '24px 0' }}>Your role cannot see this.</p>
      </div>
    );
  }

  const serviceList = services.status === 'ready' ? (services.data.items || services.data || []) : [];
  const exceptionList = exceptions.status === 'ready' ? (exceptions.data.items || exceptions.data || []) : [];

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="System health" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select className="admin-select" value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="all">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="admin-filter-group">
          <label className="admin-filter-label">Activity period</label>
          <select className="admin-select" value={activityPeriod} onChange={(e) => setActivityPeriod(e.target.value)}>
            <option value="7d">Last 7 days</option>
            <option value="today">Today</option>
            <option value="30d">Last 30 days</option>
            <option value="month">This month</option>
          </select>
        </div>
        <button type="button" className="admin-reset-btn" onClick={resetFilters}>Reset filters</button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row"><h1 className="admin-title">System health</h1></div>
        <p className="admin-subtitle">Triage platform exceptions and provider dependencies.</p>
      </div>

      <div className="admin-card" style={{ marginBottom: 24 }}>
        <div className="admin-card-head" style={{ marginBottom: 14 }}><h2 className="admin-card-title">Service status</h2></div>

        {services.status === 'loading' ? <p className="muted">Loading…</p> : null}
        {services.status === 'error' ? (
          <div className="stack">
            <p className="note-line" role="alert">{services.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={loadServices}>Retry</Button>
          </div>
        ) : null}
        {services.status === 'ready' ? (
          serviceList.length === 0 ? (
            <p className="muted" style={{ margin: '14px 0' }}>No services reported.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th className="admin-th" style={{ width: 260 }}>SERVICE</th>
                    <th className="admin-th" style={{ width: 180 }}>STATE</th>
                    <th className="admin-th">OBSERVATION</th>
                  </tr>
                </thead>
                <tbody>
                  {serviceList.map((s) => (
                    <tr key={s.id || s.service}>
                      <td className="admin-td" style={{ color: '#334155' }}>{s.service || s.name}</td>
                      <td className="admin-td">{s.state ? <span className="admin-badge">{s.state}</span> : null}</td>
                      <td className="admin-td" style={{ color: '#334155' }}>{s.observation}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </div>

      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 16 }}><h2 className="admin-card-title">Recent exceptions in scope</h2></div>

        {exceptions.status === 'loading' ? <p className="muted">Loading…</p> : null}
        {exceptions.status === 'error' ? (
          <div className="stack">
            <p className="note-line" role="alert">{exceptions.error.message}</p>
            <Button className="btn btn--outline btn--small" onClick={loadExceptions}>Retry</Button>
          </div>
        ) : null}
        {exceptions.status === 'ready' ? (
          exceptionList.length === 0 ? (
            <p style={{ margin: '14px 0', fontSize: '0.85rem', color: '#64748b' }}>No open exceptions for the selected company scope.</p>
          ) : (
            exceptionList.map((item) => (
              <div key={item.id} className="admin-attention-item">
                <div>
                  <div className="admin-attention-title">{item.title}</div>
                  <div className="admin-attention-sub">{item.subtitle}</div>
                </div>
                <button type="button" className="admin-action-btn" onClick={() => setInvestigatingId(item.id)}>Investigate</button>
              </div>
            ))
          )
        ) : null}
      </div>

      {investigatingId ? <ExceptionDetail id={investigatingId} onClose={() => setInvestigatingId(null)} /> : null}
    </div>
  );
}
