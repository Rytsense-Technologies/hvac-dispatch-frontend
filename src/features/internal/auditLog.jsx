// Super-admin (Internal Control) Audit log matching reference design exactly
// (media_1795005500158_f34239df.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_AUDIT_LOGS = [
  {
    id: 'log-1',
    time: 'Today · 9:42 AM',
    actor: 'Support admin',
    actorEmail: 'support-admin@rytsense.internal',
    action: 'Reviewed integration exception',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    reason: 'Authorization expired',
    ipAddress: '192.168.1.104',
    sessionDuration: '6m 20s',
    details: 'Viewed Jobber OAuth token expiration exception and verified failure logs before generating re-authorization reminder.',
  },
  {
    id: 'log-2',
    time: 'Today · 8:30 AM',
    actor: 'Platform admin',
    actorEmail: 'platform-admin@rytsense.internal',
    action: 'Reviewed trial configuration',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    reason: 'Onboarding support',
    ipAddress: '192.168.1.58',
    sessionDuration: '14m 10s',
    details: 'Inspected customer workspace onboarding checklist and verified initial voice assistant routing setup.',
  },
];

export default function InternalAuditLog() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLog, setSelectedLog] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    setSearchQuery('');
    toast('Filters reset.');
  };

  const filteredLogs = useMemo(() => {
    return REFERENCE_AUDIT_LOGS.filter((item) => {
      if (companyScope !== 'all' && item.companyScopeKey !== companyScope) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesAction = item.action.toLowerCase().includes(q);
        const matchesReason = item.reason.toLowerCase().includes(q);
        const matchesActor = item.actor.toLowerCase().includes(q);
        const matchesCompany = item.company.toLowerCase().includes(q);
        if (!matchesAction && !matchesReason && !matchesActor && !matchesCompany) {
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
      <AdminTopBar crumb="Audit log" />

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
          <h1 className="admin-title">Audit log</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Review internal access and the reasons for sample support actions.
        </p>
      </div>

      {/* Activity history card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Activity history</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Action, reason, or actor"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 180 }}>TIME</th>
                <th className="admin-th" style={{ width: 180 }}>ACTOR</th>
                <th className="admin-th" style={{ width: 280 }}>ACTION</th>
                <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                <th className="admin-th">REASON</th>
              </tr>
            </thead>
            <tbody>
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No audit records match your filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((item) => (
                  <tr key={item.id}>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.time}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.actor}
                    </td>
                    <td className="admin-td">
                      <a
                        href="#inspect"
                        style={{ color: '#0f172a', fontWeight: 500, textDecoration: 'none' }}
                        onClick={(e) => {
                          e.preventDefault();
                          setSelectedLog(item);
                        }}
                      >
                        {item.action}
                      </a>
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setSelectedLog(item);
                        }}
                      >
                        {item.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.reason}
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

      {/* Inspect Audit Record Modal */}
      {selectedLog && (
        <Dialog
          title={`Audit Record · ${selectedLog.action}`}
          onClose={() => setSelectedLog(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Timestamp</span>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedLog.time}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Operator Role</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedLog.actor}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Workspace</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {selectedLog.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Action Justification</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedLog.reason}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Client IP</span>
                <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                  {selectedLog.ipAddress}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Audit Log Detail</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {selectedLog.details}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--primary btn--small" onClick={() => setSelectedLog(null)}>
                Close
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

