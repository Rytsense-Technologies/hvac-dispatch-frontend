// Design-environment stand-ins for Internal (super-admin) sections not built yet. Fictional data only -
// see the sidebar's "Design environment" note. Swap each one for a real page as its API lands.
function makePlaceholder(title, description) {
  return function InternalPlaceholder() {
    return (
      <div className="internal-page">
        <h1 className="internal-page-title">{title}</h1>
        <p className="internal-page-sub">{description}</p>
        <div className="internal-placeholder-box">
          <p className="muted">Not built yet. This is a design environment with fictional accounts and no live access.</p>
        </div>
      </div>
    );
  };
}

export { default as Companies } from './companies.jsx';
export { default as UsersAccess } from './users.jsx';
export { default as AiOperations } from './aiOperations.jsx';
export { default as CallsNumbers } from './calls.jsx';
export { default as DispatchJobs } from './dispatch.jsx';
export { default as Campaigns } from './campaigns.jsx';
export { default as Billing } from './billing.jsx';
export { default as Integrations } from './integrations.jsx';
export { default as SystemHealth } from './systemHealth.jsx';
export { default as AuditLog } from './auditLog.jsx';
export { default as InternalAccess } from './access.jsx';
