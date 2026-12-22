// Console sections + sidebar IA for the Rytsense reference shell (Phase 0).
// Routing uses plain paths (/calls, /work/appointments) via the History API - see ./router.js.
// WORKSPACE nav: Overview, AI agents, Campaigns, Calls, Work, Team & dispatch, Customers, Test
// MANAGE nav: AI Coworker, Reports, FAQ answers, Settings
// Work → Tasks | Appointments | Schedule (section tabs, shared chrome in workChrome.jsx). Calls → history | phone numbers | registered callers.
// Automation is reachable via /automation (Settings deep-link), not top-level nav.
// Approvals (/approvals) is a Work deep-link for live dispatch proposals from Coworker confirm.
// None of these paths may collide with routes.js's RESERVED_PREFIXES (the API, /billing, etc.) - router.js enforces that.
import { lazy } from 'react';

export const SECTIONS = [
  // WORKSPACE
  { id: 'overview', label: 'Overview', icon: 'overview', view: lazy(() => import('../features/dashboard.jsx')) },
  { id: 'agents', label: 'AI agents', icon: 'agents', view: lazy(() => import('../features/agents.jsx')) },
  { id: 'campaigns', label: 'Campaigns', icon: 'campaigns', view: lazy(() => import('../features/campaigns.jsx')) },
  { id: 'leads', label: 'Leads', icon: 'leads', view: lazy(() => import('../features/leads.jsx')) },
  { id: 'calls', label: 'Calls', icon: 'calls', view: lazy(() => import('../features/calls.jsx')), sectionGroup: 'calls' },
  { id: 'numbers', label: 'Phone numbers', icon: 'calls', view: lazy(() => import('../features/numbers.jsx')), hideNav: true, sectionGroup: 'calls', crumbParent: 'Calls' },
  { id: 'callers', label: 'Registered callers', icon: 'calls', view: lazy(() => import('../features/callers.jsx')), hideNav: true, sectionGroup: 'calls', crumbParent: 'Calls' },
  { id: 'tasks', label: 'Tasks', icon: 'work', view: lazy(() => import('../features/tasks.jsx')), hideNav: true, sectionGroup: 'work', crumbParent: 'Work' },
  { id: 'appointments', label: 'Appointments', icon: 'work', view: lazy(() => import('../features/appointments.jsx')), hideNav: true, sectionGroup: 'work', crumbParent: 'Work' },
  { id: 'schedule', label: 'Schedule', icon: 'work', view: lazy(() => import('../features/schedule.jsx')), hideNav: true, sectionGroup: 'work', crumbParent: 'Work' },
  // Live dispatch proposals (opened from Coworker confirm / Attention / Plan). Hidden from nav per reference IA.
  { id: 'approvals', label: 'Approvals', icon: 'approvals', hideNav: true, crumbParent: 'Work', view: lazy(() => import('../features/approvals.jsx')) },
  { id: 'team', label: 'Team & dispatch', icon: 'team', view: lazy(() => import('../features/team.jsx')) },
  { id: 'users', label: 'Accounts & technicians', icon: 'team', view: lazy(() => import('../features/users.jsx')), hideNav: true, crumbParent: 'Team & dispatch' },
  { id: 'customers', label: 'Customers', icon: 'customers', view: lazy(() => import('../features/customers.jsx')) },
  { id: 'care', label: 'Care', icon: 'heart', view: lazy(() => import('../features/care.jsx')) },
  // Path is /invoicing, not /billing: /billing/... is reserved for the customer-facing quote/invoice
  // links (see router.js's RESERVED_PREFIXES), which must keep going to customer.html, not this SPA.
  { id: 'invoicing', label: 'Billing', icon: 'billing', view: lazy(() => import('../features/billing.jsx')) },
  { id: 'test', label: 'Test', icon: 'test', view: lazy(() => import('../features/test.jsx')) },

  // MANAGE
  { id: 'copilot', label: 'AI Coworker', icon: 'copilot', group: 'manage', view: lazy(() => import('../features/copilot.jsx')) },
  { id: 'reports', label: 'Reports', icon: 'reports', group: 'manage', view: lazy(() => import('../features/reports.jsx')) },
  { id: 'faq', label: 'FAQ answers', icon: 'faq', group: 'manage', view: lazy(() => import('../features/faq.jsx')) },
  { id: 'consent', label: 'Consent', icon: 'checkCircle', group: 'manage', view: lazy(() => import('../features/consent.jsx')) },
  { id: 'settings', label: 'Settings', icon: 'settings', group: 'manage', view: lazy(() => import('../features/settings.jsx')) },
  { id: 'automation', label: 'Admin automation', icon: 'automation', group: 'manage', hideNav: true, crumbParent: 'Settings', view: lazy(() => import('../features/automation.jsx')) },
  { id: 'usage', label: 'Usage & Billing', icon: 'settings', group: 'manage', hideNav: true, crumbParent: 'Settings', view: lazy(() => import('../features/usage.jsx')) },
  { id: 'payments', label: 'Payments', icon: 'settings', group: 'manage', hideNav: true, crumbParent: 'Settings', view: lazy(() => import('../features/payments.jsx')) },

  // TECHNICIAN PORTAL
  { id: 'tech', label: 'My jobs', icon: 'technicians', hideNav: true, view: lazy(() => import('../features/tech.jsx')) },

  // INTERNAL (super admin) - Rytsense staff only, not part of the company workspace nav. Its own
  // real login + session (see InternalAuth.jsx); screens are shown/hidden by capability, not role name.
  { id: 'internal-overview', label: 'Overview', internal: true, hideNav: true, view: lazy(() => import('../features/internal/overview.jsx')) },
  { id: 'internal-companies', label: 'Companies', internal: true, hideNav: true, view: lazy(() => import('../features/internal/companies.jsx')) },
  { id: 'internal-users', label: 'Users & access', internal: true, hideNav: true, view: lazy(() => import('../features/internal/users.jsx')) },
  { id: 'internal-ai', label: 'AI operations', internal: true, hideNav: true, view: lazy(() => import('../features/internal/aiOperations.jsx')) },
  { id: 'internal-calls', label: 'Calls & numbers', internal: true, hideNav: true, view: lazy(() => import('../features/internal/calls.jsx')) },
  { id: 'internal-dispatch', label: 'Dispatch & jobs', internal: true, hideNav: true, view: lazy(() => import('../features/internal/dispatch.jsx')) },
  { id: 'internal-campaigns', label: 'Campaigns', internal: true, hideNav: true, view: lazy(() => import('../features/internal/campaigns.jsx')) },
  { id: 'internal-billing', label: 'Billing', internal: true, hideNav: true, view: lazy(() => import('../features/internal/billing.jsx')) },
  { id: 'internal-integrations', label: 'Integrations', internal: true, hideNav: true, view: lazy(() => import('../features/internal/integrations.jsx')) },
  { id: 'internal-system-health', label: 'System health', internal: true, hideNav: true, view: lazy(() => import('../features/internal/systemHealth.jsx')) },
  { id: 'internal-audit-log', label: 'Audit log', internal: true, hideNav: true, view: lazy(() => import('../features/internal/auditLog.jsx')) },
  { id: 'internal-access', label: 'Internal access', internal: true, hideNav: true, view: lazy(() => import('../features/internal/access.jsx')) },
  { id: 'internal-account', label: 'My account', internal: true, hideNav: true, view: lazy(() => import('../features/internal/account.jsx')) },
  { id: 'internal-not-found', label: 'Not found', internal: true, hideNav: true, view: lazy(() => import('../features/internal/notFound.jsx')) },
];

