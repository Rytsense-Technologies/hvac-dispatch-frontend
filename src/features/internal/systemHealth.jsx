// Super-admin (Internal Control) System health matching reference design exactly
// (media_1795004890397_13c1fb7b.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_SERVICES = [
  {
    id: 'srv-1',
    service: 'Call orchestration',
    state: 'Needs review',
    stateCode: 'review',
    observation: 'One sample provider timeout in the 7-day call log',
  },
  {
    id: 'srv-2',
    service: 'Scheduling API',
    state: 'Healthy',
    stateCode: 'healthy',
    observation: 'Illustrative status; no monitoring feed connected',
  },
  {
    id: 'srv-3',
    service: 'Import processing',
    state: 'Healthy',
    stateCode: 'healthy',
    observation: 'Illustrative status; no queue connected',
  },
  {
    id: 'srv-4',
    service: 'Provider synchronization',
    state: 'Needs review',
    stateCode: 'review',
    observation: 'Review company authorization exceptions',
  },
];

const REFERENCE_EXCEPTIONS = [
  {
    id: 'exc-1',
    title: 'ServiceTitan · Setup incomplete',
    subtitle: 'Summit Heating & Air · No automatic retry scheduled',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    provider: 'ServiceTitan',
    severity: 'Medium',
    detail: 'Tenant credentials verified, but webhook callback endpoints have not been registered on ServiceTitan dashboard. Integration sync cannot trigger automatically until callback URL is confirmed.',
    resolution: 'Contact Summit Heating & Air workspace admin to complete webhook setup or grant developer role.',
  },
  {
    id: 'exc-2',
    title: 'Jobber · Needs authorization',
    subtitle: 'Brightline Home Services · No automatic retry scheduled',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    provider: 'Jobber',
    severity: 'High',
    detail: 'OAuth refresh token expired or was revoked. Automated polling received 401 Unauthorized response from Jobber API endpoint.',
    resolution: 'Workspace administrator must re-authenticate OAuth authorization in Settings > Integrations.',
  },
];

export default function InternalSystemHealth() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [investigatingItem, setInvestigatingItem] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredExceptions = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_EXCEPTIONS;
    return REFERENCE_EXCEPTIONS.filter((item) => item.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="System health" />

      {/* Filter controls row */}
      <div className="admin-filters-bar">
        <div className="admin-filter-group">
          <label className="admin-filter-label">Company scope</label>
          <select
            className="admin-select"
            value={companyScope}
            onChange={(e) => setCompanyScope(e.target.value)}
          >
            <option value="all">All companies</option>
            <option value="comfort">Comfort Home Services</option>
            <option value="summit">Summit Heating & Air</option>
            <option value="brightline">Brightline Home Services</option>
          </select>
        </div>

        <div className="admin-filter-group">
          <label className="admin-filter-label">Activity period</label>
          <select
            className="admin-select"
            value={activityPeriod}
            onChange={(e) => setActivityPeriod(e.target.value)}
          >
            <option value="7d">Last 7 days</option>
            <option value="today">Today</option>
            <option value="30d">Last 30 days</option>
            <option value="month">This month</option>
          </select>
        </div>

        <button type="button" className="admin-reset-btn" onClick={resetFilters}>
          Reset filters
        </button>
      </div>

      {/* Header section matching screenshot */}
      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">System health</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Triage sample platform exceptions and provider dependencies.
        </p>
      </div>

      {/* Service status card */}
      <div className="admin-card" style={{ marginBottom: 24 }}>
        <div className="admin-card-head" style={{ marginBottom: 14 }}>
          <h2 className="admin-card-title">Service status</h2>
        </div>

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
              {REFERENCE_SERVICES.map((s) => (
                <tr key={s.id}>
                  <td className="admin-td" style={{ color: '#334155' }}>
                    {s.service}
                  </td>
                  <td className="admin-td">
                    <span
                      className={`admin-badge admin-badge--${
                        s.stateCode === 'healthy' ? 'active' : 'review'
                      }`}
                    >
                      {s.state}
                    </span>
                  </td>
                  <td className="admin-td" style={{ color: '#334155' }}>
                    {s.observation}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent exceptions in scope card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 16 }}>
          <h2 className="admin-card-title">Recent exceptions in scope</h2>
        </div>

        <div>
          {filteredExceptions.length === 0 ? (
            <p style={{ margin: '14px 0', fontSize: '0.85rem', color: '#64748b' }}>
              No open exceptions for the selected company scope.
            </p>
          ) : (
            filteredExceptions.map((item) => (
              <div key={item.id} className="admin-attention-item">
                <div>
                  <div className="admin-attention-title">{item.title}</div>
                  <div className="admin-attention-sub">{item.subtitle}</div>
                </div>
                <button
                  type="button"
                  className="admin-action-btn"
                  onClick={() => setInvestigatingItem(item)}
                >
                  Investigate
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Investigate Exception Modal */}
      {investigatingItem && (
        <Dialog
          title={`Investigate Exception · ${investigatingItem.provider}`}
          onClose={() => setInvestigatingItem(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Exception</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {investigatingItem.title}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Severity</span>
                <div>
                  <span className="admin-badge admin-badge--failed" style={{ marginTop: 2 }}>
                    {investigatingItem.severity}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Company</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {investigatingItem.company}
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Technical Diagnostic</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {investigatingItem.detail}
              </p>
            </div>

            <div
              style={{
                padding: '12px 14px',
                background: '#f8fafc',
                borderRadius: 6,
                border: '1px solid #e2e8f0',
                marginBottom: 16,
              }}
            >
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Recommended Resolution</strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>
                {investigatingItem.resolution}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInvestigatingItem(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Resolution workflow initiated for ${investigatingItem.company}`);
                  setInvestigatingItem(null);
                }}
              >
                Mark resolved
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

