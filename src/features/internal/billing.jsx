// Super-admin (Internal Control) Billing matching reference design exactly
// (media_1795004311192_ea4c8830.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_ACCOUNTS = [
  {
    id: 'bil-1',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    plan: 'Professional',
    renewal: 'In 12 days',
    invoice: 'INV-2101',
    amount: '$299',
    status: 'Paid',
    statusCode: 'paid',
    seats: '8 of 12 seats used',
    paymentMethod: 'Visa ending in 4242',
    lastPaymentDate: 'Nov 6, 2026',
  },
  {
    id: 'bil-2',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    plan: 'Starter',
    renewal: 'Trial ends in 5 days',
    invoice: 'INV-2102',
    amount: '$0',
    status: 'Trial',
    statusCode: 'trial',
    seats: '4 of 5 seats used',
    paymentMethod: 'No payment method',
    lastPaymentDate: 'None (Free Trial)',
  },
  {
    id: 'bil-3',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    plan: 'Enterprise',
    renewal: 'In 20 days',
    invoice: 'INV-2103',
    amount: '$149',
    status: 'Past due',
    statusCode: 'past_due',
    seats: '18 of 30 seats used',
    paymentMethod: 'Mastercard ending in 8812 (Card expired)',
    lastPaymentDate: 'Oct 15, 2026',
  },
];

export default function InternalBilling() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [selectedAccount, setSelectedAccount] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredAccounts = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_ACCOUNTS;
    return REFERENCE_ACCOUNTS.filter((a) => a.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Billing" />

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
          <h1 className="admin-title">Billing</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Monitor subscriptions, usage snapshots, and invoice exceptions.
        </p>
      </div>

      {/* 4 KPI Metric Cards */}
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Paid invoices</div>
          <div className="admin-kpi-val">1</div>
          <div className="admin-kpi-sub">Current sample invoice snapshot</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Outstanding</div>
          <div className="admin-kpi-val">$149</div>
          <div className="admin-kpi-sub">Sample balance due</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Trial accounts</div>
          <div className="admin-kpi-val">1</div>
          <div className="admin-kpi-sub">Current account snapshot</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Call minutes</div>
          <div className="admin-kpi-val">14.2</div>
          <div className="admin-kpi-sub">Selected activity period</div>
        </div>
      </div>

      {/* Subscription accounts card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Subscription accounts</h2>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 160 }}>PLAN</th>
                <th className="admin-th" style={{ width: 200 }}>RENEWAL</th>
                <th className="admin-th" style={{ width: 140 }}>INVOICE</th>
                <th className="admin-th" style={{ width: 140 }}>AMOUNT</th>
                <th className="admin-th" style={{ width: 120 }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No subscription accounts found for the selected company scope.
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((item) => (
                  <tr key={item.id}>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setSelectedAccount(item);
                        }}
                      >
                        {item.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.plan}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.renewal}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.invoice}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.amount}
                    </td>
                    <td className="admin-td">
                      <span
                        className={`admin-badge admin-badge--${
                          item.statusCode === 'paid'
                            ? 'active'
                            : item.statusCode === 'trial'
                            ? 'trial'
                            : 'failed'
                        }`}
                      >
                        {item.status}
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
          Amounts are fictional. No payment processor, charges, refunds, or revenue reporting are connected.
        </p>
      </div>

      {/* Footnote matching screenshot exactly */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Account Details Modal */}
      {selectedAccount && (
        <Dialog
          title={`Subscription Details · ${selectedAccount.company}`}
          onClose={() => setSelectedAccount(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Current Plan</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedAccount.plan}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Status</span>
                <div>
                  <span
                    className={`admin-badge admin-badge--${
                      selectedAccount.statusCode === 'paid'
                        ? 'active'
                        : selectedAccount.statusCode === 'trial'
                        ? 'trial'
                        : 'failed'
                    }`}
                    style={{ marginTop: 2 }}
                  >
                    {selectedAccount.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Latest Invoice</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedAccount.invoice} ({selectedAccount.amount})
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Renewal Timing</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedAccount.renewal}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Seat Utilization</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {selectedAccount.seats}
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Payment Method on File</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {selectedAccount.paymentMethod}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setSelectedAccount(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Retried invoice for ${selectedAccount.company}`);
                  setSelectedAccount(null);
                }}
              >
                Retry charge
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

