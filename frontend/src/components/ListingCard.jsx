import { Link } from 'react-router-dom';
import { StatusBadge, formatPrice } from './ui';
import { CATEGORIES, CONDITIONS, label } from '../config';

export default function ListingCard({ listing }) {
  const image = listing.images?.[0]?.url;
  return (
    <Link to={`/listings/${listing.id}`} className="listing-card">
      <div className="listing-image">
        {image ? <img src={image} alt={listing.title} loading="lazy" /> : <span className="muted">No photo</span>}
      </div>
      <div className="listing-body">
        <div className="row-between">
          <strong>{formatPrice(listing.price)}</strong>
          {listing.status !== 'available' && <StatusBadge status={listing.status} />}
        </div>
        {/* React escapes text automatically: a title like <script> is shown, never run (XSS safe) */}
        <h3>{listing.title}</h3>
        <p className="muted small">
          {label(CATEGORIES, listing.category)} · {label(CONDITIONS, listing.condition)}
          {listing.seller && <> · {listing.seller.name}</>}
        </p>
      </div>
    </Link>
  );
}
