// Super-admin (Internal Control) Users & access matching reference design exactly
// (media_1795002534854_9959b2a6.png & media_1795002539016_93c2f11a.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_USERS = [
  {
    id: 'usr-1',
    name: 'James Miller',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    role: 'Company admin',
    scope: 'Own company',
    status: 'Active',
    statusCode: 'active',
    email: 'james.miller@comforthome.com',
    phone: '(512) 555-0142',
    mfa: 'Enabled',
    lastActive: '12 minutes ago',
  },
  {
    id: 'usr-2',
    name: 'Mike Rodriguez',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    role: 'Technician',
    scope: 'Assigned jobs',
    status: 'Active',
    statusCode: 'active',
    email: 'mike.rodriguez@comforthome.com',
    phone: '(512) 555-0188',
    mfa: 'Enabled',
    lastActive: '1 hour ago',
  },
  {
    id: 'usr-3',
    name: 'Olivia Reed',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    role: 'Owner',
    scope: 'Own company',
    status: 'Active',
    statusCode: 'active',
    email: 'olivia.reed@summitheat.com',
    phone: '(303) 555-0182',
    mfa: 'Disabled',
    lastActive: '3 hours ago',
  },
  {
    id: 'usr-4',
    name: 'Daniel Brooks',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    role: 'Owner',
    scope: 'Own company',
    status: 'Active',
    statusCode: 'active',
    email: 'daniel.brooks@brightlinehome.com',
    phone: '(602) 555-0199',
    mfa: 'Enabled',
    lastActive: 'Yesterday',
  },
];

export default function UsersAccess() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectUser, setInspectUser] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    setSearchQuery('');
    toast('Filters reset.');
  };

  const filteredUsers = useMemo(() => {
    return REFERENCE_USERS.filter((u) => {
      // Company scope filter
      if (companyScope !== 'all' && u.companyScopeKey !== companyScope) {
        return false;
      }

      // Text search filter (Name or company)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = u.name.toLowerCase().includes(q);
        const matchesCompany = u.company.toLowerCase().includes(q);
        const matchesRole = u.role.toLowerCase().includes(q);
        const matchesScope = u.scope.toLowerCase().includes(q);
        if (!matchesName && !matchesCompany && !matchesRole && !matchesScope) {
          return false;
        }
      }

      return true;
    });
  }, [companyScope, searchQuery]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Users & access" />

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
          <h1 className="admin-title">Users & access</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Understand company membership and role boundaries.
        </p>
      </div>

      {/* Sample users card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Sample users</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Name or company"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 240 }}>USER</th>
                <th className="admin-th" style={{ width: 280 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 180 }}>ROLE</th>
                <th className="admin-th" style={{ width: 180 }}>SCOPE</th>
                <th className="admin-th" style={{ width: 120 }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="admin-td">
                      <a
                        href="#inspect"
                        style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }}
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectUser(u);
                        }}
                      >
                        {u.name}
                      </a>
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectUser(u);
                        }}
                      >
                        {u.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {u.role}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {u.scope}
                    </td>
                    <td className="admin-td">
                      <span className="admin-badge admin-badge--active">
                        {u.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Note inside card matching screenshot exactly */}
        <p style={{ margin: '18px 0 4px 0', fontSize: '0.78rem', color: '#64748b' }}>
          Internal staff permissions are managed separately under Internal access.
        </p>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Inspect User Modal */}
      {inspectUser && (
        <Dialog
          title={`User Access Profile · ${inspectUser.name}`}
          onClose={() => setInspectUser(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Full Name</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {inspectUser.name}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Account Status</span>
                <div>
                  <span className="admin-badge admin-badge--active" style={{ marginTop: 2 }}>
                    {inspectUser.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Company Workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {inspectUser.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Assigned Role</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectUser.role}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Access Scope</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectUser.scope}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Contact & Credentials</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {inspectUser.email} · {inspectUser.phone}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>MFA Security</span>
                <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                  {inspectUser.mfa}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Last Activity</span>
                <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                  {inspectUser.lastActive}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectUser(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Sent password reset link to ${inspectUser.email}`);
                  setInspectUser(null);
                }}
              >
                Reset password
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

