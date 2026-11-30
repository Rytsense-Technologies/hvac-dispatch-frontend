// Super-admin (Internal Control) Calls & numbers matching exact reference layout,
// typography, colors, filters, and design system tokens.
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_CALLS = [
  {
    id: 'call-9041',
    code: 'CALL-9041',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '4.7 min',
    outcome: 'Booked',
    outcomeCode: 'booked',
    caller: 'Sarah Mitchell',
    phone: '(512) 555-0142',
    date: 'Today, 2:15 PM',
    carrier: 'Twilio SIP Trunk',
    transcript: 'Customer reported heat pump blowing cold air in master bedroom. AI receptionist booked diagnostic appointment for today at 3:30 PM.',
  },
  {
    id: 'call-9047',
    code: 'CALL-9047',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    type: 'Outbound',
    agent: 'Lead reactivation',
    duration: '2.8 min',
    outcome: 'Callback requested',
    outcomeCode: 'callback',
    caller: 'David Rodriguez',
    phone: '(512) 555-0188',
    date: 'Today, 1:40 PM',
    carrier: 'Twilio SIP Trunk',
    transcript: 'Outbound follow-up on spring maintenance estimate. Homeowner requested a return call between 5 PM and 6 PM.',
  },
  {
    id: 'call-9043',
    code: 'CALL-9043',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '1.6 min',
    outcome: 'Needs review',
    outcomeCode: 'review',
    caller: 'Robert Wilson',
    phone: '(512) 555-0131',
    date: 'Today, 11:15 AM',
    carrier: 'Telnyx Voice',
    transcript: 'Inquiry regarding commercial rooftop multi-split unit. Flagged for office manager follow-up.',
  },
  {
    id: 'call-9039',
    code: 'CALL-9039',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '0.7 min',
    outcome: 'Failed',
    outcomeCode: 'failed',
    caller: 'Unknown Caller',
    phone: '+1 512-555-0199',
    date: 'Yesterday, 4:50 PM',
    carrier: 'Twilio SIP Trunk',
    transcript: 'SIP connection timed out on upstream carrier route. No two-way audio established.',
  },
  {
    id: 'call-9035',
    code: 'CALL-9035',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    type: 'Inbound',
    agent: 'Receptionist',
    duration: '3.1 min',
    outcome: 'Booked',
    outcomeCode: 'booked',
    caller: 'Emily Watson',
    phone: '(512) 555-0164',
    date: 'Yesterday, 2:30 PM',
    carrier: 'Twilio SIP Trunk',
    transcript: 'AC tune-up booking confirmed for Thursday at 10:00 AM.',
  },
  {
    id: 'call-9028',
    code: 'CALL-9028',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    type: 'Outbound',
    agent: 'Lead reactivation',
    duration: '1.9 min',
    outcome: 'Callback requested',
    outcomeCode: 'callback',
    caller: 'Brian Taylor',
    phone: '(303) 555-0192',
    date: '2 days ago',
    carrier: 'Telnyx Voice',
    transcript: 'Estimate review. Customer requested callback on weekend.',
  },
];

const REFERENCE_NUMBERS = [
  {
    id: 'num-1',
    number: '+1 (512) 555-0100',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    assignedAgent: 'AI Receptionist',
    type: 'Inbound local',
    status: 'Healthy',
    statusCode: 'booked',
  },
  {
    id: 'num-2',
    number: '+1 (512) 555-0144',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    assignedAgent: 'Lead reactivation',
    type: 'Outbound caller ID',
    status: 'Healthy',
    statusCode: 'booked',
  },
  {
    id: 'num-3',
    number: '+1 (303) 555-0155',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    assignedAgent: 'AI Receptionist',
    type: 'Inbound local',
    status: 'Healthy',
    statusCode: 'booked',
  },
  {
    id: 'num-4',
    number: '+1 (602) 555-0177',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    assignedAgent: 'AI Receptionist',
    type: 'Inbound toll-free',
    status: 'Needs auth',
    statusCode: 'callback',
  },
];

