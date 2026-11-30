// Super-admin (Internal Control) Companies matching reference design exactly
// (media_1795001877334_58fd9b75.png & media_1795001892947_eef2cd19.png).
// The company list/inspect view below is still reference data; "Create company" is real - it is now
// the only way a company gets created (sign-up and the Jobber marketplace no longer create one).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';
import { internalApi } from '../../lib/internalApi.js';
import { canInternal } from '../../app/internalSession.js';

function CreateCompanyDialog({ onClose }) {
  const [companyName, setCompanyName] = useState('');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const body = { company_name: companyName.trim(), admin_name: adminName.trim(), admin_email: adminEmail.trim(), reason: reason.trim() };
      if (password.trim()) body.password = password;
      const out = await internalApi('/companies', { method: 'POST', body });
      setResult(out);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  if (result) {
    return (
      <Dialog title="Company created" onClose={onClose}>
        <div className="stack">
          <p>
            {result.active
              ? `Created. ${result.admin?.name || adminName} can sign in now with the password you set.`
              : (result.email_sent ? `Created. An invitation was emailed to ${result.admin?.email || adminEmail}.` : 'Created. No email server is set up. Send this one-time link to the admin yourself.')}
          </p>
          {!result.active && !result.email_sent && result.link ? (
            <div className="row" style={{ gap: 8 }}>
              <input type="text" readOnly value={result.link} onFocus={(ev) => ev.target.select()} style={{ flex: 1 }} />
              <Button className="btn btn--outline btn--small" onClick={() => navigator.clipboard?.writeText(result.link)}>Copy</Button>
            </div>
          ) : null}
          <div className="right"><Button className="btn btn--primary btn--small" onClick={onClose}>Done</Button></div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Create company" onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field"><label htmlFor="ccName">Company name</label><input id="ccName" type="text" required minLength={2} maxLength={120} value={companyName} onChange={(e) => setCompanyName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ccAdminName">Your name (the main admin)</label><input id="ccAdminName" type="text" required minLength={2} value={adminName} onChange={(e) => setAdminName(e.target.value)} /></div>
        <div className="field"><label htmlFor="ccEmail">Email</label><input id="ccEmail" type="email" required value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} /></div>
        <div className="field">
          <label htmlFor="ccPassword">Password (optional)</label>
          <input id="ccPassword" type="password" autoComplete="new-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
          <small className="muted">With a password, the admin can sign in at once. Without one, they get a one-time link instead.</small>
        </div>
        <div className="field">
          <label htmlFor="ccReason">Reason (kept in the audit trail)</label>
          <textarea id="ccReason" rows={2} required minLength={3} maxLength={600} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error ? <p className="note-line" role="alert">{error}</p> : null}
        <div className="right"><Button className="btn btn--primary btn--small" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create company'}</Button></div>
      </form>
    </Dialog>
  );
}

const REFERENCE_COMPANIES = [
  {
    id: 'co-1001',
    name: 'Comfort Home Services',
    code: 'co-1001',
    city: 'Austin, TX',
    plan: 'Professional',
    members: '8 / 12',
    status: 'Active',
    statusCode: 'active',
    contact: 'James Miller',
    email: 'james.miller@comforthome.com',
    phone: '(512) 555-0142',
    integration: 'ServiceTitan (Connected)',
    billingStatus: 'Current · Paid monthly',
  },
  {
    id: 'co-1002',
    name: 'Summit Heating & Air',
    code: 'co-1002',
    city: 'Denver, CO',
    plan: 'Starter',
    members: '4 / 5',
    status: 'Trial',
    statusCode: 'trial',
    contact: 'Olivia Reed',
    email: 'olivia.reed@summitheat.com',
    phone: '(303) 555-0182',
    integration: 'ServiceTitan (Setup incomplete)',
    billingStatus: 'Trial period · 12 days left',
  },
  {
    id: 'co-1003',
    name: 'Brightline Home Services',
    code: 'co-1003',
    city: 'Phoenix, AZ',
    plan: 'Enterprise',
    members: '18 / 30',
    status: 'Active',
    statusCode: 'active',
    contact: 'Daniel Brooks',
    email: 'daniel.brooks@brightlinehome.com',
    phone: '(602) 555-0199',
    integration: 'Jobber (Needs authorization)',
    billingStatus: 'Past due · $149 outstanding',
  },
];

