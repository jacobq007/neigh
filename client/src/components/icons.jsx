import { createElement } from 'react';

// neigh's own icon set. Drawn on a 24px grid with a 1.8 stroke and round
// joins; filled dots are the recurring accent. Parts that animate carry a
// className (see the "Icon motion" section of styles.css).
const P = (d, extra = {}) => ['path', { d, ...extra }];
const C = (cx, cy, r, extra = {}) => ['circle', { cx, cy, r, ...extra }];
const DOT = { fill: 'currentColor', stroke: 'none' };

const BUBBLE = 'M6.2 16.8A7.5 7.5 0 1 1 8.9 18.6L4.8 20.2Z';
const DROP = 'M12 21s-6.5-5.7-6.5-10.6a6.5 6.5 0 0 1 13 0C18.5 15.3 12 21 12 21z';

export const ICONS = {
  // Navigation
  around: [C(12, 12, 2.3, { ...DOT, className: 'core' }), P('M12 6.5A5.5 5.5 0 1 1 6.5 12', { className: 'r1' }), P('M12 2.5A9.5 9.5 0 1 1 2.5 12', { className: 'r2' })],
  map: [P('M8 3.5v17'), P('M3.5 15h9'), P('M3.5 8.5H8'), C(16, 8.3, 3.3, { className: 'halo' }), C(16, 8.3, 1.2, DOT), P('M16 11.6v8.9', { className: 'stem' })],
  meet: [C(8.8, 12, 5.3, { className: 'a' }), C(15.2, 12, 5.3, { className: 'b' })],
  wave: [P('M4.5 10.5v3', { className: 'b1' }), P('M8.5 7v10', { className: 'b2' }), P('M12.5 4.5v15', { className: 'b3' }), P('M16.5 8v8', { className: 'b4' }), P('M20.5 10.5v3', { className: 'b5' })],
  key: [C(7.5, 12, 3.8), P('M11.3 12H21'), P('M17.5 12v3.2'), P('M20.5 12v2.2')],
  bell: [P('M6 16.5V11a6 6 0 0 1 12 0v5.5l1.6 2H4.4z', { className: 'bell' }), P('M10 20.5a2.1 2.1 0 0 0 4 0')],
  search: [C(10.8, 10.8, 6.3), P('M15.6 15.6 20.5 20.5')],
  sliders: [P('M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9'), C(15.2, 7.5, 2.2), C(8.7, 16.5, 2.2)],

  // The three verbs
  nod: [
    ['g', { className: 'head' }, [C(12, 8, 3.4)]],
    P('M5 20.5c.9-3.7 3.6-5.8 7-5.8s6.1 2.1 7 5.8'),
    P('M17.6 5.2c.7.7 1.1 1.7 1.1 2.8', { className: 'm1' }),
    P('M6.4 5.2c-.7.7-1.1 1.7-1.1 2.8', { className: 'm2' }),
  ],
  chime: [P(BUBBLE, { className: 'bubble' }), C(8.4, 11.5, 1, { ...DOT, className: 'd1' }), C(11.5, 11.5, 1, { ...DOT, className: 'd2' }), C(14.6, 11.5, 1, { ...DOT, className: 'd3' })],
  pass: [C(4.8, 18, 1.7, { ...DOT, className: 'from' }), P('M7 16.4C9 10.6 13.3 7.4 19 7.6', { className: 'arc' }), P('M15.8 4.6 19.2 7.7 16 10.8', { className: 'tip' })],

  // Actions & UI
  share: [P('M12 14.5v-10'), P('M8.5 8 12 4.5 15.5 8'), P('M7.5 11.5H6.5A1.5 1.5 0 0 0 5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13a1.5 1.5 0 0 0-1.5-1.5h-1')],
  views: [P('M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12z'), C(12, 12, 2.8)],
  travel: [C(5, 18.5, 1.8, DOT), C(19, 5.5, 1.8), P('M6.8 17.2c3.2-.9 1.6-5.2 5-5.6 3-.4 2.2-3.8 5.4-4.9', { strokeDasharray: '1.6 2.4' })],
  back: [P('M15 4.5 7.5 12l7.5 7.5')],
  close: [P('M6 6l12 12M18 6 6 18')],
  more: [C(5.5, 12, 1.5, DOT), C(12, 12, 1.5, DOT), C(18.5, 12, 1.5, DOT)],
  plus: [P('M12 5v14M5 12h14')],
  check: [P('M5 12.5 9.5 17 19 7.5')],
  chevronDown: [P('M6.5 9.5 12 15l5.5-5.5')],
  chevronRight: [P('M9.5 6 15 12l-5.5 6')],
  arrowRight: [P('M4.5 12h15'), P('M13.5 6l6 6-6 6')],
  photo: [P('M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z'), P('M4.5 16.5l4.2-4.2a1.2 1.2 0 0 1 1.7 0L16 18'), P('M13.5 15.5l1.3-1.3a1.2 1.2 0 0 1 1.7 0l3 3'), C(15.5, 8.5, 1.5)],
  calendar: [P('M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z'), P('M4 10h16'), P('M8.5 3v3.5M15.5 3v3.5'), C(12, 15, 1.3, DOT)],
  clock: [C(12, 12, 8.5), P('M12 7.5V12l3 2')],
  pin: [P(DROP), C(12, 10.4, 2.3)],
  here: [P(DROP), P('M9.3 10.4l1.8 1.8 3.6-3.6')],
  locate: [C(12, 12, 6.2), C(12, 12, 2, DOT), P('M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3')],
  house: [P('M4 11 12 4.5l8 6.5'), P('M6 9.5V19a1 1 0 0 0 1 1h3.5v-5h3v5H17a1 1 0 0 0 1-1V9.5')],
  shop: [P('M4 9.5 5.5 5h13L20 9.5'), P('M4 9.5a2.67 2.67 0 0 0 5.33 0 2.67 2.67 0 0 0 5.34 0 2.67 2.67 0 0 0 5.33 0'), P('M5.5 12.2v7.3h13v-7.3'), P('M10 19.5v-4h4v4')],
  news: [P('M4 10v4a1 1 0 0 0 1 1h2.2L13 19V5L7.2 9H5a1 1 0 0 0-1 1z'), P('M16.5 9.2a4 4 0 0 1 0 5.6'), P('M19 6.8a7.5 7.5 0 0 1 0 10.4')],
  alert: [P('M10.3 4.9 3.2 17.2A2 2 0 0 0 4.9 20h14.2a2 2 0 0 0 1.7-2.8L13.7 4.9a2 2 0 0 0-3.4 0z'), P('M12 9.5v4'), C(12, 16.6, 1, DOT)],
  phone: [P('M7 3.5h2.4l1.5 4.2-2.1 1.3a11.5 11.5 0 0 0 6.2 6.2l1.3-2.1 4.2 1.5V17a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 5 5.7a2 2 0 0 1 2-2.2z')],
  message: [P(BUBBLE)],
  logout: [P('M14 4.5H7A1.5 1.5 0 0 0 5.5 6v12A1.5 1.5 0 0 0 7 19.5h7'), P('M10.5 12h10'), P('M17 8.5l3.5 3.5-3.5 3.5')],
  trash: [P('M5 7h14'), P('M10 4.5h4'), P('M7 7l.8 11.2a1.6 1.6 0 0 0 1.6 1.5h5.2a1.6 1.6 0 0 0 1.6-1.5L17 7')],
  link: [P('M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1'), P('M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1')],
  users: [C(9, 8.3, 3.1), P('M3.5 19.5c.6-3.1 2.8-5 5.5-5s4.9 1.9 5.5 5'), P('M15.6 5.5a3 3 0 0 1 0 5.6'), P('M17.2 14.6c1.8.6 3 2.2 3.4 4.9')],
  repeat: [P('M4.5 11.5V10a3 3 0 0 1 3-3h12'), P('M16.5 4l3 3-3 3'), P('M19.5 12.5V14a3 3 0 0 1-3 3h-12'), P('M7.5 20l-3-3 3-3')],
  ticket: [P('M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1.6a2.4 2.4 0 0 0 0 4.8V16a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-1.6a2.4 2.4 0 0 0 0-4.8z'), P('M14.5 6.5v11', { strokeDasharray: '1.6 2' })],
  flag: [P('M5.5 21V4.5'), P('M5.5 5H17l-2.3 3.8L17 12.5H5.5')],
  hostMeet: [P('M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z'), P('M4 10h16'), P('M8.5 3v3.5M15.5 3v3.5'), P('M12 12.8v4.6M9.7 15.1h4.6')],
  sparkle: [P('M12 3.5c.7 4.2 2.3 5.8 6.5 6.5-4.2.7-5.8 2.3-6.5 6.5-.7-4.2-2.3-5.8-6.5-6.5 4.2-.7 5.8-2.3 6.5-6.5z'), P('M18.5 15.5c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5z')],
  shield: [P('M12 3.5 19 6v5.3c0 4.4-3 7.7-7 9.2-4-1.5-7-4.8-7-9.2V6z'), P('M9 12l2.1 2.1L15 10.2')],
  sprout: [P('M12 20.5V12'), P('M12 12C12 8.3 9.6 6 5.5 6c0 3.9 2.5 6 6.5 6z'), P('M12 14c0-3 2.1-5.1 5.8-5.1 0 3.1-2.2 5.1-5.8 5.1z')],
  lock: [P('M6.5 11h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z'), P('M8.5 11V8a3.5 3.5 0 0 1 7 0v3')],
  rupee: [P('M7 4.5h10M7 8.5h10'), P('M10.5 4.5c4 0 4.5 8-1 8H7l7.5 7.5')],
  edit: [P('M4.5 19.5l1-4.2L15.8 5a2.1 2.1 0 0 1 3 3L8.7 18.5z'), P('M13.8 7l3 3')],
  download: [P('M12 4.5v10'), P('M8.5 11 12 14.5 15.5 11'), P('M5 19.5h14')],
  sun: [C(12, 12, 3.8), P('M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4')],
  moon: [P('M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1z')],
  auto: [C(12, 12, 8), P('M12 4a8 8 0 0 1 0 16z', { fill: 'currentColor', stroke: 'none' })],
  device: [P('M7.5 3.5h9a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z'), P('M10.5 17.5h3')],
  expand: [P('M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15')],
  minus: [P('M5 12h14')],
  list: [P('M9 6.5h10.5M9 12h10.5M9 17.5h10.5'), C(4.8, 6.5, 1.1, DOT), C(4.8, 12, 1.1, DOT), C(4.8, 17.5, 1.1, DOT)],
  grid: [P('M4.5 6a1.5 1.5 0 0 1 1.5-1.5h3.5A1.5 1.5 0 0 1 11 6v3.5A1.5 1.5 0 0 1 9.5 11H6a1.5 1.5 0 0 1-1.5-1.5zM13 6a1.5 1.5 0 0 1 1.5-1.5H18A1.5 1.5 0 0 1 19.5 6v3.5A1.5 1.5 0 0 1 18 11h-3.5A1.5 1.5 0 0 1 13 9.5zM4.5 14.5A1.5 1.5 0 0 1 6 13h3.5a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18zM13 14.5a1.5 1.5 0 0 1 1.5-1.5H18a1.5 1.5 0 0 1 1.5 1.5V18a1.5 1.5 0 0 1-1.5 1.5h-3.5A1.5 1.5 0 0 1 13 18z')],
  archive: [P('M3 4h18v5H3zM5 9v11h14V9M9 13h6')],
  bookmark: [P('M6.5 4h11v16l-5.5-3.8L6.5 20z')],
  directions: [P('M12 3.2 20.8 12 12 20.8 3.2 12z'), P('M9.5 14.2v-2.7a1 1 0 0 1 1-1h4.2'), P('M13 8.6l1.9 1.9-1.9 1.9')],

  // Market
  tag: [P('M3.5 12.2V5A1.5 1.5 0 0 1 5 3.5h7.2l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-7 7a1.5 1.5 0 0 1-2.1 0z'), C(8, 8, 1.5)],
  water: [P('M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z')],
  bolt: [P('M13 3 5.5 13.5H11l-1 7.5 7.5-10.5H12z')],
  car: [P('M5 16.5V12l1.8-4.2A2 2 0 0 1 8.6 6.5h6.8a2 2 0 0 1 1.8 1.3L19 12v4.5'), P('M3.5 16.5h17'), C(7.5, 16.5, 1.8), C(16.5, 16.5, 1.8)],
  flame: [P('M12 21a6 6 0 0 0 6-6c0-4-3-5.5-3-9-2.5 1.5-4 3.5-4 6-1-1-1.5-2-1.5-3.5C7.5 10 6 12.5 6 15a6 6 0 0 0 6 6z')],
  paw: [C(7, 10, 1.7), C(10.5, 6.5, 1.7), C(14.5, 6.5, 1.7), C(17.5, 10, 1.7), P('M8.5 17.5c0-2.5 1.6-4.5 3.5-4.5s3.5 2 3.5 4.5c0 1.5-1.5 2-3.5 2s-3.5-.5-3.5-2z')],
  sofa: [P('M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3'), P('M3.5 12.5a1.5 1.5 0 0 1 3 0V14h11v-1.5a1.5 1.5 0 0 1 3 0V17a1 1 0 0 1-1 1H4.5a1 1 0 0 1-1-1z'), P('M6 18v2M18 18v2')],
  stairs: [P('M3.5 19.5h5v-5h5v-5h5v-5h2')],
  door: [P('M6.5 20.5V4.5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16'), P('M4 20.5h16'), C(14.5, 12.5, 1, DOT)],
  hand: [P('M8 12.5V6.8a1.4 1.4 0 0 1 2.8 0V11'), P('M10.8 10.5V5.4a1.4 1.4 0 0 1 2.8 0v5.1'), P('M13.6 10.5V6.6a1.4 1.4 0 0 1 2.8 0v5.9'), P('M16.4 11a1.4 1.4 0 0 1 2.8 0v2.8a6.7 6.7 0 0 1-6.7 6.7h-.6a6 6 0 0 1-5-2.7l-2.4-3.6a1.5 1.5 0 0 1 2.4-1.8L8 13.8')],
  gift: [P('M4.5 9.5h15v3h-15z'), P('M5.5 12.5v7h13v-7'), P('M12 9.5v10'), P('M12 9.5c-1.4-3.6-4.8-4.3-4.8-2.1 0 1.4 2 2.1 4.8 2.1zM12 9.5c1.4-3.6 4.8-4.3 4.8-2.1 0 1.4-2 2.1-4.8 2.1z')],
  stamp: [C(12, 12, 8.5, { strokeDasharray: '2.2 2.4' }), P('M8.5 12.3l2.4 2.4 4.6-4.9')],
  hash: [P('M10 4 8.5 20M15.5 4 14 20M5 9h15M4 15h15')],
  chart: [P('M4.5 19.5h15'), P('M7.5 16v-3.5M11.5 16V8.5M15.5 16v-5.5M19.5 16V5.5', { strokeWidth: 2.4 })],
  swap: [P('M4.5 8.5h13'), P('M14.5 5.5l3 3-3 3'), P('M19.5 15.5h-13'), P('M9.5 12.5l-3 3 3 3')],

  // Group marks
  circle: [C(12, 12, 8), C(12, 12, 3.2)],
  music: [P('M9 17.5V6.2l10-2.2v11.5'), P('M9 9.6l10-2.2'), C(6.8, 17.5, 2.2), C(16.8, 15.5, 2.2)],
  dandiya: [P('M5.5 19.5 16.5 5.5'), P('M18.5 19.5 7.5 5.5'), P('M13 8.4l1.5 1.2M9.5 9.6l1.5-1.2')],
  footsteps: [P('M8.2 4.5c1.6 0 2.4 1.8 2.4 3.8S9.8 12 8.2 12 5.8 10.3 5.8 8.3s.8-3.8 2.4-3.8z'), P('M15.8 9c1.6 0 2.4 1.8 2.4 3.8s-.8 3.7-2.4 3.7-2.4-1.7-2.4-3.7.8-3.8 2.4-3.8z'), P('M6.6 14.8h3.2'), P('M14.2 19.3h3.2')],
  book: [P('M12 6.5C10 5 7.5 4.5 4 4.5v13c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2v-13c-3.5 0-6 .5-8 2z'), P('M12 6.5v13')],
  cup: [P('M5 9.5h11v4A4.5 4.5 0 0 1 11.5 18h-2A4.5 4.5 0 0 1 5 13.5z'), P('M16 11h1.2a2.3 2.3 0 0 1 0 4.6h-1.7'), P('M8 3.8c-.6.9.6 1.6 0 2.6M11.5 3.8c-.6.9.6 1.6 0 2.6', { className: 'steam' }), P('M4 20.5h13')],
  leaf: [P('M5 19c0-8 5.2-13 14-14-1 8.8-6 14-14 14z'), P('M5 19l7.5-7.5')],
  camera: [P('M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z'), C(12, 12.8, 3.3)],
  dice: [P('M5 7.5A2.5 2.5 0 0 1 7.5 5h9A2.5 2.5 0 0 1 19 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 16.5z'), C(9, 9, 1.1, DOT), C(12, 12, 1.1, DOT), C(15, 15, 1.1, DOT)],
  bat: [P('M4 20l3-3'), P('M7 17 15.5 8.5a1.8 1.8 0 0 1 2.5 2.5L9.5 19.5z'), C(18.5, 17.5, 2)],
  columns: [P('M4 9.5 12 4.5l8 5'), P('M4.5 20h15'), P('M6.5 10v8M10 10v8M14 10v8M17.5 10v8')],
  code: [P('M8.5 7.5 4 12l4.5 4.5'), P('M15.5 7.5 20 12l-4.5 4.5'), P('M13.5 5.5l-3 13')],
  kite: [P('M12 3 18.5 10.5 12 18 5.5 10.5z'), P('M12 3v15M5.5 10.5h13'), P('M12 18c.5 1.4-.3 2.2-1.4 2.6-.9.3-1 1.1-.4 1.6')],
  palette: [P('M12 3.5a8.5 8.5 0 0 0 0 17c1.1 0 1.8-.8 1.8-1.8 0-1.2-1-1.6-1-2.7 0-1 .8-1.7 1.8-1.7h2.2a3.7 3.7 0 0 0 3.7-3.8C20.5 6.8 16.7 3.5 12 3.5z'), C(8, 11, 1.1, DOT), C(10.5, 7.5, 1.1, DOT), C(15, 7.8, 1.1, DOT)],
  bike: [C(6, 16, 3.5), C(18, 16, 3.5), P('M6 16l3.8-7h5.4L18 16'), P('M9.8 9 13 16H6'), P('M8.5 6.5h3')],
  food: [P('M4 11.5h16a8 8 0 0 1-16 0z'), P('M9 8c0-1.5 1-1.5 1-3M13.5 8c0-1.5 1-1.5 1-3')],
};
ICONS.spark = ICONS.sparkle;

