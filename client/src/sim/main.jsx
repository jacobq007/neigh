// The simulator: a development-only page for testing the location, pass-on
// and moderation rules on a simulated city. It drives the same server and
// the same rules as the app, and shows the app itself beside the map.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'leaflet/dist/leaflet.css';
import '../styles.css';
import './sim.css';
import Sim from './Sim.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Sim />
  </StrictMode>
);
