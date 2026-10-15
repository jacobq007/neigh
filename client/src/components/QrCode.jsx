// A pass's QR code. Always dark on white, whatever the theme, so every
// scanner can read it.
import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

const QUIET = 3;

export default function QrCode({ text, size = 200 }) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let path = '';
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) if (qr.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
    }
    return { d: path, n: count };
  }, [text]);
  return (
    <svg className="qr" width={size} height={size} viewBox={`${-QUIET} ${-QUIET} ${n + QUIET * 2} ${n + QUIET * 2}`} shapeRendering="crispEdges" role="img" aria-label={`QR code for pass ${text}`}>
      <rect x={-QUIET} y={-QUIET} width={n + QUIET * 2} height={n + QUIET * 2} fill="#fff" />
      <path d={d} fill="#0e0e10" />
    </svg>
  );
}
