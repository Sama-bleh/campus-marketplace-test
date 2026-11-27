// SERVICE C page (Mostafa): requests I sent (as buyer) and received (as seller).
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { requestsApi } from '../api/client';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate, formatPrice } from '../components/ui';

export default function MyRequests() {
  const [type, setType] = useState('received');
  const [requests, setRequests] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setRequests(null);
    try { setRequests(await requestsApi.list(type)); } catch (err) { setError(err); }
  }, [type]);
  useEffect(() => { load(); }, [load]);

  const act = async (request, status) => {
    if (status !== 'accepted' && !window.confirm(`Are you sure? The item will become available again.`)) return;
    setMessage(''); setError(null);
    try {
      await requestsApi.setStatus(request.id, status);
      setMessage(`Request ${status}.`);
      load();
    } catch (err) { setError(err); }
  };

  return (
    <div>
      <h1>My requests</h1>
      <div className="tabs">
        <button type="button" className={type === 'received' ? 'tab active' : 'tab'} onClick={() => setType('received')}>Received (I sell)</button>
        <button type="button" className={type === 'sent' ? 'tab active' : 'tab'} onClick={() => setType('sent')}>Sent (I buy)</button>
      </div>
      <Alert type="success">{message}</Alert>
      <ErrorAlert error={error} />
      {!requests ? <Spinner /> : requests.length === 0 ? <p className="muted">No requests yet.</p> : (
        requests.map((r) => (
          <div className="card request-row" key={r.id}>
            {r.listing.image && <img src={r.listing.image} alt="" className="mini" />}
            <div className="grow">
              <strong>{r.listing.title}</strong> · {formatPrice(r.listing.price)} <StatusBadge status={r.status} />
              <p className="muted small">
                {type === 'sent' ? `Seller: ${r.seller.name}` : `Buyer: ${r.buyer.name}`} · updated {formatDate(r.updatedAt)}
              </p>
            </div>
            <div className="actions">
              <Link className="button secondary" to={`/requests/${r.id}`}>Messages</Link>
              {type === 'received' && r.status === 'pending' && (
                <>
                  <button type="button" onClick={() => act(r, 'accepted')}>Accept</button>
                  <button type="button" className="danger" onClick={() => act(r, 'declined')}>Decline</button>
                </>
              )}
              {type === 'sent' && ['pending', 'accepted'].includes(r.status) && (
                <button type="button" className="danger" onClick={() => act(r, 'cancelled')}>Cancel</button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
