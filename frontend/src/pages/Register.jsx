// SERVICE A page (Sama): registration with Turnstile bot check.
import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Alert, ErrorAlert } from '../components/ui';
import Turnstile from '../components/Turnstile';

export default function Register() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', phone: '', faculty: '' });
  const [turnstileToken, setTurnstileToken] = useState('');
  const [resetKey, setResetKey] = useState(0);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const onSubmit = async (event) => {
    event.preventDefault();
    setError(null);
    // Quick checks in the browser for fast feedback. The API checks everything again.
    if (form.password !== form.confirm) return setError({ message: 'The two passwords do not match.' });
    if (!turnstileToken) return setError({ message: 'Please wait for the "I am human" check to finish.' });

    setBusy(true);
    try {
      const { confirm, ...data } = form; // never send "confirm" to the API
      await register(data, turnstileToken);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
      setTurnstileToken('');
      setResetKey((k) => k + 1); // a Turnstile token can be used only once
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card narrow">
      <h1>Create your account</h1>
      <Alert type="info">Only university e-mail addresses can register.</Alert>
      <form onSubmit={onSubmit}>
        <label>Full name<input required minLength={2} maxLength={80} value={form.name} onChange={set('name')} /></label>
        <label>University e-mail<input type="email" required value={form.email} onChange={set('email')} /></label>
        <label>Password <span className="muted small">(8+ characters, a letter and a number)</span>
          <input type="password" required minLength={8} maxLength={72} value={form.password} onChange={set('password')} />
        </label>
        <label>Confirm password<input type="password" required value={form.confirm} onChange={set('confirm')} /></label>
        <label>Phone (optional)<input value={form.phone} onChange={set('phone')} /></label>
        <label>Faculty (optional)<input maxLength={80} value={form.faculty} onChange={set('faculty')} /></label>
        <Turnstile onToken={setTurnstileToken} resetKey={resetKey} />
        <ErrorAlert error={error} />
        <button type="submit" disabled={busy}>{busy ? 'Creating account...' : 'Register'}</button>
      </form>
      <p>Already registered? <Link to="/login">Log in</Link></p>
    </div>
  );
}
