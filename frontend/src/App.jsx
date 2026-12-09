import React, { createContext, useContext, useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import api from './api';

const AuthContext = createContext(null);
const useAuth = () => useContext(AuthContext);

function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('slotly_user')); } catch { return null; }
  });
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('slotly_token')));
  useEffect(() => {
    if (!localStorage.getItem('slotly_token')) { setLoading(false); return; }
    api.get('/auth/me').then(r => {
      setUser(r.data.user); localStorage.setItem('slotly_user', JSON.stringify(r.data.user));
    }).catch(() => {
      localStorage.removeItem('slotly_token'); localStorage.removeItem('slotly_user'); setUser(null);
    }).finally(() => setLoading(false));
  }, []);
  const login = (data) => {
    localStorage.setItem('slotly_token', data.token);
    localStorage.setItem('slotly_user', JSON.stringify(data.user));
    setUser(data.user);
  };
  const logout = () => {
    localStorage.removeItem('slotly_token'); localStorage.removeItem('slotly_user'); setUser(null);
  };
  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

function Guard({ children, role }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="loading">Loading your workspace…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/dashboard" replace />;
  return children;
}

function Shell({ children }) {
  const { user, logout } = useAuth();
  return <div className="app-shell">
    <header className="topbar">
      <Link className="brand" to="/dashboard"><span className="brand-mark">S</span><span>slotly<small>BOOKING MANAGEMENT</small></span></Link>
      {user && <nav><Link to="/dashboard">Dashboard</Link>{user.role === 'USER' && <Link to="/history">My bookings</Link>}{user.role === 'MANAGER' && <Link to="/manager">Manage slots</Link>}<span className="user-chip">{user.name} · {user.role}</span><button className="btn btn-quiet btn-small" onClick={logout}>Sign out</button></nav>}
    </header>
    <main className="main-content">{children}</main>
    <footer>Slotly <span>·</span> Slot Booking Management System</footer>
  </div>;
}

