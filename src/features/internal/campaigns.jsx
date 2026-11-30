// Super-admin (Internal Control) Campaigns matching reference design exactly
// (media_1795004129076_68c6851a.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_CAMPAIGNS = [
  {
    id: 'camp-1',
    name: 'Old AC inquiries',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    audience: '120 sample leads',
    status: 'Active',
    statusCode: 'active',
    agent: 'Lead reactivation',
    dailyCap: '25 calls / day',
    channels: 'Phone call, SMS follow-up',
    objective: 'Re-engage customers who requested AC service quotes in the last 90 days.',
  },
  {
    id: 'camp-2',
    name: 'Seasonal maintenance',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    audience: '80 sample customers',
    status: 'Needs review',
    statusCode: 'review',
    agent: 'Outbound scheduler',
    dailyCap: '15 calls / day',
    channels: 'Automated SMS, Voice fallback',
    objective: 'Spring tune-up outreach for existing HVAC maintenance agreement holders.',
  },
];

export default function InternalCampaigns() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [inspectCampaign, setInspectCampaign] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredCampaigns = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_CAMPAIGNS;
    return REFERENCE_CAMPAIGNS.filter((c) => c.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Campaigns" />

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
          <h1 className="admin-title">Campaigns</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Review outreach configuration and campaign ownership.
        </p>
      </div>

      {/* Campaigns card */}
      <div className="admin-card">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 260 }}>CAMPAIGN</th>
                <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 200 }}>AUDIENCE</th>
                <th className="admin-th" style={{ width: 140 }}>STATUS</th>
                <th className="admin-th" style={{ width: 90 }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No campaigns found for the selected company scope.
                  </td>
                </tr>
              ) : (
                filteredCampaigns.map((camp) => (
                  <tr key={camp.id}>
                    <td className="admin-td">
                      <a
                        href="#inspect"
                        style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }}
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectCampaign(camp);
                        }}
                      >
                        {camp.name}
                      </a>
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectCampaign(camp);
                        }}
                      >
                        {camp.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {camp.audience}
                    </td>
                    <td className="admin-td">
                      <span
                        className={`admin-badge admin-badge--${
                          camp.statusCode === 'active' ? 'active' : 'review'
                        }`}
                      >
                        {camp.status}
                      </span>
                    </td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => setInspectCampaign(camp)}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Note inside card matching screenshot exactly */}
        <p style={{ margin: '18px 0 4px 0', fontSize: '0.78rem', color: '#64748b' }}>
          Internal monitoring does not authorize contacting customer audiences.
        </p>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Inspect Campaign Modal */}
      {inspectCampaign && (
        <Dialog
          title={`Campaign Details · ${inspectCampaign.name}`}
          onClose={() => setInspectCampaign(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Campaign</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {inspectCampaign.name}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
                <div>
                  <span
                    className={`admin-badge admin-badge--${
                      inspectCampaign.statusCode === 'active' ? 'active' : 'review'
                    }`}
                    style={{ marginTop: 2 }}
                  >
                    {inspectCampaign.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Owning Workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {inspectCampaign.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Target Audience</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectCampaign.audience}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Assigned AI Agent</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectCampaign.agent}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Dispatch Channels & Pacing</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {inspectCampaign.channels} · Limit: {inspectCampaign.dailyCap}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Campaign Objective</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {inspectCampaign.objective}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectCampaign(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Reviewed campaign: ${inspectCampaign.name}`);
                  setInspectCampaign(null);
                }}
              >
                Inspect configuration
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

