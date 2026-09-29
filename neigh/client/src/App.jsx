import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useApp } from './app-context.jsx';
import Avatar from './components/Avatar.jsx';
import { Icon } from './components/icons.jsx';
import Toast from './components/Toast.jsx';
import { Empty, Spinner } from './components/ui.jsx';
import { W } from './lib/words.js';
import Welcome from './pages/Welcome.jsx';
import Login from './pages/Login.jsx';
import Join from './pages/Join.jsx';
import Feed from './pages/Feed.jsx';
import MapPage from './pages/MapPage.jsx';
import Compose from './pages/Compose.jsx';
import Meet from './pages/Meet.jsx';
import GroupDetail from './pages/GroupDetail.jsx';
import GroupCreate from './pages/GroupCreate.jsx';
import Profile from './pages/Profile.jsx';
import EditProfile from './pages/EditProfile.jsx';
import Keys from './pages/Keys.jsx';
import Activity from './pages/Activity.jsx';
import NeighPage from './pages/NeighPage.jsx';
import Search from './pages/Search.jsx';

function TabBar() {
  const { me } = useApp();
  const tab = (to, label, icon, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => `tab${isActive ? ' active' : ''}`} aria-label={label}>
      {icon}
      <span className="tab-label">{label}</span>
    </NavLink>
  );
  return (
    <nav className="tabbar">
      {tab('/', 'Around', <Icon name="around" size={24} />, true)}
      {tab('/map', 'Map', <Icon name="map" size={24} />)}
      {tab('/meet', 'Meet', <Icon name="meet" size={24} />)}
      {tab(`/u/${me.username}`, 'You', <Avatar user={me} size={24} />)}
    </nav>
  );
}

// The floating "Neigh" button, on the four main tabs only.
function ComposeButton() {
  return (
    <Link to="/new" className="fab" aria-label={`${W.compose} something`}>
      <Icon name="wave" size={20} strokeWidth={2.2} />
      <span>{W.compose}</span>
    </Link>
  );
}

function Shell() {
  const { pathname } = useLocation();
  const { me } = useApp();
  const bare = pathname.startsWith('/new');
  const main = ['/', '/map', '/meet', `/u/${me.username}`].includes(pathname);
  return (
    <div className={`app${bare ? '' : ' with-tabs'}`}>
      <div className="page-wrap" key={pathname}>
        <Outlet />
      </div>
      {main && <ComposeButton />}
      {!bare && <TabBar />}
    </div>
  );
}

function Bare() {
  return (
    <div className="app bare">
      <Outlet />
    </div>
  );
}

// v1.0 links keep working.
function OldPost() {
  const { id } = useParams();
  return <Navigate to={`/n/${id}`} replace />;
}

export default function App() {
  const { ready, me, bootError } = useApp();

  if (!ready) {
    return (
      <div className="app bare center-fill">
        <Spinner />
      </div>
    );
  }
  if (bootError) {
    return (
      <div className="app bare center-fill">
        <Empty icon="around" title="Can’t reach neigh" action={<button className="btn primary" onClick={() => window.location.reload()}>Try again</button>}>
          {bootError}
        </Empty>
      </div>
    );
  }

  return (
    <>
      <Routes>
        {me ? (
          <Route element={<Shell />}>
            <Route index element={<Feed />} />
            <Route path="map" element={<MapPage />} />
            <Route path="new" element={<Compose />} />
            <Route path="meet" element={<Meet />} />
            <Route path="groups" element={<Navigate to="/meet?tab=groups" replace />} />
            <Route path="groups/new" element={<GroupCreate />} />
            <Route path="g/:id" element={<GroupDetail />} />
            <Route path="n/:id" element={<NeighPage />} />
            <Route path="p/:id" element={<OldPost />} />
            <Route path="u/:username" element={<Profile />} />
            <Route path="settings" element={<EditProfile />} />
            <Route path="keys" element={<Keys />} />
            <Route path="invite" element={<Navigate to="/keys" replace />} />
            <Route path="activity" element={<Activity />} />
            <Route path="search" element={<Search />} />
            <Route path="join/*" element={<Navigate to="/" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        ) : (
          <Route element={<Bare />}>
            <Route index element={<Welcome />} />
            <Route path="login" element={<Login />} />
            <Route path="join" element={<Join />} />
            <Route path="join/:code" element={<Join />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}
      </Routes>
      <Toast />
    </>
  );
}
