// SERVICE C page (Mostafa): one request + its message thread.
//
// Why "polling" (asking every 5 seconds) instead of WebSockets?
// Lambda functions only live for one request, so they cannot keep a socket open.
// Polling a tiny GET is simple and works on any serverless platform.
// (Upgrade path for the report: API Gateway WebSocket APIs.)
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { requestsApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate, formatPrice } from '../components/ui';

const POLL_MS = 5000;

export default function RequestThread() {
  const { id } = useParams();
  const { user } = useAuth();
  const [request, setRequest] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const bottom = useRef(null);

  const load = useCallback(async () => {
    try {
      const [r, m] = await Promise.all([requestsApi.get(id), requestsApi.messages(id)]);
      setRequest(r);
      setMessages(m);
    } catch (err) { setError(err); }
  }, [id]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer); // stop polling when leaving the page
  }, [load]);

  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length]);

  if (!request) return error ? <ErrorAlert error={error} /> : <Spinner />;

  const isSeller = request.sellerId === user.id;
  const open = ['pending', 'accepted'].includes(request.status);

  const send = async (e) => {
    e.preventDefault();
    setError(null);
    try {
      const msg = await requestsApi.sendMessage(id, text.trim());
      setMessages([...messages, msg]);
      setText('');
    } catch (err) { setError(err); }
  };

  const setStatus = async (status) => {
    setError(null); setInfo('');
    try {
      setRequest(await requestsApi.setStatus(id, status));
      setInfo(`Request ${status}.`);
    } catch (err) { setError(err); }
  };

  return (
    <div className="card narrow-wide">
      <div className="row-between">
        <h1><Link to={`/listings/${request.listingId}`}>{request.listing.title}</Link></h1>
        <StatusBadge status={request.status} />
      </div>
      <p className="muted">
        {formatPrice(request.listing.price)} · {isSeller ? `Buyer: ${request.buyer.name}` : `Seller: ${request.seller.name}`}
      </p>
      <div className="actions">
        {isSeller && request.status === 'pending' && (
          <><button type="button" onClick={() => setStatus('accepted')}>Accept</button>
            <button type="button" className="danger" onClick={() => setStatus('declined')}>Decline</button></>
        )}
        {!isSeller && open && <button type="button" className="danger" onClick={() => setStatus('cancelled')}>Cancel request</button>}
        {isSeller && request.status === 'accepted' && (
          <Link className="button" to={`/listings/${request.listingId}`}>Go to listing to mark as sold</Link>
        )}
      </div>
      <Alert type="success">{info}</Alert>

      <div className="thread">
        {messages.map((m) => (
          <div key={m.id} className={m.senderId === user.id ? 'bubble mine' : 'bubble'}>
            <div className="small muted">{m.senderName} · {formatDate(m.createdAt)}</div>
            <div className="pre-wrap">{m.body}</div>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <ErrorAlert error={error} />
      {open ? (
        <form className="send-row" onSubmit={send}>
          <input required maxLength={1000} placeholder="Write a message (price, place, time to meet...)" value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">Send</button>
        </form>
      ) : <Alert type="info">This conversation is closed because the request is {request.status}.</Alert>}
    </div>
  );
}
