// Super-admin (Internal Control) Internal access matching reference design exactly
// (media_1795005885257_bd6911a3.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_ROLES = [
  {
    id: 'role-1',
    role: 'Super admin',
    intendedAccess: 'Platform-wide oversight and access administration',
    restrictions: 'Sensitive actions require an audit reason',
    assignedStaff: '2 active staff members',
    scope: 'All companies, billing, system configuration, role assignments',
  },
  {
    id: 'role-2',
    role: 'Support admin',
    intendedAccess: 'Company diagnostics and operational exceptions',
    restrictions: 'No billing changes or internal role administration',
    assignedStaff: '4 active staff members',
    scope: 'Troubleshooting, carrier logs, exception investigation',
  },
  {
    id: 'role-3',
    role: 'Finance viewer',
    intendedAccess: 'Subscriptions, invoices, and usage',
    restrictions: 'No customer conversations or job details',
    assignedStaff: '1 active staff member',
    scope: 'Invoices, payment statuses, plan subscriptions',
  },
  {
    id: 'role-4',
    role: 'Operations viewer',
    intendedAccess: 'Agent, dispatch, and system health',
    restrictions: 'Read-only operational views',
    assignedStaff: '3 active staff members',
    scope: 'Health monitors, dispatch statuses, call volumes',
  },
];

export default function InternalAccess() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [selectedRole, setSelectedRole] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Internal access" />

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
          <h1 className="admin-title">Internal access</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Separate platform administration from customer workspace roles.
        </p>
      </div>

      {/* Internal team roles card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 14 }}>
          <h2 className="admin-card-title">Internal team roles</h2>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 220 }}>ROLE</th>
                <th className="admin-th" style={{ width: 380 }}>INTENDED ACCESS</th>
                <th className="admin-th">RESTRICTIONS</th>
              </tr>
            </thead>
            <tbody>
              {REFERENCE_ROLES.map((r) => (
                <tr key={r.id}>
                  <td className="admin-td">
                    <a
                      href="#inspect"
                      style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }}
                      onClick={(e) => {
                        e.preventDefault();
                        setSelectedRole(r);
                      }}
                    >
                      {r.role}
                    </a>
                  </td>
                  <td className="admin-td" style={{ color: '#334155' }}>
                    {r.intendedAccess}
                  </td>
                  <td className="admin-td" style={{ color: '#334155' }}>
                    {r.restrictions}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Gray requirement box inside card */}
        <div
          style={{
            marginTop: 18,
            padding: '12px 16px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 6,
          }}
        >
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b', lineHeight: 1.45 }}>
            Production requirements: authenticated internal staff, server-enforced permissions, tenant isolation, and audited support access. This UI is not an authentication boundary.
          </p>
        </div>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Role Details Modal */}
      {selectedRole && (
        <Dialog
          title={`Role Definition · ${selectedRole.role}`}
          onClose={() => setSelectedRole(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Role Level</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedRole.role}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Assigned Staff</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 500, color: '#0f172a' }}>
                  {selectedRole.assignedStaff}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Intended Access</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                {selectedRole.intendedAccess}
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Permitted Resource Scope</span>
              <div style={{ fontSize: '0.85rem', color: '#334155', marginTop: 2 }}>
                {selectedRole.scope}
              </div>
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
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Security Guardrails & Restrictions</strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b', lineHeight: 1.4 }}>
                {selectedRole.restrictions}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--primary btn--small" onClick={() => setSelectedRole(null)}>
                Done
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

