// SERVICE A page (Sama): view/edit profile + change password.
import { useEffect, useState } from 'react';
import { authApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Alert, ErrorAlert, Spinner, StatusBadge, formatDate } from '../components/ui';

export default function Profile() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ name: '', phone: '', faculty: '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [msg, setMsg] = useState({});

  useEffect(() => {
    authApi.me().then((p) => {
      setProfile(p);
      setForm({ name: p.name, phone: p.phone || '', faculty: p.faculty || '' });
    }).catch((error) => setMsg({ loadError: error }));
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setMsg({});
    try {
      const updated = await authApi.updateMe(form);
      setProfile({ ...profile, ...updated });
      await refresh();
      setMsg({ profileOk: 'Profile saved.' });
    } catch (error) { setMsg({ profileError: error }); }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setMsg({});
    try {
      await authApi.changePassword(pw);
      setPw({ currentPassword: '', newPassword: '' });
      setMsg({ pwOk: 'Password changed.' });
    } catch (error) { setMsg({ pwError: error }); }
  };

  if (msg.loadError) return <ErrorAlert error={msg.loadError} />;
  if (!profile) return <Spinner />;

  return (
    <div className="grid-2">
      <div className="card">
        <h1>My profile</h1>
        <p>{profile.email} · <StatusBadge status={profile.status} /> · {profile.role}</p>
        <p className="muted small">Member since {formatDate(profile.createdAt)} · {profile.stats.activeListings} active listings · {profile.stats.soldListings} sold</p>
        <form onSubmit={saveProfile}>
          <label>Name<input required minLength={2} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Phone<input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label>Faculty<input maxLength={80} value={form.faculty} onChange={(e) => setForm({ ...form, faculty: e.target.value })} /></label>
          <Alert type="success">{msg.profileOk}</Alert>
          <ErrorAlert error={msg.profileError} />
          <button type="submit">Save profile</button>
        </form>
      </div>
      <div className="card">
        <h2>Change password</h2>
        <form onSubmit={savePassword}>
          <label>Current password<input type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></label>
          <label>New password<input type="password" required minLength={8} maxLength={72} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></label>
          <Alert type="success">{msg.pwOk}</Alert>
          <ErrorAlert error={msg.pwError} />
          <button type="submit">Change password</button>
        </form>
      </div>
    </div>
  );
}
