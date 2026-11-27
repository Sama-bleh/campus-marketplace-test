// The app shell: navigation bar + one route per page.
// All three services live in ONE app with shared navigation (not 3 mini-apps).
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ProtectedRoute } from './components/ui';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import AdminReports from './pages/AdminReports';
import AdminUsers from './pages/AdminUsers';
import Browse from './pages/Browse';
import ListingDetails from './pages/ListingDetails';
import ListingForm from './pages/ListingForm';
import MyListings from './pages/MyListings';
import MyRequests from './pages/MyRequests';
import RequestThread from './pages/RequestThread';

function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  return (
    <header className="navbar">
      <NavLink to="/" className="brand">Campus Marketplace</NavLink>
      {user && (
        <nav>
          <NavLink to="/" end>Browse</NavLink>
          <NavLink to="/listings/new">Sell</NavLink>
          <NavLink to="/my-listings">My listings</NavLink>
          <NavLink to="/requests">Requests</NavLink>
          {user.role === 'admin' && <NavLink to="/admin/reports">Moderation</NavLink>}
          {user.role === 'admin' && <NavLink to="/admin/users">Users</NavLink>}
          <NavLink to="/profile">{user.name.split(' ')[0]}</NavLink>
          <button type="button" className="link-button" onClick={() => { logout(); navigate('/login'); }}>Log out</button>
        </nav>
      )}
    </header>
  );
}

export default function App() {
  return (
    <>
      <Navbar />
      <main className="container">
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/" element={<ProtectedRoute><Browse /></ProtectedRoute>} />
          <Route path="/listings/new" element={<ProtectedRoute><ListingForm /></ProtectedRoute>} />
          <Route path="/listings/:id" element={<ProtectedRoute><ListingDetails /></ProtectedRoute>} />
          <Route path="/listings/:id/edit" element={<ProtectedRoute><ListingForm /></ProtectedRoute>} />
          <Route path="/my-listings" element={<ProtectedRoute><MyListings /></ProtectedRoute>} />
          <Route path="/requests" element={<ProtectedRoute><MyRequests /></ProtectedRoute>} />
          <Route path="/requests/:id" element={<ProtectedRoute><RequestThread /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
          <Route path="/admin/reports" element={<ProtectedRoute role="admin"><AdminReports /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute role="admin"><AdminUsers /></ProtectedRoute>} />
          <Route path="*" element={<div className="card"><h2>Page not found</h2></div>} />
        </Routes>
      </main>
    </>
  );
}
