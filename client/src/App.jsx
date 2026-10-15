import { useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useApp } from './app-context.jsx';
import Avatar from './components/Avatar.jsx';
import { Icon } from './components/icons.jsx';
import Toast from './components/Toast.jsx';
import { Empty, Spinner } from './components/ui.jsx';
import { GROUPS } from './lib/features.js';
import { W } from './lib/words.js';
import Welcome from './pages/Welcome.jsx';
import Login from './pages/Login.jsx';
import Join from './pages/Join.jsx';
import Feed from './pages/Feed.jsx';
import Market from './pages/Market.jsx';
import Compose from './pages/Compose.jsx';
import Meet from './pages/Meet.jsx';
import EventPage from './pages/EventPage.jsx';
import Checkout from './pages/Checkout.jsx';
import Passes from './pages/Passes.jsx';
import PassPage from './pages/PassPage.jsx';
import EventCreate from './pages/EventCreate.jsx';
import HostDashboard from './pages/HostDashboard.jsx';
import Scanner from './pages/Scanner.jsx';
import GroupDetail from './pages/GroupDetail.jsx';
import GroupCreate from './pages/GroupCreate.jsx';
import Profile from './pages/Profile.jsx';
import EditProfile from './pages/EditProfile.jsx';
import Keys from './pages/Keys.jsx';
import Activity from './pages/Activity.jsx';
import NeighPage from './pages/NeighPage.jsx';
import Search from './pages/Search.jsx';
import Listing from './pages/Listing.jsx';
import ListHome from './pages/ListHome.jsx';
import SellThing from './pages/SellThing.jsx';
import MarketMine from './pages/MarketMine.jsx';
import OwnerJoin from './pages/OwnerJoin.jsx';
import KeyGate from './pages/KeyGate.jsx';
import ShopPage from './pages/ShopPage.jsx';
import ShopDashboard from './pages/ShopDashboard.jsx';
import ShopSetup from './pages/ShopSetup.jsx';
import ShopOffer from './pages/ShopOffer.jsx';
import Review from './pages/Review.jsx';

function TabBar() {
  const { me } = useApp();
  const tab = (to, label, icon, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => `tab${isActive ? ' active' : ''}`} aria-label={label}>
      {icon}
      <span className="tab-label">{label}</span>
    </NavLink>
  );
  // Owners who joined without a key have the Market, their listings and a way in.
  if (me.access === 'lister') {
    return (
      <nav className="tabbar">
        {tab('/market', 'Market', <Icon name="tag" size={24} />, true)}
        {tab('/market/mine', 'Yours', <Icon name="bookmark" size={24} />)}
        {tab('/', 'Key', <Icon name="key" size={24} />, true)}
        {tab(`/u/${me.username}`, 'You', <Avatar user={me} size={24} />)}
      </nav>
    );
  }
  return (
    <nav className="tabbar">
      {tab('/', 'Around', <Icon name="around" size={24} />, true)}
      {tab('/market', 'Market', <Icon name="tag" size={24} />)}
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

// Full-screen flows and detail pages with their own bottom bar hide the tabs.
const BARE = ['/new', '/l/', '/market/list-home', '/market/sell', '/shop/setup', '/shop/offer', '/meet/new', '/e/', '/passes/'];

// A screen reached by a morph (lib/transition.js) has been animated in already;
// decided once, when it mounts, so its own fade-in never starts up afterwards.
function PageWrap({ children }) {
  const [morphed] = useState(() => document.documentElement.classList.contains('vt'));
  return <div className={`page-wrap${morphed ? ' morphed' : ''}`}>{children}</div>;
}

function Shell() {
  const { pathname } = useLocation();
  const { me } = useApp();
  const bare = BARE.some((p) => pathname.startsWith(p));
  // The Market and Meet have their own buttons ("List your home", "Host a meet").
  const main = me.access !== 'lister' && ['/', `/u/${me.username}`].includes(pathname);
  return (
    <div className={`app${bare ? '' : ' with-tabs'}`}>
      <PageWrap key={pathname}>
        <Outlet />
      </PageWrap>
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

// The Map tab became the Market: old links land on the same shelf and view.
function OldMap() {
  const [params] = useSearchParams();
  const next = new URLSearchParams();
  for (const k of ['k', 'v']) if (params.get(k)) next.set(k, params.get(k));
  const query = next.toString();
  return <Navigate to={`/market${query ? `?${query}` : ''}`} replace />;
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
        {me?.access === 'lister' ? (
          <Route element={<Shell />}>
            <Route index element={<KeyGate />} />
            <Route path="market" element={<Market />} />
            <Route path="map" element={<OldMap />} />
            <Route path="l/:id" element={<Listing />} />
            <Route path="market/list-home" element={<ListHome />} />
            <Route path="market/mine" element={<MarketMine />} />
            <Route path="u/:username" element={<Profile />} />
            <Route path="settings" element={<EditProfile />} />
            <Route path="activity" element={<Activity />} />
            <Route path="*" element={<KeyGate />} />
          </Route>
        ) : me ? (
          <Route element={<Shell />}>
            <Route index element={<Feed />} />
            <Route path="market" element={<Market />} />
            <Route path="map" element={<OldMap />} />
            <Route path="new" element={<Compose />} />
            <Route path="meet" element={<Meet />} />
            <Route path="meet/new" element={<EventCreate />} />
            <Route path="e/:id" element={<EventPage />} />
            <Route path="e/:id/checkout" element={<Checkout />} />
            <Route path="e/:id/host" element={<HostDashboard />} />
            <Route path="e/:id/scan" element={<Scanner />} />
            <Route path="passes" element={<Passes />} />
            <Route path="passes/:code" element={<PassPage />} />
            <Route path="groups" element={<Navigate to={GROUPS ? '/meet?tab=groups' : '/meet'} replace />} />
            <Route path="groups/new" element={GROUPS ? <GroupCreate /> : <Navigate to="/meet" replace />} />
            <Route path="g/:id" element={GROUPS ? <GroupDetail /> : <Navigate to="/meet" replace />} />
            <Route path="n/:id" element={<NeighPage />} />
            <Route path="p/:id" element={<OldPost />} />
            <Route path="u/:username" element={<Profile />} />
            <Route path="settings" element={<EditProfile />} />
            <Route path="keys" element={<Keys />} />
            <Route path="invite" element={<Navigate to="/keys" replace />} />
            <Route path="activity" element={<Activity />} />
            <Route path="search" element={<Search />} />
            <Route path="l/:id" element={<Listing />} />
            <Route path="market/list-home" element={<ListHome />} />
            <Route path="market/sell" element={<SellThing />} />
            <Route path="market/mine" element={<MarketMine />} />
            <Route path="s/:id" element={<ShopPage />} />
            <Route path="shop" element={<ShopDashboard />} />
            <Route path="shop/setup" element={<ShopSetup />} />
            <Route path="shop/offer/new" element={<ShopOffer />} />
            <Route path="review" element={<Review />} />
            <Route path="admin" element={<Review admin />} />
            <Route path="join/*" element={<Navigate to="/" replace />} />
            <Route path="list-your-home" element={<Navigate to="/market/list-home" replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        ) : (
          <Route element={<Bare />}>
            <Route index element={<Welcome />} />
            <Route path="login" element={<Login />} />
            <Route path="join" element={<Join />} />
            <Route path="join/:code" element={<Join />} />
            <Route path="list-your-home" element={<OwnerJoin />} />
            <Route path="login/phone" element={<OwnerJoin login />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        )}
      </Routes>
      <Toast />
    </>
  );
}
