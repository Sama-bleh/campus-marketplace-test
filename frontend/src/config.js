// The React version of Lab 5's js/config.js: ONE place that knows where the API is.
// Vite replaces import.meta.env.VITE_* at BUILD time:
//   npm run dev   -> values from .env.development  (http://localhost:3000)
//   npm run build -> values from .env.production   (the API Gateway address)
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000').replace(/\/+$/, '');
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '1x00000000000000000000AA';

export const CATEGORIES = [
  ['electronics', 'Electronics'], ['furniture', 'Furniture'], ['books', 'Books'], ['notes', 'Study notes'],
  ['calculators', 'Calculators'], ['clothing', 'Clothing'], ['other', 'Other'],
];
export const CONDITIONS = [
  ['new', 'New'], ['like_new', 'Like new'], ['good', 'Good'], ['fair', 'Fair'], ['poor', 'Poor'],
];
export const REPORT_REASONS = [
  ['scam', 'Scam / fraud'], ['prohibited', 'Prohibited item'], ['wrong_category', 'Wrong category'],
  ['offensive', 'Offensive content'], ['other', 'Other (explain)'],
];
export const label = (pairs, value) => (pairs.find(([v]) => v === value) || [value, value])[1];
