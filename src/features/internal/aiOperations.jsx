// Super-admin (Internal Control) AI operations matching reference design exactly
// (media_1795006270966_e39f8997.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_AGENTS = [
  {
    id: 'agent-1',
    agent: 'Receptionist',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    role: 'Inbound call handling',
    status: 'Active',
    statusCode: 'active',
    model: 'Gemini 1.5 Pro Voice',
    avgLatency: '680ms',
    volume: '184 calls',
    configNotes: 'Handles initial greeting, dispatch scheduling, emergency escalation rules, and business hours detection.',
  },
  {
    id: 'agent-2',
    agent: 'Lead reactivation',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    role: 'Old lead follow-up',
    status: 'Active',
    statusCode: 'active',
    model: 'Gemini 1.5 Flash Voice',
    avgLatency: '540ms',
    volume: '92 calls',
    configNotes: 'Outbound campaign assistant targeting unconverted seasonal service quotes from the past 90 days.',
  },
  {
    id: 'agent-3',
    agent: 'Receptionist',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    role: 'Business-hours configuration',
    status: 'Needs review',
    statusCode: 'review',
    model: 'Gemini 1.5 Pro Voice',
    avgLatency: '710ms',
    volume: '47 calls',
    configNotes: 'Missing holiday override schedule. Flagged for office manager to verify Thanksgiving weekend hours.',
  },
  {
    id: 'agent-4',
    agent: 'Receptionist',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    role: 'Call routing review',
    status: 'Degraded',
    statusCode: 'degraded',
    model: 'Gemini 1.5 Pro Voice',
    avgLatency: '1,420ms (High latency)',
    volume: '28 calls',
    configNotes: 'Upstream SIP trunk carrier route experienced high packet jitter, causing noticeable audio delay on customer line.',
  },
  {
    id: 'agent-5',
    agent: 'Office assistant',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    role: 'Invoice reminder drafts',
    status: 'Active',
    statusCode: 'active',
    model: 'Gemini 1.5 Flash Text',
    avgLatency: '320ms',
    volume: '64 drafts',
    configNotes: 'Generates polite payment follow-up SMS and email summaries for overdue invoice reviews.',
  },
];

export default function InternalAiOperations() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [selectedAgent, setSelectedAgent] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredAgents = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_AGENTS;
    return REFERENCE_AGENTS.filter((item) => item.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="AI operations" />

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
          <h1 className="admin-title">AI operations</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Inspect agent configuration, exceptions, and human review queues.
        </p>
      </div>

      {/* 4 KPI Metric Cards matching reference */}
      <div className="admin-kpi-grid">
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Agents</div>
          <div className="admin-kpi-val">5</div>
          <div className="admin-kpi-sub">Current configuration snapshot</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Needs review</div>
          <div className="admin-kpi-val">1</div>
          <div className="admin-kpi-sub">Configuration review</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Degraded</div>
          <div className="admin-kpi-val">1</div>
          <div className="admin-kpi-sub">Sample routing exception</div>
        </div>
        <div className="admin-kpi-card">
          <div className="admin-kpi-label">Active</div>
          <div className="admin-kpi-val">3</div>
          <div className="admin-kpi-sub">Sample agent status</div>
        </div>
      </div>

      {/* AI Agents table card */}
      <div className="admin-card">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 200 }}>AGENT</th>
                <th className="admin-th" style={{ width: 260 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 260 }}>ROLE</th>
                <th className="admin-th" style={{ width: 160 }}>STATUS</th>
                <th className="admin-th" style={{ width: 120 }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredAgents.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No agents match your selected company scope.
                  </td>
                </tr>
              ) : (
                filteredAgents.map((item) => (
                  <tr key={item.id}>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.agent}
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setSelectedAgent(item);
                        }}
                      >
                        {item.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {item.role}
                    </td>
                    <td className="admin-td">
                      <span className={`admin-badge admin-badge--${item.statusCode}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => setSelectedAgent(item)}
                      >
                        Inspect agent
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

      {/* Inspect Agent Modal */}
      {selectedAgent && (
        <Dialog
          title={`Agent Diagnostic · ${selectedAgent.agent}`}
          onClose={() => setSelectedAgent(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Agent Role</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedAgent.agent} ({selectedAgent.role})
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Health Status</span>
                <div>
                  <span className={`admin-badge admin-badge--${selectedAgent.statusCode}`} style={{ marginTop: 2 }}>
                    {selectedAgent.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Assigned Company</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {selectedAgent.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Foundation Model</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedAgent.model}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Avg Audio Latency</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedAgent.avgLatency}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Handled Volume</span>
              <div style={{ fontSize: '0.85rem', color: '#0f172a', marginTop: 2 }}>
                {selectedAgent.volume} in current activity period
              </div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Configuration Findings & Notes</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {selectedAgent.configNotes}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setSelectedAgent(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Saved diagnostic check for ${selectedAgent.agent}`);
                  setSelectedAgent(null);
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

