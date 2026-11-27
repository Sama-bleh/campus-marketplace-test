// SERVICE B page (Marvel): create a listing (/listings/new) or edit one (/listings/:id/edit).
//
// Photo upload flow (signed direct upload, see backend cloudinaryService.js):
//   1. POST /api/uploads/signatures            -> our API signs an upload with the SECRET key
//   2. POST https://api.cloudinary.com/...      -> the browser sends each file straight to Cloudinary
//   3. POST /api/listings { ..., images }       -> we send only { url, publicId }; the API verifies them
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { listingsApi, uploadImageToCloudinary } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { ErrorAlert, Spinner } from '../components/ui';
import { CATEGORIES, CONDITIONS } from '../config';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 5;

export default function ListingForm() {
  const { id } = useParams(); // undefined = create mode
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ title: '', description: '', price: '', category: 'electronics', condition: 'good' });
  const [existing, setExisting] = useState([]); // photos already on Cloudinary (edit mode)
  const [files, setFiles] = useState([]);       // new photos picked from the computer
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    if (!id) return;
    listingsApi.get(id).then((l) => {
      if (l.sellerId !== user.id) throw new Error('You can only edit your own listings.');
      setForm({ title: l.title, description: l.description, price: String(l.price), category: l.category, condition: l.condition });
      setExisting(l.images);
    }).catch(setError).finally(() => setLoading(false));
  }, [id, user.id]);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  // Validate the files in the browser first (fast feedback). The API re-checks via Cloudinary.
  const pickFiles = (e) => {
    setError(null);
    const picked = Array.from(e.target.files);
    const bad = picked.find((f) => !ALLOWED_TYPES.includes(f.type));
    const big = picked.find((f) => f.size > MAX_BYTES);
    if (bad) setError({ message: `"${bad.name}" is not a JPG, PNG or WEBP image.` });
    else if (big) setError({ message: `"${big.name}" is larger than 5 MB.` });
    else if (existing.length + files.length + picked.length > MAX_IMAGES) setError({ message: `At most ${MAX_IMAGES} photos.` });
    else setFiles([...files, ...picked]);
    e.target.value = '';
  };

  const onSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    if (existing.length + files.length === 0) return setError({ message: 'Add at least one photo.' });

    try {
      let uploaded = [];
      if (files.length > 0) {
        setStatus('Uploading photos...');
        const signature = await listingsApi.uploadSignature();
        uploaded = await Promise.all(files.map((file) => uploadImageToCloudinary(file, signature)));
      }
      setStatus('Saving listing...');
      const payload = { ...form, price: Number(form.price), images: [...existing, ...uploaded] };
      const saved = id ? await listingsApi.update(id, payload) : await listingsApi.create(payload);
      navigate(`/listings/${saved.id}`);
    } catch (err) {
      setError(err);
      setStatus('');
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="card narrow-wide">
      <h1>{id ? 'Edit listing' : 'Sell an item'}</h1>
      <form onSubmit={onSubmit}>
        <label>Title<input required minLength={3} maxLength={100} value={form.title} onChange={set('title')} /></label>
        <label>Description<textarea required minLength={10} maxLength={2000} rows={5} value={form.description} onChange={set('description')} /></label>
        <div className="grid-3">
          <label>Price (EGP, 0 = free)<input type="number" required min="0" max="1000000" step="0.01" value={form.price} onChange={set('price')} /></label>
          <label>Category<select value={form.category} onChange={set('category')}>{CATEGORIES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label>Condition<select value={form.condition} onChange={set('condition')}>{CONDITIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        </div>

        <label>Photos (1-{MAX_IMAGES}, JPG/PNG/WEBP, max 5 MB each)
          <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={pickFiles} />
        </label>
        <div className="thumbs">
          {existing.map((img) => (
            <div className="thumb-edit" key={img.publicId}>
              <img src={img.url} alt="" />
              <button type="button" onClick={() => setExisting(existing.filter((x) => x.publicId !== img.publicId))}>✕</button>
            </div>
          ))}
          {files.map((file, i) => (
            <div className="thumb-edit" key={`${file.name}-${i}`}>
              <img src={URL.createObjectURL(file)} alt="" />
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
        </div>

        <ErrorAlert error={error} />
        {status && <p className="muted">{status}</p>}
        <button type="submit" disabled={Boolean(status)}>{id ? 'Save changes' : 'Publish listing'}</button>
      </form>
    </div>
  );
}
