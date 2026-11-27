// SERVICE B page (Marvel): the seller's own listings.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listingsApi } from '../api/client';
import { ErrorAlert, Spinner, StatusBadge, formatDate, formatPrice } from '../components/ui';

export default function MyListings() {
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => { listingsApi.mine().then(setListings).catch(setError); }, []);

  if (error) return <ErrorAlert error={error} />;
  if (!listings) return <Spinner />;

  return (
    <div>
      <div className="row-between">
        <h1>My listings</h1>
        <Link className="button" to="/listings/new">+ New listing</Link>
      </div>
      {listings.length === 0 ? <p className="muted">You have not listed anything yet.</p> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Item</th><th>Price</th><th>Status</th><th>Requests</th><th>Posted</th></tr></thead>
            <tbody>
              {listings.map((l) => (
                <tr key={l.id}>
                  <td><Link to={`/listings/${l.id}`}>{l.title}</Link></td>
                  <td>{formatPrice(l.price)}</td>
                  <td><StatusBadge status={l.status} /></td>
                  <td>{l.requestCount}</td>
                  <td>{formatDate(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
