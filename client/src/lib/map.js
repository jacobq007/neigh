import L from 'leaflet';
import { iconMarkup } from '../components/icons.jsx';

// Standard OpenStreetMap tiles: no API key needed. Fine for development and
// small pilots; for real traffic switch to a tile provider (MapTiler, Stadia,
// or self-hosted) — see README. Dark mode tints these via CSS.
export function addTiles(map) {
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// A pin is a small disc carrying a mark (a shop's awning), with a tick underneath.
export const pinIcon = (icon, cls = '') =>
  L.divIcon({
    className: 'map-pin-wrap',
    html: `<div class="map-pin ${escapeHtml(cls)}">${iconMarkup(icon, 16, 2)}</div>`,
    iconSize: [32, 40],
    iconAnchor: [16, 38],
  });

// A price tag standing on its point: "₹22k", "Free". Sized by its text.
export const pricePin = (label, cls = '') =>
  L.divIcon({
    className: 'map-pin-wrap',
    html: `<div class="price-pin ${escapeHtml(cls)}">${escapeHtml(label)}</div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });

export const homeIcon = () =>
  L.divIcon({ className: 'map-pin-wrap', html: '<div class="map-home"><span></span></div>', iconSize: [22, 22], iconAnchor: [11, 11] });

// The pin you drop to choose an exact spot.
export const dropIcon = () =>
  L.divIcon({ className: 'map-pin-wrap', html: `<div class="map-pin drop">${iconMarkup('pin', 16, 2)}</div>`, iconSize: [32, 40], iconAnchor: [16, 38] });
