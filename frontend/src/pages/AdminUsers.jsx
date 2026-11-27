// SERVICE A page (Sama): search users, suspend / reactivate.
import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate } from '../components/ui';

export default function AdminUsers() {
  const { user: me } = useAuth();
  const [filters, setFilters] = useState({ q: '', status: '' });
  const [users, setUsers] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  const load = useCallback(async (f) => {
    setError(null);
    try { setUsers(await adminApi.users(f)); } catch (err) { setError(err); }
  }, []);

  useEffect(() => { load({}); }, [load]);

  const changeStatus = async (u) => {
    setMessage(''); setError(null);
    let reason;
    if (u.status === 'active') {
      reason = window.prompt(`Why are you suspending ${u.name}? (5-300 characters)`);
      if (reason === null) return; // admin pressed Cancel
    }
    try {
      const result = await adminApi.setUserStatus(u.id, u.status === 'active' ? 'suspended' : 'active', reason);
      setMessage(u.status === 'active'
        ? `${u.name} suspended: ${result.hiddenListings} listing(s) hidden, ${result.cancelledRequests} request(s) cancelled.`
        : `${u.name} reactivated: ${result.restoredListings} listing(s) visible again.`);
      await load(filters);
    } catch (err) { setError(err); }
  };

  return (
    <div>
      <h1>Users</h1>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); load(filters); }}>
        <input placeholder="Search name or e-mail" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })} />
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })}>
          <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
        </select>
        <button type="submit">Search</button>
      </form>
      <Alert type="success">{message}</Alert>
      <ErrorAlert error={error} />
      {!users ? <Spinner /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>E-mail</th><th>Role</th><th>Status</th><th>Listings</th><th>Upheld reports</th><th>Joined</th><th /></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td><td>{u.email}</td><td>{u.role}</td>
                  <td><StatusBadge status={u.status} />{u.suspendedReason && <div className="muted small">{u.suspendedReason}</div>}</td>
                  <td>{u.listingCount}</td><td>{u.upheldReports}</td><td>{formatDate(u.createdAt)}</td>
                  <td>
                    {u.role !== 'admin' && u.id !== me.id && (
                      <button type="button" className={u.status === 'active' ? 'danger' : ''} onClick={() => changeStatus(u)}>
                        {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
