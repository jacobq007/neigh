// neigh's vocabulary. Twitter had tweets; we have neighs. Change a word here
// and it changes across the app.
export const W = {
  post: 'neigh', // a post
  posts: 'neighs',
  compose: 'Neigh', // the button that posts one

  nod: 'Nod', // a quiet "I hear you" — the neighbourly like
  nods: 'nods',

  chime: 'Chime in', // reply
  chimes: 'chimes',

  pass: 'Pass on', // carry a neigh to your own neighbourhood
  passes: 'passes',

  key: 'key', // an invite: sign-up is by key only
  keys: 'keys',
};

export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
