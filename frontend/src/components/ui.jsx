// Small reusable UI pieces used on every page.
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

// Confirmation / error / info message box (the requirements ask for clear messages).
export function Alert({ type = 'info', children }) {
  if (!children) return null;
  return <div className={`alert alert-${type}`} role={type === 'error' ? 'alert' : 'status'}>{children}</div>;
}

// Shows the API error message plus each field problem (from 400 VALIDATION_ERROR details).
export function ErrorAlert({ error }) {
  if (!error) return null;
  const details = error.details && typeof error.details === 'object' ? Object.values(error.details) : [];
  return (
    <Alert type="error">
      {error.message}
      {details.length > 0 && <ul>{details.map((d) => <li key={d}>{d}</li>)}</ul>}
    </Alert>
  );
}

export function Spinner({ text = 'Loading...' }) {
  return <p className="muted">{text}</p>;
}

const STATUS_COLORS = {
  available: 'green', reserved: 'amber', sold: 'grey', hidden: 'red', removed: 'red',
  pending: 'amber', accepted: 'green', declined: 'red', cancelled: 'grey', completed: 'blue',
  open: 'amber', actioned: 'green', dismissed: 'grey', active: 'green', suspended: 'red',
};
export function StatusBadge({ status }) {
  return <span className={`badge badge-${STATUS_COLORS[status] || 'grey'}`}>{status}</span>;
}

export const formatPrice = (price) => (Number(price) === 0 ? 'Free' : `EGP ${Number(price).toLocaleString()}`);
export const formatDate = (iso) => new Date(iso).toLocaleString();

// Wraps pages that need a login (and optionally a role).
// NOTE: this is only for a nice user experience. The REAL protection is on the
// API (requireAuth / requireRole) - a user can always skip the frontend.
export function ProtectedRoute({ children, role }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) {
    return <div className="card"><h2>403 - Not allowed</h2><p>This page is for administrators only.</p><Link to="/">Back</Link></div>;
  }
  return children;
}