export default function Companies() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectCompany, setInspectCompany] = useState(null);
  const [creating, setCreating] = useState(false);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    setSearchQuery('');
    toast('Filters reset.');
  };

  const filteredCompanies = useMemo(() => {
    return REFERENCE_COMPANIES.filter((item) => {
      // Company scope filter
      if (companyScope === 'comfort' && !item.name.includes('Comfort')) return false;
      if (companyScope === 'summit' && !item.name.includes('Summit')) return false;
      if (companyScope === 'brightline' && !item.name.includes('Brightline')) return false;

      // Text search filter (company, city, or plan)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesName = item.name.toLowerCase().includes(q);
        const matchesCode = item.code.toLowerCase().includes(q);
        const matchesCity = item.city.toLowerCase().includes(q);
        const matchesPlan = item.plan.toLowerCase().includes(q);
        const matchesContact = item.contact.toLowerCase().includes(q);
        if (!matchesName && !matchesCode && !matchesCity && !matchesPlan && !matchesContact) {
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
      <AdminTopBar crumb="Companies" />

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
          <h1 className="admin-title">Companies</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Inspect account health, product usage, and customer configuration.
        </p>
        {canInternal('companies.manage') ? (
          <button type="button" className="admin-reset-btn" style={{ marginTop: 10 }} onClick={() => setCreating(true)}>
            + Create company
          </button>
        ) : null}
      </div>

      {creating ? <CreateCompanyDialog onClose={() => setCreating(false)} /> : null}

      {/* Customer workspaces card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Customer workspaces</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Company, city, or plan"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 280 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 140 }}>PLAN</th>
                <th className="admin-th" style={{ width: 130 }}>MEMBERS</th>
                <th className="admin-th" style={{ width: 120 }}>STATUS</th>
                <th className="admin-th" style={{ width: 180 }}>ACCOUNT CONTACT</th>
                <th className="admin-th" style={{ width: 90 }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredCompanies.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No companies match your filters.
                  </td>
                </tr>
              ) : (
                filteredCompanies.map((c) => (
                  <tr key={c.id}>
                    <td className="admin-td">
                      <a
                        href="#inspect"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setInspectCompany(c);
                        }}
                      >
                        {c.name}
                      </a>
                      <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                        {c.code} · {c.city}
                      </div>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {c.plan}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {c.members}
                    </td>
                    <td className="admin-td">
                      <span
                        className={`admin-badge admin-badge--${
                          c.statusCode === 'active' ? 'active' : 'trial'
                        }`}
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {c.contact}
                    </td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => setInspectCompany(c)}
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
      </div>

      <p className="admin-page-footnote">
        Internal UI prototype · the list and workspace details below are fictional and not yet wired to the real companies API. "Create company" above is real.
      </p>

      {/* Inspect Company Modal */}
      {inspectCompany && (
        <Dialog
          title={`Inspect Workspace · ${inspectCompany.name}`}
          onClose={() => setInspectCompany(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Workspace ID</span>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a' }}>
                  {inspectCompany.code}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Region / Location</span>
                <div style={{ fontSize: '0.92rem', color: '#0f172a' }}>{inspectCompany.city}</div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Plan Tier</span>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectCompany.plan}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Members & Seats</span>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {inspectCompany.members} active
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Primary Contact</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', fontWeight: 500, marginTop: 2 }}>
                {inspectCompany.contact} · {inspectCompany.email}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{inspectCompany.phone}</div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Field Service Integration</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                {inspectCompany.integration}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Billing & Subscription</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                {inspectCompany.billingStatus}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectCompany(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Switched context to ${inspectCompany.name}`);
                  setInspectCompany(null);
                }}
              >
                Open workspace
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

