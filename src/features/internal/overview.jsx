// Super-admin (Internal Control) Platform Overview matching reference design exactly
// (media_1794999157357_42a8f240.png & media_1794999161685_0e220a67.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_METRICS = {
  companies: 3,
  conversations: 6,
  booked: 2,
  failures: 1,
};

const REFERENCE_ATTENTION = [
  {
    id: 'att-1',
    title: 'ServiceTitan - Setup incomplete',
    subtitle: 'Summit Heating & Air · Last sync: Not started',
    actionLabel: 'Inspect',
    system: 'ServiceTitan',
    company: 'Summit Heating & Air',
    issue: 'OAuth credentials verified, but webhook endpoints are not configured on ServiceTitan side.',
    actionRequired: 'Verify tenant permissions and complete webhook registration.',
  },
  {
    id: 'att-2',
    title: 'Jobber - Needs authorization',
    subtitle: 'Brightline Home Services · Last sync: 2 days ago',
    actionLabel: 'Inspect',
    system: 'Jobber',
    company: 'Brightline Home Services',
    issue: 'OAuth refresh token expired or was revoked by the workspace administrator.',
    actionRequired: 'Re-authenticate with Jobber admin account.',
  },
  {
    id: 'att-3',
    title: 'Billing needs attention',
    subtitle: 'Brightline Home Services · $149 outstanding',
    actionLabel: 'Review',
    system: 'Stripe Billing',
    company: 'Brightline Home Services',
    issue: 'Invoice #INV-2026-088 for $149.00 failed credit card charge (card expired).',
    actionRequired: 'Send payment update link or retry payment method on file.',
  },
];

const REFERENCE_DISTRIBUTION = [
  { label: 'Active', count: 2 },
  { label: 'Trial', count: 1 },
  { label: 'Suspended', count: 0 },
];

const REFERENCE_CONVERSATIONS = [
  {
    id: 'call-9041',
    code: 'CALL-9041',
    company: 'Comfort Home Services',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '4.7 min',
    outcome: 'Booked',
    outcomeCode: 'booked',
    caller: 'Sarah Mitchell',
    phone: '(512) 555-0142',
    transcript: 'Customer called regarding no cooling on the upper level. AI receptionist booked an AC repair for today at 3:30 PM.',
  },
  {
    id: 'call-9047',
    code: 'CALL-9047',
    company: 'Comfort Home Services',
    type: 'Outbound',
    agent: 'Lead reactivation',
    duration: '2.8 min',
    outcome: 'Callback requested',
    outcomeCode: 'callback',
    caller: 'David Rodriguez',
    phone: '(512) 555-0188',
    transcript: 'Followed up on seasonal tune-up estimate. Homeowner requested a callback between 5 PM and 6 PM.',
  },
  {
    id: 'call-9043',
    code: 'CALL-9043',
    company: 'Summit Heating & Air',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '1.6 min',
    outcome: 'Needs review',
    outcomeCode: 'review',
    caller: 'Robert Wilson',
    phone: '(512) 555-0131',
    transcript: 'Commercial inquiry regarding rooftop package unit. Flagged for manager review.',
  },
  {
    id: 'call-9039',
    code: 'CALL-9039',
    company: 'Brightline Home Services',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '0.7 min',
    outcome: 'Failed',
    outcomeCode: 'failed',
    caller: 'Unknown Caller',
    phone: '+1 512-555-0199',
    transcript: 'Call dropped due to high SIP latency on customer carrier route. No audio received.',
  },
];