/**
 * The dark Internal (super admin) sidebar's own nav - separate from NAV_ITEMS, which is the company
 * workspace's. `cap` is the capability required to show the item (from GET /auth/me); null = everyone.
 */
export const INTERNAL_NAV_ITEMS = [
  { id: 'internal-overview', label: 'Overview', href: '/internal', cap: 'overview.read' },
  { id: 'internal-companies', label: 'Companies', href: '/internal/companies', cap: 'companies.read' },
  { id: 'internal-users', label: 'Users & access', href: '/internal/users', cap: 'users.read' },
  { id: 'internal-ai', label: 'AI agents', href: '/internal/ai', cap: 'agents.read' },
  { id: 'internal-calls', label: 'Calls & numbers', href: '/internal/calls', cap: 'calls.read' },
  { id: 'internal-dispatch', label: 'Jobs', href: '/internal/dispatch', cap: 'jobs.read' },
  { id: 'internal-campaigns', label: 'Campaigns', href: '/internal/campaigns', cap: 'campaigns.read' },
  { id: 'internal-integrations', label: 'Integrations', href: '/internal/integrations', cap: 'integrations.read' },
  { id: 'internal-billing', label: 'Billing', href: '/internal/billing', cap: 'billing.read' },
  { id: 'internal-system-health', label: 'System health', href: '/internal/system-health', cap: 'health.read' },
  { id: 'internal-audit-log', label: 'Audit trail', href: '/internal/audit-log', cap: 'audit.read' },
  { id: 'internal-access', label: 'Internal access', href: '/internal/access', cap: 'staff.read' },
  { id: 'internal-account', label: 'My account', href: '/internal/account', cap: null },
];

