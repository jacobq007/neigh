// Screen-to-screen morphs with the browser's View Transitions: an element
// with the same view-transition-name on both screens (see styles.css) glides
// from one to the other while the rest blends. Browsers without them, and
// anyone who prefers less motion, just get the normal page change.
import { flushSync } from 'react-dom';

export const canMorph = () =>
  typeof document !== 'undefined' && !!document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// update() changes the screen: synchronously, or by returning a promise that
// settles once the new screen is up.
export function morph(update) {
  if (!canMorph()) return void update();
  const root = document.documentElement;
  root.classList.add('vt');
  const t = document.startViewTransition(() => flushSync(update));
  t.finished.finally(() => root.classList.remove('vt'));
}

// Going back is asynchronous (the browser fires popstate, then React draws
// the screen), so the morph waits for that before taking the "after" picture.
export function morphBack(navigate) {
  morph(
    () =>
      new Promise((resolve) => {
        const done = () => setTimeout(resolve, 60);
        window.addEventListener('popstate', done, { once: true });
        setTimeout(resolve, 400);
        navigate(-1);
      })
  );
}