export default function PlatformOverview() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');

  // Modals
  const [inspectItem, setInspectItem] = useState(null);
  const [inspectCall, setInspectCall] = useState(null);
  const [showSystemsModal, setShowSystemsModal] = useState(false);

  // Live state (reference data for now - see the note above the footnote)
  const [metrics] = useState(REFERENCE_METRICS);
  const [attentionList] = useState(REFERENCE_ATTENTION);
  const [conversations] = useState(REFERENCE_CONVERSATIONS);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredConversations = useMemo(() => {
    if (companyScope === 'all') return conversations;
    const nameMap = {
      comfort: 'Comfort Home Services',
      summit: 'Summit Heating & Air',
      brightline: 'Brightline Home Services',
    };
    const targetName = nameMap[companyScope];
    if (!targetName) return conversations;
    return conversations.filter((c) => c.company === targetName);
  }, [conversations, companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Overview" />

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

      {/* Header section */}
      <div className="admin-header-area">
        <div className="admin-eyebrow">RYTSENSE / INTERNAL CONTROL</div>
        <div className="admin-title-row">
          <h1 className="admin-title">Platform overview</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Monitor customer workspaces and the exceptions that need your team.
        </p>
      </div>

      {/* 4 Metric KPI Cards */}
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Companies</div>
          <div className="admin-kpi-val">{metrics.companies}</div>
          <div className="admin-kpi-sub">Current account snapshot</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Conversations</div>
          <div className="admin-kpi-val">{metrics.conversations}</div>
          <div className="admin-kpi-sub">Within selected activity period</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Booked outcomes</div>
          <div className="admin-kpi-val">{metrics.booked}</div>
          <div className="admin-kpi-sub">Sample call outcomes</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Call failures</div>
          <div className="admin-kpi-val">{metrics.failures}</div>
          <div className="admin-kpi-sub">Within selected activity period</div>
        </div>
      </div>

      {/* Middle 2-Column Section */}
      <div className="admin-mid-grid">
        {/* Card 1: Needs attention */}
        <div className="admin-card">
          <div className="admin-card-head">
            <h2 className="admin-card-title">Needs attention</h2>
            <button
              type="button"
              className="admin-card-link"
              onClick={() => setShowSystemsModal(true)}
            >
              Systems view →
            </button>
          </div>

          <div>
            {attentionList.map((item) => (
              <div key={item.id} className="admin-attention-item">
                <div>
                  <div className="admin-attention-title">{item.title}</div>
                  <div className="admin-attention-sub">{item.subtitle}</div>
                </div>
                <button
                  type="button"
                  className="admin-action-btn"
                  onClick={() => setInspectItem(item)}
                >
                  {item.actionLabel}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Card 2: Workspace distribution */}
        <div className="admin-card">
          <div className="admin-card-head">
            <h2 className="admin-card-title">Workspace distribution</h2>
          </div>

          <div>
            {REFERENCE_DISTRIBUTION.map((row) => (
              <div key={row.label} className="admin-dist-row">
                <span className="admin-dist-label">{row.label}</span>
                <span className="admin-dist-count">{row.count}</span>
              </div>
            ))}
            <p className="admin-dist-foot">
              Account status is separate from integration and agent health.
            </p>
          </div>
        </div>
      </div>

      {/* Bottom Card: Recent conversations */}
      <div className="admin-card" style={{ marginBottom: 20 }}>
        <div className="admin-card-head">
          <h2 className="admin-card-title">Recent conversations</h2>
          <a href="/super-admin/calls" className="admin-card-link">
            View calls →
          </a>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 110 }}>CALL</th>
                <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 180 }}>TYPE / AGENT</th>
                <th className="admin-th" style={{ width: 110 }}>DURATION</th>
                <th className="admin-th" style={{ width: 160 }}>OUTCOME</th>
                <th className="admin-th" style={{ width: 80 }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredConversations.map((call) => (
                <tr key={call.id}>
                  <td className="admin-td">
                    <span className="admin-call-id">{call.code}</span>
                  </td>
                  <td className="admin-td">
                    <a
                      href="#inspect"
                      className="admin-company-link"
                      onClick={(e) => {
                        e.preventDefault();
                        setInspectCall(call);
                      }}
                    >
                      {call.company}
                    </a>
                  </td>
                  <td className="admin-td">
                    <div className="admin-type-main">{call.type}</div>
                    <div className="admin-type-sub">{call.agent}</div>
                  </td>
                  <td className="admin-td">
                    <span className="admin-duration">{call.duration}</span>
                  </td>
                  <td className="admin-td">
                    <span
                      className={`admin-badge admin-badge--${
                        call.outcomeCode === 'booked'
                          ? 'booked'
                          : call.outcomeCode === 'callback'
                          ? 'callback'
                          : call.outcomeCode === 'review'
                          ? 'review'
                          : 'failed'
                      }`}
                    >
                      {call.outcome}
                    </span>
                  </td>
                  <td className="admin-td" style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      className="admin-action-btn"
                      onClick={() => setInspectCall(call)}
                    >
                      Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Internal access (sign-in, 2FA, capabilities) is real and enforced above this page (see
          InternalShell/App.jsx). The companies, records and amounts shown on this screen itself are
          still reference data, pending its own pass to wire GET /internal/v1/overview. */}
      <p className="admin-page-footnote">
        Internal UI prototype · the companies, records, usage and amounts below are fictional and not yet wired to the real overview API.
      </p>

      {/* Inspect Item Modal */}
      {inspectItem && (
        <Dialog
          title={`Inspect · ${inspectItem.title}`}
          onClose={() => setInspectItem(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Target Workspace</span>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                {inspectItem.company}
              </div>
            </div>
            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>System</span>
              <div style={{ fontSize: '0.9rem', color: '#0f172a' }}>{inspectItem.system}</div>
            </div>
            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Diagnostic Finding</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {inspectItem.issue}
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
              <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Recommended Action</strong>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                {inspectItem.actionRequired}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button className="btn btn--outline btn--small" onClick={() => setInspectItem(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Action initiated for ${inspectItem.company}.`);
                  setInspectItem(null);
                }}
              >
                Resolve issue
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Inspect Conversation Modal */}
      {inspectCall && (
        <Dialog
          title={`Conversation · ${inspectCall.code}`}
          onClose={() => setInspectCall(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Company</span>
              <strong style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.company}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Caller</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>
                {inspectCall.caller} ({inspectCall.phone})
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Type / Agent</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>
                {inspectCall.type} · {inspectCall.agent}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Duration</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.duration}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Outcome</span>
              <span
                className={`admin-badge admin-badge--${
                  inspectCall.outcomeCode === 'booked'
                    ? 'booked'
                    : inspectCall.outcomeCode === 'callback'
                    ? 'callback'
                    : inspectCall.outcomeCode === 'review'
                    ? 'review'
                    : 'failed'
                }`}
              >
                {inspectCall.outcome}
              </span>
            </div>

            <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: 12, marginBottom: 16 }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0f172a', display: 'block', marginBottom: 4 }}>
                Transcript Summary
              </span>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {inspectCall.transcript}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <a href="/super-admin/calls" className="btn btn--outline btn--small" style={{ textDecoration: 'none' }}>
                Open in Calls
              </a>
              <Button className="btn btn--primary btn--small" onClick={() => setInspectCall(null)}>
                Done
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {/* Systems View Modal */}
      {showSystemsModal && (
        <Dialog title="Systems View · Workspace Health" onClose={() => setShowSystemsModal(false)}>
          <div style={{ padding: '4px 0' }}>
            <p style={{ margin: '0 0 14px 0', fontSize: '0.88rem', color: '#475569' }}>
              Overview of field software connectors and integration health across all monitored companies.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 16 }}>
              <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>ServiceTitan</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Summit Heating & Air · Webhook pending</div>
                </div>
                <span className="admin-badge admin-badge--review">Setup incomplete</span>
              </div>
              <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>Jobber</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Brightline Home Services · Token expired</div>
                </div>
                <span className="admin-badge admin-badge--callback">Needs auth</span>
              </div>
              <div style={{ padding: '10px 12px', border: '1px solid #e2e8f0', borderRadius: 6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong>Stripe Payments</strong>
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>Comfort Home Services · Live & Connected</div>
                </div>
                <span className="admin-badge admin-badge--booked">Healthy</span>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button className="btn btn--primary btn--small" onClick={() => setShowSystemsModal(false)}>
                Close
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
