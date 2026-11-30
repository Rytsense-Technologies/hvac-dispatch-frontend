// Super-admin (Internal Control) Integrations matching reference design exactly
// (media_1795004486439_54f0b415.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_INTEGRATIONS = [
  {
    id: 'int-1',
    provider: 'Jobber',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    status: 'Healthy',
    statusCode: 'healthy',
    lastSync: '14 minutes ago',
    recordsInLastSync: 32,
    syncFrequency: 'Every 15 minutes',
    authType: 'OAuth 2.0 (Active token)',
    syncScope: 'Customers, Appointments, Dispatched Jobs',
    diagnosticDetails: 'API response code 200 OK. Webhook listeners receiving appointment and client updates without error.',
  },
  {
    id: 'int-2',
    provider: 'ServiceTitan',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    status: 'Setup incomplete',
    statusCode: 'incomplete',
    lastSync: 'Not started',
    recordsInLastSync: 0,
    syncFrequency: 'Manual / On-demand',
    authType: 'OAuth credentials verified',
    syncScope: 'Tenants & Jobs',
    diagnosticDetails: 'Tenant permissions verified, but webhook callback endpoint registration is pending customer IT approval.',
  },
  {
    id: 'int-3',
    provider: 'Jobber',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    status: 'Needs authorization',
    statusCode: 'needs_auth',
    lastSync: '2 days ago',
    recordsInLastSync: 0,
    syncFrequency: 'Every 15 minutes',
    authType: 'Token expired',
    syncScope: 'Customers & Jobs',
    diagnosticDetails: 'OAuth refresh token expired or was revoked by the workspace administrator. Synchronization paused.',
  },
];

export default function InternalIntegrations() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [inspectIntegration, setInspectIntegration] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredIntegrations = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_INTEGRATIONS;
    return REFERENCE_INTEGRATIONS.filter((item) => item.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Integrations" />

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
          <h1 className="admin-title">Integrations</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          See connection status and the latest synchronization outcome.
        </p>
      </div>

      {/* Integrations table card */}
      <div className="admin-card">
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
              {filteredIntegrations.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No integrations match your selected company scope.
                  </td>
                </tr>
              ) : (
                filteredIntegrations.map((item) => (
                  <tr key={item.id}>
                    <td className="admin-td" style={{ color: '#0f172a', fontWeight: 500 }}>
                      {item.provider}
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectIntegration(item);
                        }}
                      >
                        {item.company}
                      </a>
                    </td>
                    <td className="admin-td">
                      <span
                        className={`admin-badge admin-badge--${
                          item.statusCode === 'healthy' ? 'active' : 'unassigned'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.lastSync}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.recordsInLastSync}
                    </td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => setInspectIntegration(item)}
                      >
                        Inspect connection
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Inspect Connection Modal */}
      {inspectIntegration && (
        <Dialog
          title={`Integration Diagnostic · ${inspectIntegration.provider}`}
          onClose={() => setInspectIntegration(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Connected Provider</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {inspectIntegration.provider}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
                <div>
                  <span
                    className={`admin-badge admin-badge--${
                      inspectIntegration.statusCode === 'healthy' ? 'active' : 'unassigned'
                    }`}
                    style={{ marginTop: 2 }}
                  >
                    {inspectIntegration.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {inspectIntegration.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Last Sync Timestamp</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectIntegration.lastSync}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Records Processed</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectIntegration.recordsInLastSync} records
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Authentication & Frequency</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {inspectIntegration.authType} · {inspectIntegration.syncFrequency}
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Synchronized Data Objects</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {inspectIntegration.syncScope}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Diagnostic Finding</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {inspectIntegration.diagnosticDetails}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectIntegration(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Sync initiated for ${inspectIntegration.provider} (${inspectIntegration.company})`);
                  setInspectIntegration(null);
                }}
              >
                Trigger manual sync
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

