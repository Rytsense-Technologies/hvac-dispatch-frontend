// Shown inside the internal console's own chrome when a /internal/... address matches no section.
import AdminTopBar from './adminTopBar.jsx';

export default function InternalNotFound() {
  return (
    <div className="admin-overview-container">
      <AdminTopBar crumb="Not found" />
      <div className="admin-header-area">
        <h1 className="admin-title">Page not found</h1>
        <p className="admin-subtitle">There's no internal console page at this address.</p>
      </div>
    </div>
  );
}
