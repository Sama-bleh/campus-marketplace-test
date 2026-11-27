// =====================================================================
// THE BRIDGE BETWEEN FRONTEND AND BACKEND.
// Every screen calls these functions; NO component calls fetch() directly.
// It is Lab 5's apiRequest() helper, plus:
//   - it adds "Authorization: Bearer <JWT>" automatically,
//   - it turns the API's error JSON into an ApiError with code + message + field details,
//   - on 401 it tells the app to log out (token expired or invalid).
// =====================================================================
import { API_BASE_URL } from '../config';

const TOKEN_KEY = 'cm_token';

// The JWT is kept in localStorage so a page refresh keeps you logged in.
// Trade-off (say it in the report): any script running on the page could read it,
// so we never render user text as HTML (React escapes it) to prevent XSS.
export const tokenStore = {
  get: () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set: (token) => { try { localStorage.setItem(TOKEN_KEY, token); } catch { /* private mode */ } },
  clear: () => { try { localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details; // { fieldName: 'what is wrong' } for 400 validation errors
  }
}

export async function apiRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const finalHeaders = { ...headers };
  const token = tokenStore.get();
  if (token) finalHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) finalHeaders['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers: finalHeaders,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    // fetch() only throws when NO answer came back (server down, wrong URL, CORS blocked).
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }

  if (response.status === 204) return null; // No Content (e.g. after DELETE)

  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    if (response.status === 401 && token) window.dispatchEvent(new Event('auth:expired'));
    throw new ApiError(
      response.status,
      data?.error?.code,
      data?.error?.message || data?.message || `Request failed (${response.status})`,
      data?.error?.details,
    );
  }
  return data;
}

// Builds "?q=lamp&category=furniture" and skips empty values.
const qs = (params) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  });
  const text = search.toString();
  return text ? `?${text}` : '';
};

// ---- Service A: Accounts and Moderation ----
export const authApi = {
  register: (data, turnstileToken) =>
    apiRequest('/api/auth/register', { method: 'POST', body: data, headers: { 'X-Turnstile-Token': turnstileToken } }),
  login: (data) => apiRequest('/api/auth/login', { method: 'POST', body: data }),
  me: () => apiRequest('/api/users/me'),
  updateMe: (changes) => apiRequest('/api/users/me', { method: 'PATCH', body: changes }),
  changePassword: (data) => apiRequest('/api/users/me/password', { method: 'PATCH', body: data }),
};

export const adminApi = {
  stats: () => apiRequest('/api/admin/stats'),
  reports: (status = 'open') => apiRequest(`/api/admin/reports${qs({ status })}`),
  reviewReport: (id, action, note) => apiRequest(`/api/admin/reports/${id}`, { method: 'PATCH', body: { action, note } }),
  users: (params) => apiRequest(`/api/admin/users${qs(params)}`),
  setUserStatus: (id, status, reason) =>
    apiRequest(`/api/admin/users/${id}/status`, { method: 'PATCH', body: { status, reason } }),
};

// ---- Service B: Listings and Search ----
export const listingsApi = {
  search: (filters) => apiRequest(`/api/listings${qs(filters)}`),
  mine: () => apiRequest('/api/listings/mine'),
  get: (id) => apiRequest(`/api/listings/${id}`),
  create: (data) => apiRequest('/api/listings', { method: 'POST', body: data }),
  update: (id, data) => apiRequest(`/api/listings/${id}`, { method: 'PUT', body: data }),
  markSold: (id) => apiRequest(`/api/listings/${id}/status`, { method: 'PATCH', body: { status: 'sold' } }),
  remove: (id) => apiRequest(`/api/listings/${id}`, { method: 'DELETE' }),
  uploadSignature: () => apiRequest('/api/uploads/signatures', { method: 'POST' }),
};

// Uploads ONE photo straight to Cloudinary with the signature our API created.
// Returns { url, publicId } which we then send to POST /api/listings.
export async function uploadImageToCloudinary(file, sig) {
  const form = new FormData();
  form.append('file', file);
  form.append('api_key', sig.apiKey);
  form.append('timestamp', String(sig.timestamp));
  form.append('signature', sig.signature);
  form.append('folder', sig.folder);
  form.append('allowed_formats', sig.allowedFormats);

  let response;
  try {
    response = await fetch(`https://api.cloudinary.com/v1_1/${sig.cloudName}/image/upload`, { method: 'POST', body: form });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the image service.');
  }
  const data = await response.json();
  if (!response.ok) throw new ApiError(response.status, 'UPLOAD_FAILED', data?.error?.message || 'Photo upload failed.');
  return { url: data.secure_url, publicId: data.public_id };
}

// ---- Service C: Requests, Messaging and Reports ----
export const requestsApi = {
  create: (listingId, message) => apiRequest('/api/requests', { method: 'POST', body: { listingId, message } }),
  list: (type, status) => apiRequest(`/api/requests${qs({ type, status })}`),
  get: (id) => apiRequest(`/api/requests/${id}`),
  setStatus: (id, status) => apiRequest(`/api/requests/${id}/status`, { method: 'PATCH', body: { status } }),
  messages: (id) => apiRequest(`/api/requests/${id}/messages`),
  sendMessage: (id, body) => apiRequest(`/api/requests/${id}/messages`, { method: 'POST', body: { body } }),
};

export const reportsApi = {
  create: (listingId, reason, note) => apiRequest('/api/reports', { method: 'POST', body: { listingId, reason, note } }),
};
