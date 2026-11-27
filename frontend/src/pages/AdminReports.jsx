// SERVICE A page (Sama): admin dashboard + moderation queue.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminApi } from '../api/client';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate } from '../components/ui';
import { REPORT_REASONS, label } from '../config';

const ACTIONS = [
  ['dismiss', 'Dismiss report'], ['hide', 'Hide listing'], ['remove', 'Remove listing'], ['suspend', 'Suspend seller'],
];

export default function AdminReports() {
  const [status, setStatus] = useState('open');
  const [reports, setReports] = useState(null);
  const [stats, setStats] = useState(null);
  const [notes, setNotes] = useState({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [list, s] = await Promise.all([adminApi.reports(status), adminApi.stats()]);
      setReports(list);
      setStats(s);
    } catch (err) { setError(err); }
  }, [status]);

  useEffect(() => { load(); }, [load]);

  const review = async (report, action) => {
    if (['remove', 'suspend'].includes(action) &&
        !window.confirm(`Are you sure you want to ${action === 'remove' ? 'remove this listing' : `suspend ${report.listing.sellerName}`}?`)) return;
    setMessage(''); setError(null);
    try {
      const result = await adminApi.reviewReport(report.id, action, notes[report.id]);
      const extra = result.listingRestored ? ' The listing is visible again.'
        : result.suspension ? ` ${result.suspension.hiddenListings} listing(s) hidden, ${result.suspension.cancelledRequests} request(s) cancelled.`
          : result.closedReports ? ` ${result.closedReports} report(s) closed.` : '';
      setMessage(`Done: ${label(ACTIONS, action)}.${extra}`);
      await load();
    } catch (err) { setError(err); }
  };

  return (
    <div>
      <h1>Moderation</h1>
      {stats && (
        <div className="stats">
          {[['Open reports', stats.openReports], ['Users', stats.users], ['Suspended', stats.suspendedUsers],
            ['Available', stats.availableListings], ['Reserved', stats.reservedListings], ['Sold', stats.soldListings],
            ['Hidden', stats.hiddenListings], ['Active requests', stats.activeRequests]].map(([name, value]) => (
            <div className="stat" key={name}><strong>{value}</strong><span>{name}</span></div>
          ))}
        </div>
      )}
      <div className="tabs">
        {['open', 'actioned', 'dismissed'].map((s) => (
          <button key={s} type="button" className={s === status ? 'tab active' : 'tab'} onClick={() => setStatus(s)}>{s}</button>
        ))}
      </div>
      <Alert type="success">{message}</Alert>
      <ErrorAlert error={error} />
      {!reports ? <Spinner /> : reports.length === 0 ? <p className="muted">No {status} reports. 🎉</p> : (
        reports.map((report) => (
          <div className="card" key={report.id}>
            <div className="row-between">
              <h3><Link to={`/listings/${report.listingId}`}>{report.listing.title}</Link> <StatusBadge status={report.listing.status} /></h3>
              <span className="muted small">{formatDate(report.createdAt)}</span>
            </div>
            <p><strong>{label(REPORT_REASONS, report.reason)}</strong>{report.note && <> — “{report.note}”</>}</p>
            <p className="muted small">
              Reported by {report.reporterName} · Seller: {report.listing.sellerName} <StatusBadge status={report.listing.sellerStatus} />
              {report.listing.openReportCount > 1 && <> · <strong>{report.listing.openReportCount} open reports on this listing</strong></>}
            </p>
            {report.status === 'open' ? (
              <>
                <input placeholder="Admin note (optional)" maxLength={500} value={notes[report.id] || ''}
                  onChange={(e) => setNotes({ ...notes, [report.id]: e.target.value })} />
                <div className="actions">
                  {ACTIONS.map(([action, text]) => (
                    <button key={action} type="button" className={action === 'dismiss' ? 'secondary' : action === 'hide' ? '' : 'danger'}
                      onClick={() => review(report, action)}>{text}</button>
                  ))}
                </div>
              </>
            ) : (
              <p className="small">Decision: <strong>{report.action}</strong>{report.adminNote && <> — {report.adminNote}</>} · {formatDate(report.reviewedAt)}</p>
            )}
          </div>
        ))
      )}
    </div>
  );
}
