// Super-admin (Internal Control) Integrations - wired to the real /internal/v1/integrations API.
import { useEffect, useState } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

const PAGE_SIZE = 20;

function Field({ label, value }) {
  if (value === undefined || value === null || value === '') return null;
  return (
    <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{label}</span>
      <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>{value}</div>
    </div>
  );
}

function IntegrationDetail({ companyId, provider, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/integrations/${companyId}/${provider}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, provider]);

  const d = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={`Integration diagnostic · ${provider}`} onClose={onClose}>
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
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Connected provider</span>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>{d.provider || provider}</div>
            </div>
            {d.status ? (
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
                <div><span className="admin-badge">{d.status}</span></div>
              </div>
            ) : null}
          </div>
          {d.company_name ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>{d.company_name}</div>
            </div>
          ) : null}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
            <Field label="Last sync" value={d.last_sync_at ? new Date(d.last_sync_at).toLocaleString() : null} />
            <Field label="Records in last sync" value={d.records_synced} />
            <Field label="Auth type" value={d.auth_type} />
            <Field label="Sync frequency" value={d.sync_frequency} />
          </div>
          {d.sync_scope ? (
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Synchronized data objects</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>{d.sync_scope}</div>
            </div>
          ) : null}
          {d.detail ? (
            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Diagnostic finding</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>{d.detail}</p>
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

export default function InternalIntegrations() {
  const canRead = canInternal('integrations.read');
  const [company, setCompany] = useState('all');
  const [companies, setCompanies] = useState([]);
  const [offset, setOffset] = useState(0);
  const [list, setList] = useState({ status: 'loading' });
  const [inspect, setInspect] = useState(null); // {companyId, provider} | null

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 100 } }).then((data) => setCompanies(data.items || [])).catch(() => {});
  }, [canRead]);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/integrations', { params: { company: company === 'all' ? undefined : company, limit: PAGE_SIZE, offset } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { if (canRead) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, company, offset]);

  const resetFilters = () => { setCompany('all'); setOffset(0); toast('Filters reset.'); };

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Integrations" />
        <p className="muted" style={{ padding: '24px 0' }}>Your role cannot see this.</p>
      </div>
    );
  }

  const items = list.status === 'ready' ? (list.data.items || []) : [];
  const total = list.status === 'ready' ? (list.data.total ?? items.length) : 0;

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Integrations" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select className="admin-select" value={company} onChange={(e) => { setOffset(0); setCompany(e.target.value); }}>
            <option value="all">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <button type="button" className="admin-reset-btn" onClick={resetFilters}>Reset filters</button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row"><h1 className="admin-title">Integrations</h1></div>
        <p className="admin-subtitle">See connection status and the latest synchronization outcome.</p>
      </div>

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
                  <th className="admin-th" style={{ width: 180 }}>PROVIDER</th>
                  <th className="admin-th" style={{ width: 240 }}>COMPANY</th>
                  <th className="admin-th" style={{ width: 180 }}>STATUS</th>
                  <th className="admin-th" style={{ width: 180 }}>LAST SYNC</th>
                  <th className="admin-th" style={{ width: 190 }}>RECORDS IN LAST SYNC</th>
                  <th className="admin-th" style={{ width: 140 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No integrations match your filters.</td></tr>
                ) : (
                  items.map((item) => (
                    <tr key={item.id || `${item.company}-${item.provider}`}>
                      {item.error ? (
                        <td className="admin-td" colSpan={6}>
                          <span style={{ fontWeight: 500, color: '#0f172a' }}>{item.name || item.company}</span>
                          <span className="note-line" style={{ marginLeft: 8 }}>{item.error}</span>
                        </td>
                      ) : (
                        <>
                          <td className="admin-td" style={{ color: '#0f172a', fontWeight: 500 }}>{item.provider}</td>
                          <td className="admin-td">
                            <a href="#inspect" className="admin-company-link" onClick={(e) => { e.preventDefault(); setInspect({ companyId: item.company || item.company_id, provider: item.provider }); }}>
                              {item.company_name || item.company}
                            </a>
                          </td>
                          <td className="admin-td">{item.status ? <span className="admin-badge">{item.status}</span> : null}</td>
                          <td className="admin-td" style={{ color: '#334155' }}>{item.last_sync_at ? new Date(item.last_sync_at).toLocaleString() : ''}</td>
                          <td className="admin-td" style={{ color: '#334155' }}>{item.records_synced ?? ''}</td>
                          <td className="admin-td" style={{ textAlign: 'right' }}>
                            <button type="button" className="admin-action-btn" onClick={() => setInspect({ companyId: item.company || item.company_id, provider: item.provider })}>Inspect connection</button>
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

        {list.status === 'ready' && total > PAGE_SIZE ? (
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <span className="muted small">{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}</span>
            <button type="button" className="admin-action-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Prev</button>
            <button type="button" className="admin-action-btn" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
          </div>
        ) : null}
      </div>

      {inspect ? <IntegrationDetail companyId={inspect.companyId} provider={inspect.provider} onClose={() => setInspect(null)} /> : null}
    </div>
  );
}
