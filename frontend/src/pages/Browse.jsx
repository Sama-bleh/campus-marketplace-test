// SERVICE B page (Marvel): browse, search, filter, sort, paginate.
import { useCallback, useEffect, useState } from 'react';
import { listingsApi } from '../api/client';
import ListingCard from '../components/ListingCard';
import { ErrorAlert, Spinner } from '../components/ui';
import { CATEGORIES, CONDITIONS } from '../config';

const EMPTY = { q: '', category: '', condition: '', minPrice: '', maxPrice: '', sort: 'newest' };

export default function Browse() {
  const [filters, setFilters] = useState(EMPTY);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  // Every search = GET /api/listings?q=...&category=...  (the API does the filtering in SQL)
  const load = useCallback(async (f, page = 1) => {
    setLoading(true);
    setError(null);
    try {
      setResult(await listingsApi.search({ ...f, page, limit: 12 }));
    } catch (err) { setError(err); } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(EMPTY); }, [load]);
  const set = (field) => (e) => setFilters({ ...filters, [field]: e.target.value });

  return (
    <div>
      <h1>Browse listings</h1>
      <form className="filters" onSubmit={(e) => { e.preventDefault(); load(filters); }}>
        <input placeholder="Search e.g. calculator, desk, notes..." maxLength={100} value={filters.q} onChange={set('q')} />
        <select value={filters.category} onChange={set('category')}>
          <option value="">All categories</option>
          {CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select value={filters.condition} onChange={set('condition')}>
          <option value="">Any condition</option>
          {CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="number" min="0" step="any" placeholder="Min price" value={filters.minPrice} onChange={set('minPrice')} />
        <input type="number" min="0" step="any" placeholder="Max price" value={filters.maxPrice} onChange={set('maxPrice')} />
        <select value={filters.sort} onChange={set('sort')}>
          <option value="newest">Newest</option><option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option><option value="oldest">Oldest</option>
        </select>
        <button type="submit">Search</button>
        <button type="button" className="secondary" onClick={() => { setFilters(EMPTY); load(EMPTY); }}>Clear</button>
      </form>

      <ErrorAlert error={error} />
      {loading && <Spinner />}
      {result && !loading && (
        <>
          <p className="muted">{result.total} listing(s) found</p>
          <div className="listing-grid">
            {result.items.map((listing) => <ListingCard key={listing.id} listing={listing} />)}
          </div>
          {result.totalPages > 1 && (
            <div className="pagination">
              <button type="button" disabled={result.page <= 1} onClick={() => load(filters, result.page - 1)}>Previous</button>
              <span>Page {result.page} of {result.totalPages}</span>
              <button type="button" disabled={result.page >= result.totalPages} onClick={() => load(filters, result.page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
