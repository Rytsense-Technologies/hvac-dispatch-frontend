// Super-admin (Internal Control) Dispatch & jobs matching reference design exactly
// (media_1795003889874_76f8e03d.png).
import { useState, useMemo } from 'react';
import { Dialog, Button, toast } from '../../components/index.js';
import AdminTopBar from './adminTopBar.jsx';

const REFERENCE_JOBS = [
  {
    id: 'job-1042',
    code: 'JOB-1042',
    title: 'HVAC maintenance',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    technician: 'Mike Rodriguez',
    serviceWindow: 'Today · 3:30–4:30 PM',
    status: 'Scheduled',
    statusCode: 'scheduled',
    customer: 'Sarah Mitchell',
    phone: '(512) 555-0142',
    address: '1802 Pine Street, Austin, TX',
    notes: 'Seasonal air filter and compressor check. Homeowner confirmed access via front porch lockbox.',
  },
  {
    id: 'job-1041',
    code: 'JOB-1041',
    title: 'AC repair',
    company: 'Comfort Home Services',
    companyScopeKey: 'comfort',
    technician: 'Unassigned',
    serviceWindow: 'Today · 1–3 PM',
    status: 'Needs assignment',
    statusCode: 'unassigned',
    customer: 'Robert Wilson',
    phone: '(512) 555-0131',
    address: '709 Willow Drive, Austin, TX',
    notes: 'Condenser unit making loud buzzing noise and not cooling. High priority customer request.',
  },
  {
    id: 'job-2048',
    code: 'JOB-2048',
    title: 'Heating inspection',
    company: 'Summit Heating & Air',
    companyScopeKey: 'summit',
    technician: 'Alex Morgan',
    serviceWindow: 'Today · 10–11 AM',
    status: 'In progress',
    statusCode: 'progress',
    customer: 'Emily Watson',
    phone: '(303) 555-0199',
    address: '4401 Colorado Blvd, Denver, CO',
    notes: 'Furnace safety inspection and heat exchanger check. Technician currently on site.',
  },
  {
    id: 'job-3061',
    code: 'JOB-3061',
    title: 'Electrical inspection',
    company: 'Brightline Home Services',
    companyScopeKey: 'brightline',
    technician: 'Jordan Clark',
    serviceWindow: '2 days ago · 9–10 AM',
    status: 'Completed',
    statusCode: 'completed',
    customer: 'David Rodriguez',
    phone: '(602) 555-0188',
    address: '1206 Oak Street, Phoenix, AZ',
    notes: 'Main breaker panel diagnostic completed. Replaced 30A fuse and verified circuit grounding.',
  },
];

export default function DispatchJobs() {
  const [companyScope, setCompanyScope] = useState('all');
  const [activityPeriod, setActivityPeriod] = useState('7d');
  const [selectedJob, setSelectedJob] = useState(null);

  const resetFilters = () => {
    setCompanyScope('all');
    setActivityPeriod('7d');
    toast('Filters reset.');
  };

  const filteredJobs = useMemo(() => {
    if (companyScope === 'all') return REFERENCE_JOBS;
    return REFERENCE_JOBS.filter((j) => j.companyScopeKey === companyScope);
  }, [companyScope]);

  const scopeLabel = useMemo(() => {
    if (companyScope === 'comfort') return 'Comfort Home Services';
    if (companyScope === 'summit') return 'Summit Heating & Air';
    if (companyScope === 'brightline') return 'Brightline Home Services';
    return 'All companies';
  }, [companyScope]);

  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Dispatch & jobs" />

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
          <h1 className="admin-title">Dispatch & jobs</h1>
          <span className="admin-scope-pill">{scopeLabel}</span>
        </div>
        <p className="admin-subtitle">
          Inspect assignments, service windows, and operational exceptions.
        </p>
      </div>

      {/* Dispatch jobs table card */}
      <div className="admin-card">
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th className="admin-th" style={{ width: 220 }}>JOB</th>
                <th className="admin-th" style={{ width: 240 }}>COMPANY</th>
                <th className="admin-th" style={{ width: 180 }}>TECHNICIAN</th>
                <th className="admin-th" style={{ width: 200 }}>SERVICE WINDOW</th>
                <th className="admin-th" style={{ width: 170 }}>STATUS</th>
                <th className="admin-th" style={{ width: 100 }}></th>
              </tr>
            </thead>
            <tbody>
              {filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '24px 14px', textAlign: 'center', color: '#64748b' }}>
                    No jobs match your selected company scope.
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => (
                  <tr key={job.id}>
                    <td className="admin-td">
                      <div style={{ color: '#0f172a', fontWeight: 500, fontSize: '0.85rem' }}>
                        {job.code}
                      </div>
                      <div style={{ color: '#64748b', fontSize: '0.78rem', marginTop: 2 }}>
                        {job.title}
                      </div>
                    </td>
                    <td className="admin-td">
                      <a
                        href="#company"
                        className="admin-company-link"
                        onClick={(e) => {
                          e.preventDefault();
                          setSelectedJob(job);
                        }}
                      >
                        {job.company}
                      </a>
                    </td>
                    <td className="admin-td" style={{ color: job.technician === 'Unassigned' ? '#64748b' : '#334155' }}>
                      {job.technician}
                    </td>
                    <td className="admin-td" style={{ color: '#334155' }}>
                      {job.serviceWindow}
                    </td>
                    <td className="admin-td">
                      <span className={`admin-badge admin-badge--${job.statusCode}`}>
                        {job.status}
                      </span>
                    </td>
                    <td className="admin-td" style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="admin-action-btn"
                        onClick={() => setSelectedJob(job)}
                      >
                        View job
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

      {/* Job Details Modal */}
      {selectedJob && (
        <Dialog
          title={`Job Details · ${selectedJob.code}`}
          onClose={() => setSelectedJob(null)}
        >
          <div style={{ padding: '4px 0' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, borderBottom: '1px solid #f1f5f9', paddingBottom: 10 }}>
              <div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Service Type</span>
                <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedJob.title}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Current Status</span>
                <div>
                  <span className={`admin-badge admin-badge--${selectedJob.statusCode}`} style={{ marginTop: 2 }}>
                    {selectedJob.status}
                  </span>
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Assigned Company</span>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0284c7', marginTop: 2 }}>
                {selectedJob.company}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Assigned Technician</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedJob.technician}
                </div>
              </div>
              <div style={{ padding: '10px 12px', background: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Service Window</span>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {selectedJob.serviceWindow}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Customer & Location</span>
              <div style={{ fontSize: '0.88rem', color: '#0f172a', fontWeight: 500, marginTop: 2 }}>
                {selectedJob.customer} · {selectedJob.phone}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>{selectedJob.address}</div>
            </div>

            <div style={{ marginBottom: 16 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Dispatch Notes</span>
              <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                {selectedJob.notes}
              </p>
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
              <Button className="btn btn--outline btn--small" onClick={() => setSelectedJob(null)}>
                Dismiss
              </Button>
              <Button
                className="btn btn--primary btn--small"
                onClick={() => {
                  toast(`Opened ${selectedJob.code} in workspace dispatch`);
                  setSelectedJob(null);
                }}
              >
                Inspect in workspace
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