/** Sidebar entries (order + href). `match` lists section ids that keep this item active. */
export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'overview', href: '/overview', match: ['overview'] },
  { id: 'agents', label: 'AI agents', icon: 'agents', href: '/agents', match: ['agents'] },
  { id: 'campaigns', label: 'Campaigns', icon: 'campaigns', href: '/campaigns', match: ['campaigns'] },
  { id: 'leads', label: 'Leads', icon: 'leads', href: '/leads', match: ['leads'] },
  { id: 'calls', label: 'Calls', icon: 'calls', href: '/calls', match: ['calls', 'numbers', 'callers'] },
  { id: 'work', label: 'Work', icon: 'work', href: '/work', match: ['tasks', 'appointments', 'approvals', 'schedule'] },
  { id: 'team', label: 'Team & dispatch', icon: 'team', href: '/team', match: ['team', 'users'] },
  { id: 'customers', label: 'Customers', icon: 'customers', href: '/customers', match: ['customers'] },
  { id: 'care', label: 'Care', icon: 'heart', href: '/care', match: ['care'] },
  { id: 'invoicing', label: 'Billing', icon: 'billing', href: '/invoicing', match: ['invoicing'] },
  { id: 'test', label: 'Test', icon: 'test', href: '/test', match: ['test'] },
  { id: 'copilot', label: 'AI Coworker', icon: 'copilot', href: '/copilot', group: 'manage', match: ['copilot'] },
  { id: 'reports', label: 'Reports', icon: 'reports', href: '/reports', group: 'manage', match: ['reports'] },
  { id: 'faq', label: 'FAQ answers', icon: 'faq', href: '/faq', group: 'manage', match: ['faq'] },
  { id: 'consent', label: 'Consent', icon: 'checkCircle', href: '/consent', group: 'manage', match: ['consent'] },
  { id: 'settings', label: 'Settings', icon: 'settings', href: '/settings', group: 'manage', match: ['settings', 'automation', 'usage', 'payments'] },
];

export const SECTION_TABS = {
  work: [
    { id: 'tasks', label: 'Tasks', href: '/work' },
    { id: 'appointments', label: 'Appointments', href: '/work/appointments' },
    { id: 'schedule', label: 'Schedule', href: '/work/schedule' },
  ],
  calls: [
    { id: 'calls', label: 'Call history', href: '/calls' },
    { id: 'numbers', label: 'Phone numbers', href: '/calls/numbers' },
    { id: 'callers', label: 'Registered callers', href: '/calls/callers' },
  ],
};

export const MOBILE_PRIMARY = [
  { id: 'overview', label: 'Home', icon: 'overview', href: '/overview', match: ['overview'] },
  { id: 'work', label: 'Work', icon: 'work', href: '/work', match: ['tasks', 'appointments', 'approvals', 'schedule'] },
  { id: 'calls', label: 'Calls', icon: 'calls', href: '/calls', match: ['calls', 'numbers', 'callers'] },
  { id: 'team', label: 'Team', icon: 'team', href: '/team', match: ['team', 'users'] },
];

export const MOBILE_MORE = [
  { id: 'agents', label: 'AI agents', href: '/agents' },
  { id: 'campaigns', label: 'Campaigns', href: '/campaigns' },
  { id: 'leads', label: 'Leads', href: '/leads' },
  { id: 'customers', label: 'Customers', href: '/customers' },
  { id: 'care', label: 'Care', href: '/care' },
  { id: 'invoicing', label: 'Billing', href: '/invoicing' },
  { id: 'test', label: 'Test', href: '/test' },
  { id: 'copilot', label: 'AI Coworker', href: '/copilot' },
  { id: 'reports', label: 'Reports', href: '/reports' },
  { id: 'faq', label: 'FAQ answers', href: '/faq' },
  { id: 'consent', label: 'Consent', href: '/consent' },
  { id: 'settings', label: 'Settings', href: '/settings' },
];

const PATH_ALIASES = {
  '': 'overview',
  dashboard: 'overview',
  work: 'tasks',
  'work/tasks': 'tasks',
  'work/appointments': 'appointments',
  'work/schedule': 'schedule',
  schedule: 'schedule',
  'calls/history': 'calls',
  'calls/numbers': 'numbers',
  'calls/callers': 'callers',
  callers: 'callers',
  'team/users': 'users',
  users: 'users',
  consent: 'consent',
  tech: 'tech',
  // /super-admin/... is only ever a brief flash before App.jsx redirects it to /internal/...
  // (see the isSuperAdminPath effect) - this single fallback covers that instant, nothing more.
  'super-admin': 'internal-overview',
  internal: 'internal-overview',
  'internal/login': 'internal-overview',
  'internal/overview': 'internal-overview',
  'internal/companies': 'internal-companies',
  'internal/users': 'internal-users',
  'internal/ai': 'internal-ai',
  'internal/calls': 'internal-calls',
  'internal/dispatch': 'internal-dispatch',
  'internal/campaigns': 'internal-campaigns',
  'internal/billing': 'internal-billing',
  'internal/integrations': 'internal-integrations',
  'internal/system-health': 'internal-system-health',
  'internal/audit-log': 'internal-audit-log',
  'internal/access': 'internal-access',
  'internal/account': 'internal-account',
};

/** Resolve a pathname (e.g. location.pathname) to a SECTIONS id. */
export function sectionIdFromPath(pathname = typeof location !== 'undefined' ? location.pathname : '/') {
  const path = String(pathname).replace(/^\/+|\/+$/g, '');
  if (PATH_ALIASES[path] !== undefined) return PATH_ALIASES[path];
  const first = path.split('/')[0];
  if (first === 'internal') return 'internal-not-found';
  return first || 'overview';
}

export function findSection(id) {
  return SECTIONS.find((s) => s.id === id) || SECTIONS[0];
}