function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/dashboard" replace />;
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const { data } = await api.post(`/auth/${isRegister ? 'register' : 'login'}`, form);
      login(data); navigate('/dashboard');
    } catch (err) { setError(err.response?.data?.message || 'Unable to connect to the server.'); }
    finally { setBusy(false); }
  }
  return <div className="auth-layout">
    <section className="auth-aside"><div className="eyebrow">SIMPLE. SMART. SCHEDULED.</div><h1>Your time,<br/><em>well managed.</em></h1><p>A clear, reliable way to find an open slot and book it without the back-and-forth.</p><div className="aside-note"><span>01</span> Real-time availability <span>02</span> Secure booking</div></section>
    <section className="auth-card"><div className="eyebrow">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</div><h2>{isRegister ? 'Create your account' : 'Sign in to Slotly'}</h2><p className="muted">{isRegister ? 'Join to discover and reserve available slots.' : 'Enter your details to continue.'}</p>
      <form onSubmit={submit}>
        {isRegister && <label>Full name<input name="name" value={form.name} onChange={change} placeholder="Your name" required /></label>}
        <label>Email address<input type="email" name="email" value={form.email} onChange={change} placeholder="you@example.com" required /></label>
        <label>Password<input type="password" name="password" value={form.password} onChange={change} placeholder="At least 8 characters" minLength="8" required /></label>
        {error && <div className="alert">{error}</div>}
        <button className="btn btn-primary btn-wide" disabled={busy}>{busy ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'} <span>→</span></button>
      </form>
      <p className="auth-switch">{isRegister ? 'Already registered?' : 'New to Slotly?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link></p>
      {!isRegister && <p className="tiny muted">Manager access is provided by your system administrator.</p>}
    </section>
  </div>;
}

function Dashboard() {
  const { user } = useAuth();
  return user.role === 'MANAGER' ? <ManagerDashboard /> : <UserDashboard />;
}

function UserDashboard() {
  const [slots, setSlots] = useState([]);
  const [date, setDate] = useState('');
  const [resource, setResource] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null);
  async function load() {
    try { const { data } = await api.get('/slots', { params: { date: date || undefined, resource: resource || undefined } }); setSlots(data.slots); }
    catch (e) { setError(e.response?.data?.message || 'Could not load slots.'); }
  }
  useEffect(() => { load(); }, [date, resource]);
  async function book(id) {
    setBusy(id); setMessage(''); setError('');
    try { await api.post('/bookings', { slotId: id }); setMessage('Your slot is confirmed.'); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Booking failed.'); await load(); }
    finally { setBusy(null); }
  }
  const available = slots.filter(s => s.status === 'AVAILABLE').length;
  return <><PageHeading eyebrow="YOUR WORKSPACE" title="Find your time." subtitle="Browse the schedule and reserve an available slot." />
    <div className="stats-row"><Stat label="Slots shown" value={slots.length}/><Stat label="Available now" value={available}/><Stat label="Your role" value="USER"/></div>
    <div className="toolbar"><div><label className="filter-label">Filter by date<input type="date" value={date} onChange={e => setDate(e.target.value)}/></label></div><div><label className="filter-label">Resource<input value={resource} onChange={e => setResource(e.target.value)} placeholder="All resources"/></label></div><button className="btn btn-outline" onClick={() => {setDate('');setResource('');}}>Clear filters</button></div>
    {message && <div className="success">{message}</div>}{error && <div className="alert">{error}</div>}
    <SlotGrid slots={slots} onBook={book} busy={busy}/>
  </>;
}

function SlotGrid({ slots, onBook, busy }) {
  if (!slots.length) return <Empty title="No slots found" text="There are no slots matching your filters yet. Try another date or check back later." />;
  return <div className="slot-grid">{slots.map(slot => <article className="slot-card" key={slot.id}>
    <div className="slot-card-top"><span className="resource-tag">{slot.resource}</span><Status status={slot.status}/></div>
    <div className="slot-date">{new Date(slot.start_time).toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</div>
    <div className="slot-time">{time(slot.start_time)} <span>—</span> {time(slot.end_time)}</div>
    <div className="slot-bottom"><span className="tiny muted">Slot #{slot.id}</span>{slot.status === 'AVAILABLE' && <button className="btn btn-primary btn-small" disabled={busy === slot.id} onClick={() => onBook(slot.id)}>{busy === slot.id ? 'Booking…' : 'Book slot →'}</button>}</div>
  </article>)}</div>;
}

function ManagerDashboard() {
  const [slots, setSlots] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [form, setForm] = useState({ resource: 'Consultation Room 1', startTime: '', endTime: '' });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try {
      const [s, b] = await Promise.all([api.get('/slots'), api.get('/bookings')]);
      setSlots(s.data.slots); setBookings(b.data.bookings);
    } catch (e) { setError(e.response?.data?.message || 'Could not load manager data.'); }
  }
  useEffect(() => { load(); }, []);
  async function create(e) {
    e.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      await api.post('/slots', form); setMessage('Slot created successfully.'); setForm({...form, startTime:'',endTime:''}); await load();
    } catch (e) { setError(e.response?.data?.message || 'Could not create slot.'); }
    finally { setBusy(false); }
  }
  async function toggle(slot) {
    setError(''); setMessage('');
    try { await api.patch(`/slots/${slot.id}/${slot.status === 'BLOCKED' ? 'unblock' : 'block'}`); setMessage(`Slot #${slot.id} updated.`); await load(); }
    catch (e) { setError(e.response?.data?.message || 'Could not update slot.'); }
  }
  const counts = { available: slots.filter(s=>s.status==='AVAILABLE').length, booked: slots.filter(s=>s.status==='BOOKED').length, blocked: slots.filter(s=>s.status==='BLOCKED').length };
  return <><PageHeading eyebrow="MANAGER CONSOLE" title="Manage the schedule." subtitle="Create slots, control availability and keep track of bookings."/>
    <div className="stats-row"><Stat label="Total slots" value={slots.length}/><Stat label="Available" value={counts.available}/><Stat label="Booked" value={counts.booked}/><Stat label="Blocked" value={counts.blocked}/></div>
    {message && <div className="success">{message}</div>}{error && <div className="alert">{error}</div>}
    <section className="panel"><div className="panel-heading"><div><div className="eyebrow">NEW AVAILABILITY</div><h2>Create a slot</h2></div><span className="panel-icon">＋</span></div>
      <form className="create-form" onSubmit={create}>
        <label>Resource<input value={form.resource} onChange={e=>setForm({...form,resource:e.target.value})} placeholder="e.g. Consultation Room 1" required/></label>
        <label>Start time<input type="datetime-local" value={form.startTime} onChange={e=>setForm({...form,startTime:e.target.value})} required/></label>
        <label>End time<input type="datetime-local" value={form.endTime} onChange={e=>setForm({...form,endTime:e.target.value})} required/></label>
        <button className="btn btn-primary" disabled={busy}>{busy?'Creating…':'Create slot →'}</button>
      </form><p className="tiny muted">Overlapping time ranges for the same resource are rejected. Adjacent slots are allowed.</p>
    </section>
    <section className="section-block"><div className="section-title"><div><div className="eyebrow">AVAILABILITY CONTROL</div><h2>All slots <span className="count">{slots.length}</span></h2></div></div>
      {!slots.length ? <Empty title="No slots created" text="Create your first time slot using the form above."/> : <div className="table-wrap"><table><thead><tr><th>Resource</th><th>Date</th><th>Time</th><th>Status</th><th>Action</th></tr></thead><tbody>{slots.map(s=><tr key={s.id}><td><strong>{s.resource}</strong><small>Slot #{s.id}</small></td><td>{new Date(s.start_time).toLocaleDateString()}</td><td>{time(s.start_time)} – {time(s.end_time)}</td><td><Status status={s.status}/></td><td>{s.status !== 'BOOKED' ? <button className="btn btn-outline btn-small" onClick={()=>toggle(s)}>{s.status==='BLOCKED'?'Unblock':'Block'}</button> : <span className="muted tiny">Reserved</span>}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="section-block"><div className="section-title"><div><div className="eyebrow">RESERVATIONS</div><h2>All bookings <span className="count">{bookings.length}</span></h2></div></div><BookingTable bookings={bookings} manager/></section>
  </>;
}

function History() {
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { api.get('/bookings/me').then(r=>setBookings(r.data.bookings)).catch(e=>setError(e.response?.data?.message||'Could not load bookings.')); }, []);
  return <><PageHeading eyebrow="YOUR ACTIVITY" title="Booking history." subtitle="Every reservation you have made, all in one place."/>{error&&<div className="alert">{error}</div>}<BookingTable bookings={bookings}/></>;
}

function BookingTable({ bookings, manager=false }) {
  if (!bookings.length) return <Empty title="Nothing booked yet" text={manager ? 'Confirmed reservations will appear here.' : 'Once you book a slot, it will appear here.'}/>;
  return <div className="table-wrap"><table><thead><tr>{manager&&<th>Booked by</th>}<th>Resource</th><th>Date</th><th>Time</th><th>Booked on</th><th>Status</th></tr></thead><tbody>{bookings.map(b=><tr key={b.id}>{manager&&<td><strong>{b.user_name}</strong><small>{b.user_email}</small></td>}<td><strong>{b.resource}</strong><small>Booking #{b.id}</small></td><td>{new Date(b.start_time).toLocaleDateString()}</td><td>{time(b.start_time)} – {time(b.end_time)}</td><td>{new Date(b.booked_at).toLocaleString()}</td><td><Status status={b.status}/></td></tr>)}</tbody></table></div>;
}

function PageHeading({ eyebrow, title, subtitle }) { return <div className="page-heading"><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>; }
function Stat({label,value}) { return <div className="stat-card"><span>{label}</span><strong>{value}</strong></div>; }
function Status({status}) { return <span className={`status status-${String(status).toLowerCase()}`}>{status}</span>; }
function Empty({title,text}) { return <div className="empty-state"><span className="empty-icon">◷</span><h3>{title}</h3><p>{text}</p></div>; }
function time(value) { return new Date(value).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}); }

function AppRoutes() {
  const { user } = useAuth();
  return <Shell><Routes>
    <Route path="/" element={<Navigate to={user?'/dashboard':'/login'} replace/>}/>
    <Route path="/login" element={<AuthPage mode="login"/>}/>
    <Route path="/register" element={<AuthPage mode="register"/>}/>
    <Route path="/dashboard" element={<Guard><Dashboard/></Guard>}/>
    <Route path="/manager" element={<Guard role="MANAGER"><ManagerDashboard/></Guard>}/>
    <Route path="/history" element={<Guard role="USER"><History/></Guard>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></Shell>;
}
export default function App() { return <AuthProvider><AppRoutes/></AuthProvider>; }