export const GROUP_ICONS = ['circle', 'music', 'dandiya', 'footsteps', 'book', 'cup', 'leaf', 'camera', 'dice', 'bat', 'columns', 'code', 'kite', 'palette', 'bike', 'users', 'food', 'spark'];

// Each kind of neigh gets a mark, used on filters, pins and kickers.
export const KIND_ICON = { post: 'wave', news: 'news', event: 'ticket', meet: 'cup', rental: 'house', item: 'tag', business: 'shop' };

function toReact([tag, attrs, children], key) {
  return createElement(tag, { key, ...attrs }, children ? children.map(toReact) : undefined);
}

export function Icon({ name, size = 22, strokeWidth = 1.8, className = '', title }) {
  const parts = ICONS[name];
  if (!parts) return null;
  return (
    <svg
      className={`ic ic-${name}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      {parts.map(toReact)}
    </svg>
  );
}

// Same icons as an HTML string, for places React doesn't render (map pins).
const kebab = (k) => (k === 'className' ? 'class' : k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
function toMarkup([tag, attrs, children]) {
  const a = Object.entries(attrs).map(([k, v]) => `${kebab(k)}="${v}"`).join(' ');
  return `<${tag} ${a}>${children ? children.map(toMarkup).join('') : ''}</${tag}>`;
}
export function iconMarkup(name, size = 18, strokeWidth = 2) {
  const parts = ICONS[name] || ICONS.circle;
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${parts.map(toMarkup).join('')}</svg>`;
}
