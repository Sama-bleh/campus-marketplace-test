// Listing details page. This page is where the services MEET:
//   - Service B shows the listing and the owner's actions (edit / mark sold / delete)
//   - Service C lets other students send a purchase request or report the listing
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { listingsApi, reportsApi, requestsApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate, formatPrice } from '../components/ui';
import { CATEGORIES, CONDITIONS, REPORT_REASONS, label } from '../config';

export default function ListingDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [photo, setPhoto] = useState(0);
  const [message, setMessage] = useState('Hi! Is this still available?');
  const [report, setReport] = useState({ open: false, reason: 'scam', note: '' });
  const [feedback, setFeedback] = useState({});

  const load = useCallback(async () => {
    try { setListing(await listingsApi.get(id)); } catch (err) { setLoadError(err); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (loadError) return <ErrorAlert error={loadError} />;
  if (!listing) return <Spinner />;

  const isOwner = listing.sellerId === user.id;

  const run = async (action, successText) => {
    setFeedback({});
    try {
      const result = await action();
      if (successText) setFeedback({ ok: typeof successText === 'function' ? successText(result) : successText });
      return result;
    } catch (err) { setFeedback({ error: err }); return null; }
  };

  const sendRequest = async (e) => {
    e.preventDefault();
    const created = await run(() => requestsApi.create(listing.id, message.trim()));
    if (created) navigate(`/requests/${created.id}`); // go straight to the conversation
  };

  const sendReport = async (e) => {
    e.preventDefault();
    const result = await run(() => reportsApi.create(listing.id, report.reason, report.note.trim() || undefined),
      (r) => (r.autoHidden ? 'Thank you. Several students reported this listing, so it is now hidden until an admin reviews it.'
        : 'Thank you. An administrator will review your report.'));
    if (result) setReport({ open: false, reason: 'scam', note: '' });
  };

  const markSold = async () => {
    if (!window.confirm('Mark this item as sold? This cannot be undone.')) return;
    if (await run(() => listingsApi.markSold(listing.id), 'Marked as sold. 🎉')) load();
  };

  const remove = async () => {
    if (!window.confirm('Delete this listing and its photos permanently?')) return;
    setFeedback({});
    try {
      await listingsApi.remove(listing.id); // 204 No Content on success
      navigate('/my-listings');
    } catch (err) { setFeedback({ error: err }); }
  };

  return (
    <div className="grid-2">
      <div className="card">
        <div className="gallery-main">
          {listing.images[photo] ? <img src={listing.images[photo].url} alt={listing.title} /> : <span className="muted">No photo</span>}
        </div>
        <div className="thumbs">
          {listing.images.map((img, i) => (
            <button type="button" key={img.publicId} className={i === photo ? 'thumb active' : 'thumb'} onClick={() => setPhoto(i)}>
              <img src={img.url} alt="" />
            </button>
          ))}
        </div>
      </div>

      <div>
        <div className="card">
          <div className="row-between"><h1>{listing.title}</h1><StatusBadge status={listing.status} /></div>
          <p className="price">{formatPrice(listing.price)}</p>
          <p className="muted">{label(CATEGORIES, listing.category)} · {label(CONDITIONS, listing.condition)} · posted {formatDate(listing.createdAt)}</p>
          <p className="pre-wrap">{listing.description}</p>
          <p className="muted small">Seller: <strong>{listing.seller.name}</strong>{listing.seller.faculty && ` · ${listing.seller.faculty}`}</p>
          {listing.status === 'hidden' && <Alert type="error">This listing is hidden by moderation ({listing.hiddenReason}). Other students cannot see it.</Alert>}
        </div>

        <Alert type="success">{feedback.ok}</Alert>
        <ErrorAlert error={feedback.error} />

        {isOwner ? (
          <div className="card">
            <h2>Manage your listing</h2>
            {listing.activeRequest && (
              <p>Active request: <StatusBadge status={listing.activeRequest.status} /> <Link to={`/requests/${listing.activeRequest.id}`}>Open conversation</Link></p>
            )}
            <div className="actions">
              {listing.status === 'available' && <Link className="button" to={`/listings/${listing.id}/edit`}>Edit</Link>}
              {['available', 'reserved'].includes(listing.status) && <button type="button" onClick={markSold}>Mark as sold</button>}
              {['available', 'sold'].includes(listing.status) && <button type="button" className="danger" onClick={remove}>Delete</button>}
            </div>
          </div>
        ) : (
          <>
            {listing.status === 'available' && (
              <form className="card" onSubmit={sendRequest}>
                <h2>Interested?</h2>
                <p className="muted small">Sending a request reserves the item for you while you talk to the seller.</p>
                <textarea required maxLength={1000} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
                <button type="submit">Send request</button>
              </form>
            )}
            {listing.status === 'reserved' && <Alert type="info">This item is reserved by another buyer.</Alert>}
            <div className="card">
              {!report.open ? (
                <button type="button" className="link-button danger-text" onClick={() => setReport({ ...report, open: true })}>Report this listing</button>
              ) : (
                <form onSubmit={sendReport}>
                  <h3>Report listing</h3>
                  <select value={report.reason} onChange={(e) => setReport({ ...report, reason: e.target.value })}>
                    {REPORT_REASONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                  <textarea placeholder={report.reason === 'other' ? 'Explain the problem (required)' : 'Extra details (optional)'}
                    maxLength={500} rows={2} value={report.note} onChange={(e) => setReport({ ...report, note: e.target.value })} />
                  <div className="actions">
                    <button type="submit" className="danger">Submit report</button>
                    <button type="button" className="secondary" onClick={() => setReport({ ...report, open: false })}>Cancel</button>
                  </div>
                </form>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