export default function CallsNumbers() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectCall, setInspectCall] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    setSearchQuery('');
    toast('Filters reset.');
  };

  const filteredCalls = useMemo(() => {
    return REFERENCE_CALLS.filter((c) => {
      if (companyScope !== 'all' && c.companyScopeKey !== companyScope) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesCode = c.code.toLowerCase().includes(q);
        const matchesCompany = c.company.toLowerCase().includes(q);
        const matchesCaller = c.caller.toLowerCase().includes(q);
        const matchesPhone = c.phone.toLowerCase().includes(q);
        const matchesAgent = c.agent.toLowerCase().includes(q);
        const matchesOutcome = c.outcome.toLowerCase().includes(q);
        if (!matchesCode && !matchesCompany && !matchesCaller && !matchesPhone && !matchesAgent && !matchesOutcome) {
          return false;
        }
      }
      return true;
    });
  }, [companyScope, searchQuery]);

  const filteredNumbers = useMemo(() => {
    return REFERENCE_NUMBERS.filter((n) => {
      if (companyScope !== 'all' && n.companyScopeKey !== companyScope) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesNumber = n.number.toLowerCase().includes(q);
        const matchesCompany = n.company.toLowerCase().includes(q);
        const matchesAgent = n.assignedAgent.toLowerCase().includes(q);
        if (!matchesNumber && !matchesCompany && !matchesAgent) {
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
      <AdminTopBar crumb="Calls & numbers" />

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
          <h1 className="admin-title">Calls & numbers</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Monitor call volume, carrier routing, and phone numbers across workspaces.
        </p>
      </div>

      {/* 4 Metric KPI Cards */}
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Total conversations</div>
          <div className="admin-kpi-val">{filteredCalls.length}</div>
          <div className="admin-kpi-sub">Within selected activity period</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Booked rate</div>
          <div className="admin-kpi-val">33%</div>
          <div className="admin-kpi-sub">2 completed bookings</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Failed calls</div>
          <div className="admin-kpi-val">1</div>
          <div className="admin-kpi-sub">Dropped / carrier latency</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Active numbers</div>
          <div className="admin-kpi-val">{filteredNumbers.length}</div>
          <div className="admin-kpi-sub">Provisioned phone routes</div>
        </div>
      </div>

      {/* Recent calls card */}
      <div className="admin-card" style={{ marginBottom: 24 }}>
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <h2 className="admin-card-title">Recent conversations</h2>
          <div className="admin-search-wrap">
            <span className="admin-search-label">Search</span>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Call, number, or company"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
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
              {filteredCalls.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No conversations match your filters.
                  </td>
                </tr>
              ) : (
                filteredCalls.map((call) => (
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Phone numbers card */}
      <div className="admin-card">
        <div className="admin-card-head" style={{ marginBottom: 12 }}>
          <div>
            <h2 className="admin-card-title">Provisioned phone numbers</h2>
            <p style={{ margin: '3px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
              Carrier routing and telephony integration status across companies.
            </p>
          </div>
        </div>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 200 }}>PHONE NUMBER</th>
                <th className="admin-th" style={{ width: 220 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 180 }}>ASSIGNED AGENT</th>
                <th className="admin-th" style={{ width: 160 }}>TYPE</th>
                <th className="admin-th" style={{ width: 120 }}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredNumbers.map((n) => (
                <tr key={n.id}>
                  <td className="admin-td" style={{ fontWeight: 600, color: '#0f172a' }}>
                    {n.number}
                  </td>
                  <td className="admin-td">
                    <span style={{ color: '#0284c7', fontWeight: 500 }}>{n.company}</span>
                  </td>
                  <td className="admin-td" style={{ color: '#334155' }}>
                    {n.assignedAgent}
                  </td>
                  <td className="admin-td" style={{ color: '#64748b' }}>
                    {n.type}
                  </td>
                  <td className="admin-td">
                    <span
                      className={`admin-badge admin-badge--${
                        n.statusCode === 'booked' ? 'active' : 'callback'
                      }`}
                    >
                      {n.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Footnote */}
      <p className="admin-page-footnote">
        Internal UI prototype · All companies, records, usage, and amounts are fictional. No production data or actions are connected. This page does not enforce internal access permissions.
      </p>

      {/* Inspect Call Modal */}
      {inspectCall && (
        <Dialog
          title={`Call Details · ${inspectCall.code}`}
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
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Agent / Type</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>
                {inspectCall.type} · {inspectCall.agent}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <span style={{ color: '#64748b', fontSize: '0.82rem' }}>Carrier Route</span>
              <span style={{ color: '#0f172a', fontSize: '0.88rem' }}>{inspectCall.carrier}</span>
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
              <Button className="btn btn--primary btn--small" onClick={() => setInspectCall(null)}>
                Done
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

