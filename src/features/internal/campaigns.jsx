// Super-admin (Internal Control) Campaigns - wired to the real /internal/v1/campaigns API.
// View-only: no actions are specified for this screen. Not paged - GET /campaigns has no offset.
import { useEffect, useState } from 'react';
import { Dialog, Button } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

function prettifyKey(key) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

// Generic key/value dump for a detail object, so nothing the API returns is hidden and nothing
// that isn't returned is invented.
function FieldList({ obj, skip = [] }) {
  const entries = Object.entries(obj || {}).filter(([k, v]) => !skip.includes(k) && v !== null && v !== undefined && v !== '');
  if (entries.length === 0) return null;
  return (
    <div className="stack">
      {entries.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b', flexShrink: 0 }}>{prettifyKey(k)}</span>
          <span style={{ fontSize: '0.85rem', color: '#0f172a', textAlign: 'right' }}>
            {typeof v === 'object' ? JSON.stringify(v) : String(v)}
          </span>
        </div>
      ))}
    </div>
  );
}

function CampaignDetail({ companyId, campaignId, onClose }) {
  const [state, setState] = useState({ status: 'loading' });

  const load = () => {
    setState({ status: 'loading' });
    internalApi(`/campaigns/${companyId}/${campaignId}`)
      .then((data) => setState({ status: 'ready', data }))
      .catch((error) => setState({ status: 'error', error }));
  };

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [companyId, campaignId]);

  const camp = state.status === 'ready' ? state.data : null;

  return (
    <Dialog title={camp ? `Campaign · ${camp.name || campaignId}` : 'Campaign'} onClose={onClose}>
      {state.status === 'loading' ? <p className="muted">Loading…</p> : null}
      {state.status === 'error' ? (
        <div className="stack">
          <p className="note-line" role="alert">{state.error.message}</p>
          <div className="right"><Button className="btn btn--outline btn--small" onClick={load}>Retry</Button></div>
        </div>
      ) : null}
      {camp ? (
        <div className="stack">
          <FieldList obj={camp} skip={['id', 'company_id']} />
          <div className="right" style={{ borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
            <Button className="btn btn--outline btn--small" onClick={onClose}>Close</Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

export default function InternalCampaigns() {
  const canRead = canInternal('campaigns.read');
  const [companies, setCompanies] = useState([]);
  const [companyScope, setCompanyScope] = useState('all');
  const [list, setList] = useState({ status: 'loading' });
  const [selected, setSelected] = useState(null); // {companyId, campaignId}

  useEffect(() => {
    if (!canRead) return;
    internalApi('/companies', { params: { limit: 200 } }).then((data) => setCompanies(data.items || [])).catch(() => {});
  }, [canRead]);

  const load = () => {
    setList((s) => ({ ...s, status: 'loading' }));
    internalApi('/campaigns', { params: { company: companyScope === 'all' ? undefined : companyScope } })
      .then((data) => setList({ status: 'ready', data }))
      .catch((error) => setList({ status: 'error', error }));
  };

  useEffect(() => { if (canRead) load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canRead, companyScope]);

  if (!canRead) {
    return (
      <div className="admin-overview-container">
        <AdminTopBar crumb="Campaigns" />
        <div className="admin-card" style={{ marginTop: 20 }}>
          <p className="muted" style={{ padding: '24px 14px' }}>Your role cannot see this.</p>
        </div>
      </div>
    );
  }

  const items = list.status === 'ready' ? (list.data.items || []) : [];

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Campaigns" />

      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select className="admin-select" value={companyScope} onChange={(e) => setCompanyScope(e.target.value)}>
            <option value="all">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <button type="button" className="admin-reset-btn" onClick={() => setCompanyScope('all')}>Reset filters</button>
      </div>

      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Campaigns</h1>
        </div>
        <p className="admin-subtitle">Review outreach configuration and campaign ownership.</p>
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
                  <th className="admin-th" style={{ width: 260 }}>CAMPAIGN</th>
                  <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                  <th className="admin-th" style={{ width: 140 }}>STATUS</th>
                  <th className="admin-th" style={{ width: 90 }}></th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr><td colSpan={4} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>No campaigns found for the selected company scope.</td></tr>
                ) : (
                  items.map((camp) => (
                    <tr key={`${camp.company_id}:${camp.id}`}>
                      <td className="admin-td">
                        <a href="#inspect" style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }} onClick={(e) => { e.preventDefault(); setSelected({ companyId: camp.company_id, campaignId: camp.id }); }}>
                          {camp.name || camp.id}
                        </a>
                      </td>
                      <td className="admin-td">
                        {camp.company_name ? (
                          <a href="#company" className="admin-company-link" onClick={(e) => { e.preventDefault(); setSelected({ companyId: camp.company_id, campaignId: camp.id }); }}>
                            {camp.company_name}
                          </a>
                        ) : null}
                      </td>
                      <td className="admin-td">{camp.status ? <span className="admin-badge">{camp.status}</span> : null}</td>
                      <td className="admin-td" style={{ textAlign: 'right' }}>
                        <button type="button" className="admin-action-btn" onClick={() => setSelected({ companyId: camp.company_id, campaignId: camp.id })}>Inspect</button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {selected ? <CampaignDetail companyId={selected.companyId} campaignId={selected.campaignId} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
