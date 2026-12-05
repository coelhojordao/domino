const PIPS: Record<number, [number, number][]> = {
  0: [],
  1: [[1, 1]],
  2: [[0, 0], [2, 2]],
  3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [2, 0], [0, 2], [2, 2]],
  5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
  6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
};

/** Cor de cada número, como no dominó colorido tradicional. 0 fica sem pontos. */
export const PIP_COLORS: Record<number, string> = {
  1: '#ffffff', // branco
  2: '#ff7a1a', // laranja
  3: '#16246e', // azul-marinho
  4: '#6f7d1c', // verde-oliva
  5: '#ffd21f', // amarelo
  6: '#e3262d', // vermelho
};

function Half({ v, x, y, s }: { v: number; x: number; y: number; s: number }) {
  const step = s * 0.28;
  const cx = x + s / 2, cy = y + s / 2;
  const r = s * 0.1;
  return (
    <>
      {(PIPS[v] ?? []).map(([c, rr], i) => (
        <g key={i}>
          <circle cx={cx + (c - 1) * step} cy={cy + (rr - 1) * step + r * 0.18} r={r} className="pip-shadow" />
          <circle cx={cx + (c - 1) * step} cy={cy + (rr - 1) * step} r={r} className={`pip v${v}`} style={{ fill: `var(--pip-${v})` }} />
          <circle cx={cx + (c - 1) * step - r * 0.32} cy={cy + (rr - 1) * step - r * 0.32} r={r * 0.32} className="pip-shine" />
        </g>
      ))}
    </>
  );
}

interface Props {
  a: number;
  b: number;
  size: number; // lado do quadrado (meia peça)
  vertical?: boolean;
  faceDown?: boolean;
  className?: string;
  onClick?: () => void;
}

/** Peça de dominó em SVG. Horizontal: a à esquerda, b à direita. Vertical: a em cima. */
export function Tile({ a, b, size, vertical, faceDown, className = '', onClick }: Props) {
  const w = vertical ? size : size * 2;
  const h = vertical ? size * 2 : size;
  const r = size * 0.14;
  const tiny = size < 14;
  return (
    <svg
      width={w} height={h} viewBox={`0 0 ${w} ${h}`}
      className={`tile ${faceDown ? 'face-down' : ''} ${className}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      aria-label={faceDown ? 'peça virada' : `peça ${a} e ${b}`}
    >
      <rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} rx={r} className="tile-body" />
      {!faceDown && !tiny && <rect x={size * 0.06} y={size * 0.06} width={w - size * 0.12} height={h - size * 0.12} rx={r * 0.8} className="tile-face" />}
      {!faceDown && (
        <>
          {vertical
            ? <line x1={size * 0.12} x2={size * 0.88} y1={size} y2={size} className="tile-line" />
            : <line y1={size * 0.12} y2={size * 0.88} x1={size} x2={size} className="tile-line" />}
          {!tiny && <circle cx={w / 2} cy={h / 2} r={size * 0.065} className="tile-pin" />}
          <Half v={a} x={0} y={0} s={size} />
          <Half v={b} x={vertical ? 0 : size} y={vertical ? size : 0} s={size} />
        </>
      )}
    </svg>
  );
}
