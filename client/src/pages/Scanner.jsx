// The gate: point the camera at a pass and get a clear yes or no. No QR?
// Type the code or find the guest by name.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../app-context.jsx';
import { eventParts, haptic } from '../lib/format.js';
import { timeOf } from '../lib/meet.js';
import { Icon } from '../components/icons.jsx';
import { Spinner } from '../components/ui.jsx';

const CODE_RE = /^[A-Z]{4}-[A-Z0-9]{6}$/i;

const RESULTS = {
  valid: { tone: 'go', icon: 'check', title: 'Let them in' },
  used: { tone: 'stop', icon: 'close', title: 'Already used' },
  wrong_night: { tone: 'wait', icon: 'calendar', title: 'Wrong night' },
  unknown: { tone: 'stop', icon: 'alert', title: 'Not a pass for this event' },
  refunded: { tone: 'stop', icon: 'close', title: 'This pass was refunded' },
};

function Result({ r }) {
  const k = RESULTS[r.result];
  const pass = r.pass;
  let sub;
  if (r.result === 'valid') sub = `${pass.pass_name} · admits ${pass.admits}`;
  else if (r.result === 'used') sub = `Scanned at ${timeOf(r.at)}`;
  else if (r.result === 'wrong_night') {
    const p = eventParts(r.for_night.starts_at);
    sub = `This pass is for night ${r.for_night.number}, ${p.weekday} ${p.day} ${p.month}`;
  } else if (r.result === 'unknown') sub = r.code ? `Read ${r.code}` : 'Couldn’t read a pass code';
  return (
    <div className={`scan-result ${k.tone}`} role="status">
      <div className="scan-result-head">
        <span className="scan-result-mark">
          <Icon name={k.icon} size={26} strokeWidth={2.6} />
        </span>
        <span>
          <strong>{k.title}</strong>
          <small>{sub}</small>
        </span>
      </div>
      {pass && (
        <div className="scan-result-foot">
          <span>{pass.names || 'No names on this pass'}</span>
          <span>{pass.code}</span>
        </div>
      )}
    </div>
  );
}

