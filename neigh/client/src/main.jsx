import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './app-context.jsx';
import App from './App.jsx';
import DeviceFrame from './components/DeviceFrame.jsx';
import 'leaflet/dist/leaflet.css';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AppProvider>
        <DeviceFrame>
          <App />
        </DeviceFrame>
      </AppProvider>
    </BrowserRouter>
  </StrictMode>
);
