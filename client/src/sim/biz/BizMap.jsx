// The city's businesses, drawn: every neighbourhood's circle and every shop
// as a dot coloured by how it uses neigh. Click a dot for that shop, or a
// neighbourhood's name for the area.
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { addTiles } from '../../lib/map.js';

export const PLAN_COLOR = { off: '#c9c9ce', free: '#5b6472', boost: '#2a78d6', visit: '#eb6834', plus: '#1baf7a' };
const MAX_DOTS = 20000;

// Leaflet can run a queued redraw after the map is gone (when the simulator
// switches modes), which throws. This canvas skips it.
const SafeCanvas = L.Canvas.extend({
  _redraw() {
    if (this._ctx) L.Canvas.prototype._redraw.call(this);
  },
});

const labelIcon = (html, cls = '') => L.divIcon({ className: 'sim-icon-wrap', html: `<div class="sim-label biz ${cls}">${html}</div>`, iconSize: [0, 0], iconAnchor: [0, 0] });

export default function BizMap({ world, version, radii, selectedPlace, selectedBiz, filterCat, onPickPlace, onPickBiz }) {
  const el = useRef(null);
  const m = useRef(null);
  const cb = useRef({});
  cb.current = { onPickPlace, onPickBiz };

  useEffect(() => {
    const map = L.map(el.current, { renderer: new SafeCanvas(), zoomControl: false, fadeAnimation: false }).setView([world.places[0].lat, world.places[0].lng], 12);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    addTiles(map);
    m.current = {
      map,
      canvas: new SafeCanvas({ padding: 0.5 }),
      placesLayer: L.layerGroup().addTo(map),
      dotsLayer: L.layerGroup().addTo(map),
      pickLayer: L.layerGroup().addTo(map),
      dots: new Map(),
      cityKey: null,
      bounds: null,
      framed: false,
    };
    // A map with no room yet can't frame its city; it does once it has some.
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
      if (!m.current.framed) frame();
    });
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      map.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const frame = () => {
    const { map, bounds } = m.current;
    if (!bounds || map.getSize().x < 100) return;
    map.fitBounds(bounds, { animate: false });
    m.current.framed = true;
  };

  // A new city: frame it.
  useEffect(() => {
    if (m.current.cityKey === world.cityKey) return;
    m.current.cityKey = world.cityKey;
    m.current.bounds = L.latLngBounds(world.places.map((p) => [p.lat, p.lng])).pad(0.08);
    m.current.framed = false;
    frame();
  }, [world]);

  // Neighbourhoods: circles and names, with how many businesses are there.
  useEffect(() => {
    const { placesLayer, canvas } = m.current;
    placesLayer.clearLayers();
    const counts = new Map();
    for (const b of world.biz) {
      const c = counts.get(b.place) || counts.set(b.place, { all: 0, on: 0 }).get(b.place);
      c.all++;
      if (b.plan !== 'off') c.on++;
    }
    for (const p of world.places) {
      const on = selectedPlace === p.idx;
      L.circle([p.lat, p.lng], {
        radius: radii.place * 1000,
        color: on ? '#0e0e10' : '#8a8a90',
        weight: on ? 2 : 1,
        fillColor: on ? '#0e0e10' : '#8a8a90',
        fillOpacity: on ? 0.06 : 0.02,
        interactive: false,
        renderer: canvas,
      }).addTo(placesLayer);
      const c = counts.get(p.idx) || { all: 0, on: 0 };
      L.marker([p.lat, p.lng], {
        icon: labelIcon(`${p.name}<small>${c.all.toLocaleString('en-IN')} businesses · ${c.all ? Math.round((c.on / c.all) * 100) : 0}% on neigh</small>`, on ? 'zone' : ''),
        keyboard: false,
        zIndexOffset: -500,
      })
        .on('click', () => cb.current.onPickPlace?.(p.idx))
        .addTo(placesLayer);
    }
  }, [world, version, radii.place, selectedPlace]);

  // Every business as a dot. With very many, every few are drawn.
  useEffect(() => {
    const { dotsLayer, dots, canvas } = m.current;
    const list = filterCat ? world.biz.filter((b) => b.cat === filterCat) : world.biz;
    const stride = Math.max(1, Math.ceil(list.length / MAX_DOTS));
    const keep = new Set();
    for (let i = 0; i < list.length; i += stride) {
      const b = list[i];
      const key = `${world.cityKey}:${b.id}`;
      keep.add(key);
      const d = dots.get(key);
      if (!d) {
        const marker = L.circleMarker([b.lat, b.lng], {
          renderer: canvas,
          radius: b.plan === 'off' ? 1.8 : 2.6,
          weight: 0,
          fillColor: PLAN_COLOR[b.plan],
          fillOpacity: b.plan === 'off' ? 0.7 : 0.95,
        })
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            cb.current.onPickBiz?.(b.id);
          })
          .addTo(dotsLayer);
        dots.set(key, { marker, plan: b.plan });
      } else if (d.plan !== b.plan) {
        d.marker.setStyle({ fillColor: PLAN_COLOR[b.plan], radius: b.plan === 'off' ? 1.8 : 2.6, fillOpacity: b.plan === 'off' ? 0.7 : 0.95 });
        d.plan = b.plan;
      }
    }
    for (const [key, d] of dots) {
      if (!keep.has(key)) {
        dotsLayer.removeLayer(d.marker);
        dots.delete(key);
      }
    }
  }, [world, version, filterCat]);

  // The chosen shop: a ring, its free reach and its paid reach.
  useEffect(() => {
    const { pickLayer, map } = m.current;
    pickLayer.clearLayers();
    const b = selectedBiz != null ? world.biz[selectedBiz] : null;
    if (!b) return;
    L.circle([b.lat, b.lng], { radius: radii.free * 1000, color: '#5b6472', weight: 1.5, dashArray: '4 6', fillColor: '#5b6472', fillOpacity: 0.05, interactive: false }).addTo(pickLayer);
    const paidKm = b.plan === 'boost' || b.plan === 'visit' ? radii[b.radius] : b.plan === 'plus' ? radii.near : null;
    if (paidKm) L.circle([b.lat, b.lng], { radius: paidKm * 1000, color: PLAN_COLOR[b.plan], weight: 2, fillColor: PLAN_COLOR[b.plan], fillOpacity: 0.05, interactive: false }).addTo(pickLayer);
    L.circleMarker([b.lat, b.lng], { radius: 7, color: '#0e0e10', weight: 2.5, fillColor: PLAN_COLOR[b.plan], fillOpacity: 1, interactive: false }).addTo(pickLayer);
    if (!map.getBounds().pad(-0.15).contains([b.lat, b.lng])) map.panTo([b.lat, b.lng]);
  }, [world, version, selectedBiz, radii]);

  // The chosen neighbourhood comes into view.
  useEffect(() => {
    if (selectedPlace == null) return;
    const p = world.places[selectedPlace];
    if (p) m.current.map.panTo([p.lat, p.lng]);
  }, [selectedPlace, world]);

  return <div ref={el} className="sim-map" />;
}
