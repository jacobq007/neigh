import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { UPLOAD_DIR } from './db.js';
import { CITY, distanceKm, placeById } from './places.js';
import { feedPoint } from './presence.js';
import { isNew, rules } from './rules.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, message) => {
  throw new HttpError(status, message);
};

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

const imageUploads = (files) =>
  multer({
    storage: multer.diskStorage({
      destination: UPLOAD_DIR,
      filename: (_req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype]),
    }),
    limits: { fileSize: 8 * 1024 * 1024, files },
    fileFilter: (_req, file, cb) =>
      IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new HttpError(400, 'Photos must be JPG, PNG, WebP or GIF.')),
  });

export const upload = imageUploads(1);
// Market listings: up to 12 photos in field "photos".
export const uploadListing = imageUploads(12).array('photos', 12);
// Shop page: one cover and up to 4 more.
export const uploadShop = imageUploads(5).fields([
  { name: 'cover', maxCount: 1 },
  { name: 'photos', maxCount: 4 },
]);

export const uploadedUrl = (file) => (file ? `/uploads/${path.basename(file.path)}` : null);

export function removeUploads(urls) {
  for (const url of [].concat(urls || [])) {
    if (url?.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(url)), { force: true }, () => {});
  }
}

export const parseJson = (v, fallback) => {
  if (v == null || v === '') return fallback;
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
};
export const truthy = (v) => v === true || v === 'true' || v === '1' || v === 1 || v === 'on';

// Anything further than this from the city centre is outside the service area.
const SERVICE_RADIUS_KM = 60;
export const inCity = (lat, lng) =>
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  distanceKm(lat, lng, CITY.lat, CITY.lng) <= (isNew() ? rules().city_km : SERVICE_RADIUS_KM);

// Where the viewer is looking from. An explicit ?lat&lng is them looking
// around another area by hand. Otherwise, today's rules: always home. New
// rules: home, their work place, or the neighbourhood they're visiting
// (?at=home|work is them choosing one of their own places).
export function centerFrom(req) {
  const lat = parseFloat(req.query.lat);
  const lng = parseFloat(req.query.lng);
  if (inCity(lat, lng)) return { lat, lng, peek: true };
  const p = feedPoint(req.user, req.query.at);
  return { lat: p.lat, lng: p.lng };
}

// Resolve a location from a form: exact pin (lat/lng) or a neighbourhood id.
export function locationFrom(body, fallbackUser) {
  const lat = parseFloat(body.lat);
  const lng = parseFloat(body.lng);
  if (inCity(lat, lng)) return { lat, lng, exact: true };
  const place = placeById(body.place_id);
  if (place) return { lat: place.lat, lng: place.lng, exact: false };
  if (fallbackUser) return { lat: fallbackUser.lat, lng: fallbackUser.lng, exact: false };
  return null;
}

export function cleanText(v, max) {
  return String(v ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

// Indian mobile numbers: keep the 10 digits, accept +91 / 0 prefixes.
export function cleanPhone(v) {
  const digits = String(v ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  if (!digits) return null;
  if (!/^[6-9]\d{9}$/.test(digits)) fail(400, 'Enter a valid 10-digit mobile number.');
  return digits;
}

export const toInt = (v, d = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};