export default function Scanner() {
  const { id } = useParams();
  const navigate = useNavigate();
  // Closing steps back to where the gate was opened from (the dashboard), so
  // the scanner doesn't linger in history behind it.
  const close = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(`/e/${id}/host`, { replace: true }));
  const [params] = useSearchParams();
  const { showToast } = useApp();
  const [head, setHead] = useState(null);
  const [counts, setCounts] = useState(null);
  const [result, setResult] = useState(null);
  // The camera stays off until someone turns it on: opening the gate never
  // asks for it by itself.
  const [cameraOn, setCameraOn] = useState(false);
  const [camera, setCamera] = useState('off');
  const [q, setQ] = useState('');
  const [guests, setGuests] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const busy = useRef(false);
  const last = useRef({ code: null, at: 0 });
  const nightId = params.get('night') || head?.focus_id;

  useEffect(() => {
    api(`/meet/events/${id}/dashboard${params.get('night') ? `?night=${params.get('night')}` : ''}`)
      .then((d) => {
        const n = d.nights.find((x) => x.id === d.focus_id);
        setHead({ title: d.event.title, focus_id: d.focus_id, night: n.number, multi: d.nights.length > 1 });
        setCounts({ in: n.checked_in, sold: n.sold });
      })
      .catch((err) => showToast(err.message, 'error'));
  }, [id, params, showToast]);

  const submit = useCallback(
    async (code) => {
      if (busy.current || !nightId) return;
      busy.current = true;
      try {
        const r = await api(`/meet/events/${id}/scan`, { method: 'POST', body: { code, night_id: nightId } });
        setResult(r);
        setCounts({ in: r.in, sold: r.sold });
        haptic(r.result === 'valid' ? 40 : [80, 60, 80]);
        return r;
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        busy.current = false;
      }
    },
    [id, nightId, showToast]
  );
  const submitRef = useRef(submit);
  submitRef.current = submit;

  // The camera, read a few times a second. jsQR loads only here, at the gate.
  useEffect(() => {
    if (!cameraOn) return setCamera('off');
    let stream;
    let raf;
    let stopped = false;
    setCamera('starting');
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return setCamera('unavailable');
      try {
        const { default: jsQR } = await import('jsqr');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stopped) return stream.getTracks().forEach((t) => t.stop());
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        setCamera('on');
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let lastTick = 0;
        const tick = (t) => {
          if (stopped) return;
          raf = requestAnimationFrame(tick);
          if (t - lastTick < 180 || video.readyState < 2 || !video.videoWidth) return;
          lastTick = t;
          const w = 480;
          const h = Math.round((w * video.videoHeight) / video.videoWidth);
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(video, 0, 0, w, h);
          const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
          if (!found?.data) return;
          const now = Date.now();
          // The same pass held in front of the camera counts once.
          if (found.data === last.current.code && now - last.current.at < 4000) return;
          last.current = { code: found.data, at: now };
          submitRef.current(found.data);
        };
        raf = requestAnimationFrame(tick);
      } catch (err) {
        if (!stopped) setCamera(err?.name === 'NotAllowedError' ? 'denied' : 'unavailable');
      }
    })();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraOn]);

  // Finding a guest by name, phone or code.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2 || !nightId) return setGuests(null);
    const ctl = new AbortController();
    const t = setTimeout(() => {
      api(`/meet/events/${id}/guests?night=${nightId}&q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then(setGuests)
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, id, nightId, result]);

  const letIn = async (code) => {
    const r = await submit(code);
    if (r) document.querySelector('.scan-page')?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="page scan-page">
      <header className="scan-top">
        <button type="button" className="icon-btn" onClick={close} aria-label="Close scanner">
          <Icon name="close" size={22} />
        </button>
        <span className="scan-title">
          <strong>{head ? `Gate${head.multi ? ` · Night ${head.night}` : ''}` : 'Gate'}</strong>
          <small>{head?.title}</small>
        </span>
        {counts && (
          <span className="scan-count">
            <i /> {counts.in.toLocaleString('en-IN')} in
          </span>
        )}
      </header>

      <div className={`scan-view${camera === 'on' || camera === 'starting' ? '' : ' off'}`}>
        <video ref={videoRef} playsInline muted className={camera === 'on' ? 'on' : ''} />
        <canvas ref={canvasRef} hidden />
        {camera === 'on' ? (
          <span className={`scan-frame${result ? ` ${RESULTS[result.result].tone}` : ''}`} aria-hidden="true" />
        ) : camera === 'starting' ? (
          <Spinner />
        ) : (
          <div className="scan-off">
            <p>
              {camera === 'denied'
                ? 'Camera access is blocked. Allow it in your browser, or find guests below.'
                : camera === 'unavailable'
                  ? 'No camera here. Find guests below instead.'
                  : 'Scan pass QR codes with this phone’s camera, or find guests below.'}
            </p>
            {camera !== 'unavailable' && (
              <button type="button" className="btn scan-cam-on" onClick={() => setCameraOn(true)}>
                <Icon name="photo" size={18} /> {camera === 'denied' ? 'Try the camera again' : 'Turn on camera'}
              </button>
            )}
          </div>
        )}
        {camera === 'on' && !result && <span className="scan-hint">Point at the pass QR. It scans by itself.</span>}
        {(camera === 'on' || camera === 'starting') && (
          <button type="button" className="scan-cam-off" onClick={() => setCameraOn(false)}>
            Camera off
          </button>
        )}
      </div>

      {result && <Result r={result} />}
      {result && (
        <button type="button" className="btn scan-next" onClick={() => setResult(null)}>
          Scan next
        </button>
      )}

      <div className="scan-find">
        <label className="scan-search">
          <Icon name="search" size={18} />
          <input autoFocus={params.get('find') === '1'} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone or pass code" aria-label="Find a guest" autoCapitalize="none" />
        </label>
        {CODE_RE.test(q.trim()) && (
          <button type="button" className="btn scan-next" onClick={() => letIn(q.trim())}>
            Check {q.trim().toUpperCase()}
          </button>
        )}
        {guests &&
          (guests.length ? (
            guests.map((g) => (
              <div key={g.code} className="guest-row">
                <span>
                  <strong>{g.names || g.buyer}</strong>
                  <small>
                    {g.pass_name} · admits {g.admits} · {g.code}
                  </small>
                </span>
                {g.status !== 'valid' ? (
                  <span className="guest-state stop">Refunded</span>
                ) : g.scanned_at ? (
                  <span className="guest-state">In {timeOf(g.scanned_at)}</span>
                ) : (
                  <button type="button" className="btn sm guest-in" onClick={() => letIn(g.code)}>
                    Let in
                  </button>
                )}
              </div>
            ))
          ) : (
            <p className="scan-none">No pass for “{q.trim()}” tonight.</p>
          ))}
      </div>
    </div>
  );
}
