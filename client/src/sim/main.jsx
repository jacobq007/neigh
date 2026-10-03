// The simulator: a development-only page. People and rules: tests the
// location, pass-on and moderation rules on a simulated crowd, driving the
// same server as the app and showing the app beside the map. Businesses: a
// model of a whole city's local businesses under neigh's plan for shops.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import '../styles.css';
import './sim.css';
import SimApp from './SimApp.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SimApp />
  </StrictMode>
);
