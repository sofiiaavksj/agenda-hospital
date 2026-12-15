"use client";
import { useState } from "react";

export const fmtPct = (v: number | null, dec = 0) => (v === null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(dec).replace(".", ",")} %`);

export interface SerieDef { clave: string; label: string; color: string }

/**
 * Columnas apiladas por período (semana o mes), con detalle al pasar el mouse o tocar.
 * La leyenda siempre acompaña al color; los valores están en el detalle y en la tabla.
 */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-12-14" → "14/12"; "2026-12" → "dic 26". */
export function etiquetaPeriodo(clave: string) {
  return clave.length === 7 ? `${MESES[Number(clave.slice(5, 7)) - 1]} ${clave.slice(2, 4)}` : `${clave.slice(8, 10)}/${clave.slice(5, 7)}`;
}

/** Completa con ceros los períodos sin registros (días, semanas o meses), para que el eje sea continuo. */
function completar(grupos: { clave: string; valores: Record<string, number> }[]) {
  if (grupos.length < 2) return grupos;
  const orden = [...grupos].sort((a, b) => a.clave.localeCompare(b.clave));
  const mapa = new Map(orden.map((g) => [g.clave, g]));
  const sig = (k: string, paso: number) => {
    if (k.length === 7) { const [y, m] = k.split("-").map(Number); const d = new Date(Date.UTC(y, m, 1)); return d.toISOString().slice(0, 7); }
    const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + paso)).toISOString().slice(0, 10);
  };
  const dias = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;
  const semanal = orden[0].clave.length === 10 && orden.every((g, i) => i === 0 || dias(orden[i - 1].clave, g.clave) % 7 === 0);
  const paso = semanal ? 7 : 1;
  const out = [];
  for (let k = orden[0].clave; k <= orden[orden.length - 1].clave && out.length < 400; k = sig(k, paso)) out.push(mapa.get(k) ?? { clave: k, valores: {} });
  return out;
}

export function Columnas({ grupos: crudos, series, titulo }: {
  grupos: { clave: string; valores: Record<string, number> }[];
  series: SerieDef[]; titulo: string;
}) {
  const etiqueta = etiquetaPeriodo;
  const grupos = completar(crudos);
  const [activa, setActiva] = useState<number | null>(null);
  const totales = grupos.map((g) => series.reduce((a, s) => a + (g.valores[s.clave] ?? 0), 0));
  const max = Math.max(4, ...totales);
  // Escala con marcas enteras y redondas (1, 2, 5, 10, 20, 25, 50…).
  const bruto = max / 4, base = Math.pow(10, Math.floor(Math.log10(bruto)));
  const marca = [1, 2, 2.5, 5, 10].map((m) => m * base).find((m) => m >= bruto && Number.isInteger(m)) ?? Math.ceil(bruto);
  const tope = marca * 4;
  const W = 640, H = 220, izq = 40, abajo = 26, arriba = 8;
  const alto = H - abajo - arriba;
  const paso = (W - izq) / Math.max(1, grupos.length);
  const barra = Math.min(44, paso * 0.62);
  const y = (v: number) => arriba + alto - (v / tope) * alto;
  const marcas = [0, tope / 4, tope / 2, (3 * tope) / 4, tope];
  const sel = activa !== null ? grupos[activa] : null;
  const cadaN = Math.ceil(grupos.length / 12); // no más de 12 etiquetas en el eje

  if (grupos.length === 0 || totales.every((t) => t === 0)) return <p className="text-ink-soft">Sin registros en este período.</p>;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={titulo}>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={izq} x2={W} y1={y(v)} y2={y(v)} stroke="#E3E9F3" strokeWidth={1} />
            <text x={izq - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#46526B">{Math.round(v)}</text>
          </g>
        ))}
        {grupos.map((g, i) => {
          const x = izq + i * paso + (paso - barra) / 2;
          let base = 0;
          const capas = series.filter((s) => (g.valores[s.clave] ?? 0) > 0);
          return (
            <g key={g.clave} onMouseEnter={() => setActiva(i)} onMouseLeave={() => setActiva(null)} onClick={() => setActiva(activa === i ? null : i)} className="cursor-pointer">
              <rect x={izq + i * paso} y={arriba} width={paso} height={alto} fill={activa === i ? "#EEF2F8" : "transparent"} />
              {capas.map((s, j) => {
                const v = g.valores[s.clave] ?? 0;
                const h = (v / tope) * alto;
                const y0 = y(base + v);
                base += v;
                const ultima = j === capas.length - 1;
                const hv = Math.max(0, h - (ultima ? 0 : 2));
                return ultima
                  ? <path key={s.clave} d={redondeadaArriba(x, y0, barra, hv, 4)} fill={s.color} />
                  : <rect key={s.clave} x={x} y={y0 + 2} width={barra} height={hv} fill={s.color} />;
              })}
              {i % cadaN === 0 && <text x={x + barra / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#46526B">{etiqueta(g.clave)}</text>}
            </g>
          );
        })}
      </svg>
      {sel && activa !== null && (
        <div className="pointer-events-none absolute top-0 z-10 w-56 rounded-lg border border-line bg-white p-3 text-sm shadow-lg"
          style={{ left: `clamp(0px, calc(${((izq + activa * paso + paso / 2) / W) * 100}% - 112px), calc(100% - 14rem))` }}>
          <p className="mb-2 font-bold">{etiqueta(sel.clave)}: {totales[activa]}</p>
          {series.map((s) => (
            <p key={s.clave} className="flex items-center gap-2">
              <span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
              <span className="flex-1">{s.label}</span><span className="font-bold tabular-nums">{sel.valores[s.clave] ?? 0}</span>
            </p>
          ))}
        </div>
      )}
      {series.length > 1 && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {series.map((s) => (
            <li key={s.clave} className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: s.color }} />{s.label}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function redondeadaArriba(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/** Barras horizontales de una sola serie. El valor va en texto, junto a la cantidad de registros. */
export function BarrasH({ items, total, formato = "pct", vacio = "Sin registros en este período." }: {
  items: { label: string; n: number; texto?: string; detalle?: string }[]; total?: number; formato?: "pct" | "n"; vacio?: string;
}) {
  const max = Math.max(1, ...items.map((i) => i.n));
  if (!items.length || items.every((i) => i.n === 0)) return <p className="text-ink-soft">{vacio}</p>;
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-bold">{i.label}</span>
            <span className="whitespace-nowrap tabular-nums">
              {i.texto ?? (formato === "pct" && total
                ? <><strong>{i.n}</strong> <span className="text-ink-soft">({fmtPct(i.n / total)})</span></>
                : <strong>{i.n}</strong>)}
            </span>
          </div>
          <div className="mt-1 h-2.5 rounded-r bg-[#EEF2F8]" title={`${i.label}: ${i.n}`}>
            <div className="h-2.5 rounded-r bg-azul" style={{ width: `${(i.n / max) * 100}%` }} />
          </div>
          {i.detalle && <p className="mt-1 text-sm text-ink-soft">{i.detalle}</p>}
        </li>
      ))}
    </ul>
  );
}

/** Embudo de utilización: cada etapa muestra su cantidad y el porcentaje respecto de la anterior. */
export function Embudo({ etapas }: { etapas: { label: string; n: number; nota?: string }[] }) {
  const max = Math.max(1, etapas[0]?.n ?? 1);
  return (
    <ol className="space-y-3">
      {etapas.map((e, i) => {
        const prev = i > 0 ? etapas[i - 1].n : null;
        return (
          <li key={e.label}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-bold">{i + 1}. {e.label}</span>
              <span className="whitespace-nowrap tabular-nums"><strong>{e.n}</strong>{prev !== null && <span className="text-ink-soft"> ({fmtPct(prev ? e.n / prev : null)} de la etapa anterior)</span>}</span>
            </div>
            <div className="mt-1 h-3 rounded-r bg-[#EEF2F8]"><div className="h-3 rounded-r bg-azul-dark" style={{ width: `${Math.min(100, (e.n / max) * 100)}%` }} /></div>
            {e.nota && <p className="mt-1 text-sm text-ink-soft">{e.nota}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** Dona simple: cada parte con su nombre, cantidad y porcentaje en la leyenda. */
export function Dona({ partes, centro, subtitulo }: { partes: { label: string; n: number; color: string }[]; centro: string; subtitulo: string }) {
  const [activa, setActiva] = useState<number | null>(null);
  const total = partes.reduce((s, p) => s + p.n, 0);
  const R = 70, ancho = 22, C = 2 * Math.PI * R, sep = partes.filter((p) => p.n > 0).length > 1 ? 2 : 0;
  let acumulado = 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 180 180" className="h-44 w-44 shrink-0" role="img" aria-label={`${centro} ${subtitulo}`}>
        <circle cx="90" cy="90" r={R} fill="none" stroke="#EEF2F8" strokeWidth={ancho} />
        {total > 0 && partes.map((p, i) => {
          const largo = (p.n / total) * C;
          const el = largo > 0 ? (
            <circle key={p.label} cx="90" cy="90" r={R} fill="none" stroke={p.color} strokeWidth={activa === i ? ancho + 6 : ancho}
              strokeDasharray={`${Math.max(0, largo - sep)} ${C}`} strokeDashoffset={-acumulado} transform="rotate(-90 90 90)"
              onMouseEnter={() => setActiva(i)} onMouseLeave={() => setActiva(null)} style={{ transition: "stroke-width .15s" }}>
              <title>{`${p.label}: ${p.n} (${fmtPct(p.n / total)})`}</title>
            </circle>
          ) : null;
          acumulado += largo;
          return el;
        })}
        <text x="90" y="90" textAnchor="middle" fill="#0F1D3A" style={{ font: "700 30px inherit" }}>{activa !== null ? partes[activa].n : centro}</text>
        <text x="90" y="112" textAnchor="middle" fill="#46526B" style={{ font: "400 12px inherit" }}>{activa !== null ? partes[activa].label.toLowerCase() : subtitulo}</text>
      </svg>
      <ul className="w-full min-w-0 flex-1 space-y-2 text-sm">
        {partes.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">{p.label}</span>
            <span className="font-bold tabular-nums">{p.n}</span>
            <span className="w-12 text-right tabular-nums text-ink-soft">{fmtPct(total ? p.n / total : null)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Líneas por día (por ejemplo, ingresos y recordatorios activados), con detalle al pasar el mouse. */
export function Lineas({ dias, series }: { dias: string[]; series: { label: string; color: string; valores: number[] }[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const max = Math.max(4, ...series.flatMap((s) => s.valores));
  const bruto = max / 4, base = Math.pow(10, Math.floor(Math.log10(bruto)));
  const marca = [1, 2, 2.5, 5, 10].map((m) => m * base).find((m) => m >= bruto && Number.isInteger(m)) ?? Math.ceil(bruto);
  const tope = marca * 4;
  const W = 640, H = 220, izq = 36, der = 10, abajo = 26, arriba = 10;
  const ancho = W - izq - der, alto = H - abajo - arriba;
  const x = (i: number) => izq + (dias.length <= 1 ? ancho / 2 : (i / (dias.length - 1)) * ancho);
  const y = (v: number) => arriba + alto - (v / tope) * alto;
  const cadaN = Math.ceil(dias.length / 8);
  if (series.every((s) => s.valores.every((v) => v === 0))) return <p className="text-ink-soft">Sin registros en este período.</p>;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.label).join(" y ") + " por día"}
        onMouseLeave={() => setActivo(null)}>
        {[0, 1, 2, 3, 4].map((k) => (
          <g key={k}>
            <line x1={izq} x2={W - der} y1={y(k * marca)} y2={y(k * marca)} stroke="#E3E9F3" />
            <text x={izq - 6} y={y(k * marca) + 4} textAnchor="end" fontSize="11" fill="#46526B">{k * marca}</text>
          </g>
        ))}
        {dias.map((d, i) => i % cadaN === 0 && <text key={d} x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : i >= dias.length - cadaN ? "end" : "middle"} fontSize="11" fill="#46526B">{etiquetaPeriodo(d)}</text>)}
        {activo !== null && <line x1={x(activo)} x2={x(activo)} y1={arriba} y2={arriba + alto} stroke="#9AA5B8" strokeDasharray="3 3" />}
        {series.map((s) => (
          <g key={s.label}>
            <polyline fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" points={s.valores.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            {activo !== null && <circle cx={x(activo)} cy={y(s.valores[activo])} r={5} fill={s.color} stroke="#fff" strokeWidth={2} />}
          </g>
        ))}
        {dias.map((d, i) => (
          <rect key={d} x={x(i) - ancho / Math.max(1, dias.length - 1) / 2} y={arriba} width={ancho / Math.max(1, dias.length - 1)} height={alto} fill="transparent"
            onMouseEnter={() => setActivo(i)} onClick={() => setActivo(i)} />
        ))}
      </svg>
      {activo !== null && (
        <div className="pointer-events-none absolute top-0 z-10 w-52 rounded-lg border border-line bg-white p-3 text-sm shadow-lg"
          style={{ left: `clamp(0px, calc(${(x(activo) / W) * 100}% - 104px), calc(100% - 13rem))` }}>
          <p className="mb-1 font-bold">{etiquetaPeriodo(dias[activo])}</p>
          {series.map((s) => (
            <p key={s.label} className="flex items-center gap-2"><span aria-hidden className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} /><span className="flex-1">{s.label}</span><strong className="tabular-nums">{s.valores[activo]}</strong></p>
          ))}
        </div>
      )}
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map((s) => <li key={s.label} className="flex items-center gap-2"><span aria-hidden className="h-1 w-5 rounded" style={{ background: s.color }} />{s.label}</li>)}
      </ul>
    </div>
  );
}
