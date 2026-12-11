import { memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { geoAlbersUsa, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import { Download, Info, Table2 } from 'lucide-react';
import { loadCounties, loadStates } from '../data/load.js';
import { formatFor } from '../data/stats.js';

// ---- shared pieces ---------------------------------------------------------------------------------------------
export const CAT = ['var(--flood)', 'var(--amber)', 'var(--lav)', 'var(--accent)', 'var(--coral)', 'var(--snow)'];

function useTip() {
  const [tip, setTip] = useState(null);
  const show = (e, html, el) => {
    let x; let y;
    if (e && 'clientX' in e && e.clientX) { x = e.clientX; y = e.clientY; } else if (el) {
      const r = el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top;
    }
    setTip({ x, y, html });
  };
  const node = tip ? (
    <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 300), top: Math.max(8, tip.y - 12) }}>{tip.html}</div>
  ) : null;
  return { show, hide: () => setTip(null), node };
}

function toCSV(rows, columns) {
  const esc = (v) => (v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(','))].join('\n');
}

export function download(name, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataTable({ rows, columns, selected, selKey, max = 400 }) {
  return (
    <div className="table-wrap" role="region" aria-label="Data table" tabIndex={0}>
      <table className="table">
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col" className={c.num ? 'r' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.slice(0, max).map((r, i) => (
            <tr key={i} className={selKey && selected !== undefined && String(r[selKey]) === String(selected) ? 'sel' : ''}>
              {columns.map((c) => <td key={c.key} className={c.num ? 'r' : ''}>{c.format ? c.format(r[c.key], r) : r[c.key] ?? '—'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Title, finding, the chart, then source and period; a table toggle and CSV download for every chart.
export function ChartFrame({ title, finding, meaning, source, period, rows, columns, csv, children, actions, selected, selKey, explain }) {
  const [table, setTable] = useState(false);
  const id = useId();
  return (
    <figure className="chart card" aria-labelledby={`${id}-t`} style={{ margin: 0 }}>
      <div className="chart-head">
        <div className="stack" style={{ gap: 2 }}>
          <h3 className="chart-title" id={`${id}-t`}>{title}</h3>
          {finding && <p className="chart-finding">{finding}</p>}
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          {actions}
          {rows && columns && (
            <>
              <button type="button" className="btn sm ghost" aria-pressed={table} onClick={() => setTable((t) => !t)} title="Show the data as a table">
                <Table2 size={16} strokeWidth={1.5} aria-hidden="true" /><span className="hide-sm">Table</span>
              </button>
              <button type="button" className="btn sm ghost icon" title="Download CSV" aria-label={`Download ${title} as CSV`}
                onClick={() => download(`accessrescue_${csv || title.toLowerCase().replace(/\W+/g, '_')}.csv`, toCSV(rows, columns))}>
                <Download size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </>
          )}
        </div>
      </div>
      {table && rows ? <DataTable rows={rows} columns={columns} selected={selected} selKey={selKey} /> : children}
      {meaning && <p className="small text-2">{meaning}</p>}
      {explain && (
        <details className="more"><summary><Info size={14} strokeWidth={1.5} aria-hidden="true" style={{ verticalAlign: '-2px' }} /> How to read this</summary>
          <p className="small text-2">{explain}</p></details>
      )}
      {(source || period) && (
        <figcaption className="chart-foot">
          <span className="chip data">Historical data</span>
          {source && <span>{source}</span>}
          {period && <span>· {period}</span>}
        </figcaption>
      )}
    </figure>
  );
}

// Keyboard roving over marks: arrows move, Enter/Space selects, Escape clears the tooltip.
function useRoving(count, onPick, describe, tip, refs) {
  const [active, setActive] = useState(-1);
  const onKeyDown = (e) => {
    if (!count) return;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      const next = active < 0 ? 0 : (active + step + count) % count;
      setActive(next);
      tip.show(null, describe(next), refs.current[next]);
    } else if ((e.key === 'Enter' || e.key === ' ') && active >= 0 && onPick) {
      e.preventDefault(); onPick(active);
    } else if (e.key === 'Escape') { tip.hide(); setActive(-1); }
  };
  return { active, setActive, onKeyDown, onBlur: () => { tip.hide(); setActive(-1); } };
}

// ---- horizontal ranking (the dashboard's lead bar) --------------------------------------------------------------
export const BarRank = memo(function BarRank({ rows, x, y, selected, onPick, format, label, height }) {
  const fmt = format || formatFor(y);
  const tip = useTip();
  const refs = useRef([]);
  const max = Math.max(...rows.map((r) => r[y] ?? 0), 0) || 1;
  const rowH = 24;
  const H = height || rows.length * rowH + 8;
  const W = 640;
  const left = Math.min(180, 12 + Math.max(...rows.map((r) => String(r[x]).length)) * 7);
  const describe = (i) => <><b>{rows[i][x]}</b><br />{label}: {fmt(rows[i][y])}{onPick ? <><br /><span className="muted">Enter or click to select</span></> : null}</>;
  const rov = useRoving(rows.length, onPick ? (i) => onPick(rows[i][x]) : null, describe, tip, refs);
  return (
    <div className="plot" tabIndex={0} role="group" aria-label={`${label} ranking, ${rows.length} bars. Use arrow keys to read values${onPick ? ', Enter to select' : ''}.`}
      onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-hidden="true">
        {rows.map((r, i) => {
          const v = r[y] ?? 0;
          const w = Math.max(2, ((W - left - 90) * v) / max);
          const sel = selected !== undefined && String(r[x]) === String(selected);
          const lead = i === 0;
          return (
            <g key={r[x]} ref={(el) => { refs.current[i] = el; }} className={onPick ? 'mark' : undefined}
              onMouseMove={(e) => tip.show(e, describe(i))} onMouseLeave={tip.hide} onClick={onPick ? () => onPick(r[x]) : undefined}
              opacity={rov.active >= 0 && rov.active !== i ? 0.55 : 1}>
              <rect x={0} y={i * rowH} width={W} height={rowH} fill="transparent" />
              <text x={left - 8} y={i * rowH + 16} textAnchor="end" className={sel ? 'label-strong' : undefined}>{r[x]}</text>
              <rect x={left} y={i * rowH + 5} width={w} height={14} rx={3}
                fill={sel ? 'var(--accent)' : lead && (selected === undefined || selected === 'All') ? 'var(--accent)' : 'var(--text-2)'}
                opacity={sel || (lead && (selected === undefined || selected === 'All')) ? 1 : 0.45} />
              {(sel || lead) && <text x={left + w + 6} y={i * rowH + 16} className="label-strong">{fmt(v)}</text>}
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
});

// ---- vertical bars, optionally grouped --------------------------------------------------------------------------
export const Bars = memo(function Bars({ rows, x, y, series, format, label, colors, highlight, order }) {
  const fmt = format || formatFor(y);
  const tip = useTip();
  const refs = useRef([]);
  const cats = order || [...new Set(rows.map((r) => r[x]))];
  const groups = series ? [...new Set(rows.map((r) => r[series]))] : [null];
  const max = Math.max(...rows.map((r) => r[y] ?? 0), 0) * 1.12 || 1;
  const W = 640; const H = 260; const top = 16; const bottom = 40; const left = 44;
  const bw = (W - left) / cats.length;
  const inner = Math.min(56, (bw * 0.7) / groups.length);
  const flat = [];
  cats.forEach((c, ci) => groups.forEach((g, gi) => {
    const r = rows.find((row) => row[x] === c && (!series || row[series] === g));
    if (r) flat.push({ r, ci, gi });
  }));
  const describe = (i) => <><b>{flat[i].r[x]}</b>{series && <> · {flat[i].r[series]}</>}<br />{label}: {fmt(flat[i].r[y])}</>;
  const rov = useRoving(flat.length, null, describe, tip, refs);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  return (
    <div className="stack">
      {series && (
        <div className="legend">{groups.map((g, i) => <span key={g}><i className="dot" style={{ background: (colors || CAT)[i % CAT.length] }} />{g}</span>)}</div>
      )}
      <div className="plot" tabIndex={0} role="group" aria-label={`${label}, ${flat.length} bars. Use arrow keys to read values.`} onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {ticks.map((t) => {
            const yy = top + (H - top - bottom) * (1 - t / max);
            return <g key={t}><line className="grid-line" x1={left} x2={W} y1={yy} y2={yy} /><text x={left - 6} y={yy + 4} textAnchor="end">{fmt(t)}</text></g>;
          })}
          {flat.map(({ r, ci, gi }, i) => {
            const v = r[y] ?? 0;
            const h = ((H - top - bottom) * v) / max;
            const xx = left + ci * bw + (bw - inner * groups.length) / 2 + gi * inner;
            const color = series ? (colors || CAT)[gi % CAT.length] : highlight !== undefined && r[x] === highlight ? 'var(--accent)' : 'var(--text-2)';
            return (
              <g key={i} ref={(el) => { refs.current[i] = el; }} onMouseMove={(e) => tip.show(e, describe(i))} onMouseLeave={tip.hide}
                opacity={rov.active >= 0 && rov.active !== i ? 0.5 : 1}>
                <rect x={xx + 1} y={H - bottom - h} width={inner - 2} height={Math.max(1, h)} rx={3} fill={color}
                  opacity={series || (highlight !== undefined && r[x] === highlight) ? 1 : 0.6} />
                {!series && cats.length <= 6 && <text x={xx + inner / 2} y={H - bottom - h - 6} textAnchor="middle" className="label-strong">{fmt(v)}</text>}
              </g>
            );
          })}
          {cats.map((c, ci) => <text key={c} x={left + ci * bw + bw / 2} y={H - bottom + 16} textAnchor="middle">{String(c).length > 14 ? String(c).slice(0, 13) + '…' : c}</text>)}
        </svg>
      </div>
      {tip.node}
    </div>
  );
});

// ---- line -------------------------------------------------------------------------------------------------------
export const LineChart = memo(function LineChart({ rows, x, y, format, label, xLabel, marker }) {
  const fmt = format || formatFor(y);
  const tip = useTip();
  const refs = useRef([]);
  const W = 640; const H = 240; const top = 16; const bottom = 32; const left = 64; const right = 64;
  const vals = rows.map((r) => r[y]).filter((v) => v !== null && v !== undefined);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const pad = (hi - lo) * 0.15 || hi * 0.05 || 1;
  const y0 = lo - pad; const y1 = hi + pad;
  const px = (i) => left + ((W - left - right) * i) / Math.max(1, rows.length - 1);
  const py = (v) => top + (H - top - bottom) * (1 - (v - y0) / (y1 - y0));
  const d = rows.map((r, i) => `${i ? 'L' : 'M'}${px(i)},${py(r[y])}`).join('');
  const describe = (i) => <><b>{rows[i][xLabel || x]}</b><br />{label}: {fmt(rows[i][y])}</>;
  const rov = useRoving(rows.length, null, describe, tip, refs);
  const ticks = [0, 0.5, 1].map((t) => y0 + t * (y1 - y0));
  return (
    <div className="plot" tabIndex={0} role="group" aria-label={`${label} over time, ${rows.length} points. Use arrow keys to read values.`} onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {ticks.map((t) => <g key={t}><line className="grid-line" x1={left} x2={W - right} y1={py(t)} y2={py(t)} /><text x={left - 8} y={py(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
        {marker !== undefined && rows.findIndex((r) => r[x] === marker) >= 0 && (
          <line x1={px(rows.findIndex((r) => r[x] === marker))} x2={px(rows.findIndex((r) => r[x] === marker))} y1={top} y2={H - bottom} stroke="var(--line-strong)" strokeDasharray="3 4" />
        )}
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {rows.map((r, i) => (
          <g key={i} ref={(el) => { refs.current[i] = el; }} onMouseMove={(e) => tip.show(e, describe(i))} onMouseLeave={tip.hide}>
            <circle cx={px(i)} cy={py(r[y])} r={rov.active === i ? 6 : 4} fill="var(--card)" stroke="var(--accent)" strokeWidth={2} />
            <rect x={px(i) - 12} y={top} width={24} height={H - top - bottom} fill="transparent" />
          </g>
        ))}
        {rows.map((r, i) => (i % Math.ceil(rows.length / 6) === 0 || i === rows.length - 1) && <text key={`t${i}`} x={px(i)} y={H - 10} textAnchor="middle">{r[xLabel || x]}</text>)}
        {rows.length > 0 && <text x={px(rows.length - 1) + 8} y={py(rows[rows.length - 1][y]) + 4} className="label-strong">{fmt(rows[rows.length - 1][y])}</text>}
      </svg>
      {tip.node}
    </div>
  );
});

// ---- scatter ----------------------------------------------------------------------------------------------------
export const Scatter = memo(function Scatter({ rows, x, y, name, color, xLabel, yLabel, logX, highlight, onPick, palette, domain }) {
  const tip = useTip();
  const refs = useRef([]);
  const W = 640; const H = 320; const top = 16; const bottom = 40; const left = 56; const right = 16;
  const pts = rows.filter((r) => r[x] != null && r[y] != null && (!logX || r[x] > 0));
  const fx = (v) => (logX ? Math.log10(v) : v);
  const xs = pts.map((r) => fx(r[x])); const ys = pts.map((r) => r[y]);
  const x0 = Math.min(...xs); const x1 = Math.max(...xs); const y0 = Math.min(0, Math.min(...ys)); const y1 = Math.max(...ys) * 1.05;
  const px = (v) => left + ((W - left - right) * (fx(v) - x0)) / (x1 - x0 || 1);
  const py = (v) => top + (H - top - bottom) * (1 - (v - y0) / (y1 - y0 || 1));
  const groups = color ? (domain || [...new Set(pts.map((r) => r[color]))]) : [];
  const fxx = formatFor(x); const fyy = formatFor(y);
  const describe = (i) => <><b>{pts[i][name]}</b><br />{xLabel}: {fxx(pts[i][x])}<br />{yLabel}: {fyy(pts[i][y])}{color && <><br />{pts[i][color]}</>}</>;
  const rov = useRoving(pts.length, onPick ? (i) => onPick(pts[i][name]) : null, describe, tip, refs);
  const xt = [0, 0.5, 1].map((t) => x0 + t * (x1 - x0));
  return (
    <div className="stack">
      {color && <div className="legend">{groups.map((g, i) => <span key={g}><i className="dot" style={{ background: (palette || CAT)[i % CAT.length] }} />{g}</span>)}</div>}
      <div className="plot" tabIndex={0} role="group" aria-label={`Scatter of ${yLabel} against ${xLabel}, ${pts.length} points. Arrow keys read points.`} onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {[0, 0.5, 1].map((t) => { const v = y0 + t * (y1 - y0); return <g key={t}><line className="grid-line" x1={left} x2={W - right} y1={py(v)} y2={py(v)} /><text x={left - 6} y={py(v) + 4} textAnchor="end">{fyy(v)}</text></g>; })}
          {xt.map((t) => <text key={t} x={left + ((W - left - right) * (t - x0)) / (x1 - x0 || 1)} y={H - 20} textAnchor="middle">{fxx(logX ? 10 ** t : t)}</text>)}
          <text x={W - right} y={H - 4} textAnchor="end">{xLabel}{logX ? ' (log scale)' : ''}</text>
          {pts.map((r, i) => {
            const hl = highlight && String(r[name]) === String(highlight);
            const fill = color ? (palette || CAT)[groups.indexOf(r[color]) % CAT.length] : hl ? 'var(--accent)' : 'var(--text-2)';
            return (
              <circle key={i} ref={(el) => { refs.current[i] = el; }} cx={px(r[x])} cy={py(r[y])} r={hl || rov.active === i ? 7 : 4.5} fill={fill}
                opacity={color || hl ? 0.9 : 0.55} stroke={hl || rov.active === i ? 'var(--text)' : 'none'} strokeWidth={1.5}
                className={onPick ? 'mark' : undefined} onClick={onPick ? () => onPick(r[name]) : undefined}
                onMouseMove={(e) => tip.show(e, describe(i))} onMouseLeave={tip.hide} />
            );
          })}
        </svg>
      </div>
      {tip.node}
    </div>
  );
});

// ---- heatmap ----------------------------------------------------------------------------------------------------
// Greedy word wrap into at most two lines; the second line ends with an ellipsis if the label is still too long.
function wrapLabel(text, max) {
  const words = text.split(' ');
  const lines = [''];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (!cur || (cur + ' ' + w).length <= max) lines[lines.length - 1] = cur ? `${cur} ${w}` : w;
    else lines.push(w);
  }
  if (lines.length <= 2) return lines.map((l) => (l.length > max ? `${l.slice(0, max - 1)}…` : l));
  const second = lines.slice(1).join(' ');
  return [lines[0].length > max ? `${lines[0].slice(0, max - 1)}…` : lines[0], second.length > max ? `${second.slice(0, max - 1)}…` : second];
}

export const Heatmap = memo(function Heatmap({ rows, cols, cell, rowLabel, colLabels, format, diverging, onPickRow, selectedRow }) {
  const tip = useTip();
  const refs = useRef([]);
  const vals = rows.flatMap((r) => cols.map((c) => cell(r, c))).filter((v) => v != null);
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  // Labels wrap to at most two lines and the margins follow them, so long profile names are never clipped.
  const CH = 6.8; const LINE = 14;
  const W = 960;
  const rowLines = rows.map((r) => wrapLabel(String(r[rowLabel]), 30));
  const left = Math.min(300, Math.max(48, ...rowLines.flat().map((l) => l.length * CH)) + 16);
  const cw = (W - left) / cols.length;
  const colLines = colLabels.map((c) => wrapLabel(c, Math.max(4, Math.floor((cw - 8) / CH))));
  const top = 12 + Math.max(...colLines.map((l) => l.length)) * LINE;
  const ch = Math.max(26, Math.max(...rowLines.map((l) => l.length)) * LINE + 10);
  const H = top + rows.length * ch + 8;
  const color = (v) => {
    if (v == null) return 'var(--raised)';
    if (diverging) {
      const m = Math.max(Math.abs(lo), Math.abs(hi)) || 1;
      const t = Math.round((Math.abs(v) / m) * 85);
      return `color-mix(in srgb, ${v >= 0 ? 'var(--amber)' : 'var(--flood)'} ${t}%, var(--raised))`;
    }
    const t = Math.round(((v - lo) / (hi - lo || 1)) * 85 + 10);
    return `color-mix(in srgb, var(--accent) ${t}%, var(--raised))`;
  };
  const flat = rows.flatMap((r, ri) => cols.map((c, ci) => ({ r, ri, c, ci })));
  const describe = (i) => <><b>{flat[i].r[rowLabel]}</b> · {colLabels[flat[i].ci]}<br />{format(cell(flat[i].r, flat[i].c))}</>;
  const rov = useRoving(flat.length, onPickRow ? (i) => onPickRow(flat[i].r[rowLabel]) : null, describe, tip, refs);
  return (
    <div className="plot" tabIndex={0} role="group" aria-label="Heatmap. Arrow keys read cells." onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {colLines.map((lines, ci) => (
          <text key={colLabels[ci]} x={left + ci * cw + cw / 2} y={top - 8 - (lines.length - 1) * LINE} textAnchor="middle">
            {lines.map((l, k) => <tspan key={k} x={left + ci * cw + cw / 2} dy={k ? LINE : 0}>{l}</tspan>)}
          </text>
        ))}
        {flat.map(({ r, ri, c, ci }, i) => (
          <g key={i} ref={(el) => { refs.current[i] = el; }} onMouseMove={(e) => tip.show(e, describe(i))} onMouseLeave={tip.hide}
            className={onPickRow ? 'mark' : undefined} onClick={onPickRow ? () => onPickRow(r[rowLabel]) : undefined}>
            <rect x={left + ci * cw + 1} y={top + ri * ch + 1} width={cw - 2} height={ch - 2} rx={3} fill={color(cell(r, c))}
              stroke={rov.active === i || String(r[rowLabel]) === String(selectedRow) ? 'var(--text)' : 'none'} />
          </g>
        ))}
        {rowLines.map((lines, ri) => (
          <text key={ri} x={left - 10} y={top + ri * ch + ch / 2 + 4 - ((lines.length - 1) * LINE) / 2} textAnchor="end"
            className={String(rows[ri][rowLabel]) === String(selectedRow) ? 'label-strong' : undefined}>
            {lines.map((l, k) => <tspan key={k} x={left - 10} dy={k ? LINE : 0}>{l}</tspan>)}
          </text>
        ))}
      </svg>
      {tip.node}
    </div>
  );
});

// ---- box plot (IQR summaries) -------------------------------------------------------------------------------------
export function BoxPlot({ boxes, unit = '' }) {
  const tip = useTip();
  const W = 640; const H = 70 * boxes.length + 30; const left = 90; const right = 24;
  const lo = Math.min(...boxes.map((b) => b.lower_whisker ?? b.q1)); const hi = Math.max(...boxes.map((b) => b.upper_whisker ?? b.q3));
  const px = (v) => left + ((W - left - right) * (v - lo)) / (hi - lo || 1);
  return (
    <div className="plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={boxes.map((b) => `${b.stage}: median ${b.median}${unit}, middle half ${b.q1} to ${b.q3}`).join('; ')}>
        {boxes.map((b, i) => {
          const y = 20 + i * 70;
          const c = b.stage === 'Silver' ? 'var(--accent)' : 'var(--text-2)';
          return (
            <g key={b.stage} onMouseMove={(e) => tip.show(e, <><b>{b.stage}</b><br />Median {b.median}{unit} · Q1 {b.q1} · Q3 {b.q3}<br />Whiskers {b.lower_whisker} to {b.upper_whisker}</>)} onMouseLeave={tip.hide}>
              <text x={left - 10} y={y + 26} textAnchor="end" className="label-strong">{b.stage}</text>
              <line x1={px(b.lower_whisker)} x2={px(b.upper_whisker)} y1={y + 22} y2={y + 22} stroke={c} />
              <rect x={px(b.q1)} y={y + 6} width={Math.max(2, px(b.q3) - px(b.q1))} height={32} rx={4} fill="var(--raised-2)" stroke={c} strokeWidth={1.5} />
              <line x1={px(b.median)} x2={px(b.median)} y1={y + 6} y2={y + 38} stroke={c} strokeWidth={2.5} />
              <text x={px(b.lower_whisker)} y={y + 56} textAnchor="middle">{b.lower_whisker}</text>
              <text x={px(b.upper_whisker)} y={y + 56} textAnchor="middle">{b.upper_whisker}</text>
            </g>
          );
        })}
      </svg>
      {tip.node}
    </div>
  );
}

// ---- state choropleth ---------------------------------------------------------------------------------------------
export const FIPS = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', 10: 'DE', 11: 'DC', 12: 'FL', 13: 'GA', 15: 'HI', 16: 'ID', 17: 'IL', 18: 'IN', 19: 'IA', 20: 'KS', 21: 'KY', 22: 'LA', 23: 'ME', 24: 'MD', 25: 'MA', 26: 'MI', 27: 'MN', 28: 'MS', 29: 'MO', 30: 'MT', 31: 'NE', 32: 'NV', 33: 'NH', 34: 'NJ', 35: 'NM', 36: 'NY', 37: 'NC', 38: 'ND', 39: 'OH', 40: 'OK', 41: 'OR', 42: 'PA', 44: 'RI', 45: 'SC', 46: 'SD', 47: 'TN', 48: 'TX', 49: 'UT', 50: 'VT', 51: 'VA', 53: 'WA', 54: 'WV', 55: 'WI', 56: 'WY', 60: 'AS', 66: 'GU', 69: 'MP', 72: 'PR', 78: 'VI' };

function useGeo(kind) {
  const [geo, setGeo] = useState(null);
  useEffect(() => {
    let alive = true;
    (kind === 'counties' ? loadCounties() : loadStates()).then((topo) => {
      if (!alive) return;
      const obj = kind === 'counties' ? topo.objects.counties : topo.objects.states;
      setGeo(feature(topo, obj).features);
    });
    return () => { alive = false; };
  }, [kind]);
  return geo;
}

const projection = geoAlbersUsa().scale(1180).translate([480, 300]);
const pathGen = geoPath(projection);

export const StateMap = memo(function StateMap({ rows, value, selected, onPick, format, label, categorical, palette, domain }) {
  const geo = useGeo('states');
  const tip = useTip();
  const fmt = format || formatFor(value);
  const by = useMemo(() => Object.fromEntries(rows.map((r) => [r.state, r])), [rows]);
  const vals = rows.map((r) => r[value]).filter((v) => v != null && typeof v === 'number');
  const lo = Math.min(...vals); const hi = Math.max(...vals);
  const cats = categorical ? (domain || [...new Set(rows.map((r) => r[value]).filter(Boolean))].sort()) : [];
  const fill = (v) => {
    if (v == null) return 'var(--raised)';
    if (categorical) return (palette || CAT)[cats.indexOf(v) % CAT.length];
    const t = Math.round(((v - lo) / (hi - lo || 1)) * 80 + 12);
    return `color-mix(in srgb, var(--amber) ${t}%, var(--raised))`;
  };
  const drawn = geo ? geo.filter((f) => FIPS[f.id] && pathGen(f)) : [];
  const order = drawn.map((f) => FIPS[f.id]).sort();
  const refs = useRef({});
  const describe = (code) => { const r = by[code]; return <><b>{code}</b><br />{label}: {r ? (categorical ? r[value] : fmt(r[value])) : 'not published'}</>; };
  const rov = useRoving(order.length, onPick ? (i) => onPick(order[i]) : null, (i) => describe(order[i]), tip, { current: order.map((c) => refs.current[c]) });
  const offMap = rows.filter((r) => !order.includes(r.state)).map((r) => `${r.state} ${categorical ? r[value] : fmt(r[value])}`);
  return (
    <div className="stack">
      {categorical ? (
        <div className="legend">{cats.map((c, i) => <span key={c}><i className="dot" style={{ background: (palette || CAT)[i % CAT.length] }} />{c}</span>)}</div>
      ) : vals.length > 0 && (
        <div className="legend"><span>{fmt(lo)}</span><span style={{ width: 120, height: 8, borderRadius: 4, background: 'linear-gradient(90deg, color-mix(in srgb, var(--amber) 12%, var(--raised)), var(--amber))' }} /><span>{fmt(hi)}</span></div>
      )}
      <div className="plot" tabIndex={0} role="group" aria-label={`Map of ${label} by state. Arrow keys move through states alphabetically${onPick ? ', Enter selects a state' : ''}.`}
        onKeyDown={rov.onKeyDown} onBlur={rov.onBlur}>
        <svg viewBox="0 0 960 600" aria-hidden="true">
          {!geo && <text x={480} y={300} textAnchor="middle">Loading map</text>}
          {drawn.map((f) => {
            const code = FIPS[f.id];
            const r = by[code];
            const sel = code === selected;
            const act = order[rov.active] === code;
            return (
              <path key={f.id} ref={(el) => { refs.current[code] = el; }} d={pathGen(f)} fill={fill(r?.[value])} stroke={sel || act ? 'var(--text)' : 'var(--bg)'} strokeWidth={sel || act ? 2.5 : 0.8}
                className={onPick ? 'mark' : undefined} onClick={onPick ? () => onPick(code) : undefined}
                onMouseMove={(e) => tip.show(e, describe(code))} onMouseLeave={tip.hide} />
            );
          })}
        </svg>
      </div>
      {offMap.length > 0 && <p className="xs muted">Not drawn on this map: {offMap.join(' · ')}</p>}
      {tip.node}
    </div>
  );
});

export const CountyMap = memo(function CountyMap({ rows, value, palette, domain }) {
  const geo = useGeo('counties');
  const tip = useTip();
  const by = useMemo(() => Object.fromEntries(rows.map((r) => [r.county_fips, r])), [rows]);
  const cats = domain || [...new Set(rows.map((r) => r[value]))].sort();
  const drawn = geo ? geo.filter((f) => by[f.id] && pathGen(f)) : [];
  return (
    <div className="stack">
      <div className="legend">{cats.map((c, i) => <span key={c}><i className="dot" style={{ background: (palette || CAT)[i % CAT.length] }} />{c}</span>)}</div>
      <svg viewBox="0 0 960 600" role="img" aria-label={`County map coloured by ${value}. The table view lists every county.`}>
        {!geo && <text x={480} y={300} textAnchor="middle" fill="var(--muted)">Loading county outlines</text>}
        {drawn.map((f) => {
          const r = by[f.id];
          return <path key={f.id} d={pathGen(f)} fill={(palette || CAT)[cats.indexOf(r[value]) % CAT.length]} stroke="var(--bg)" strokeWidth={0.2}
            onMouseMove={(e) => tip.show(e, <><b>{r.county_label}</b><br />{r[value]}</>)} onMouseLeave={tip.hide} />;
        })}
      </svg>
      <p className="xs muted">{drawn.length.toLocaleString('en-US')} of {rows.length.toLocaleString('en-US')} counties in this view have outlines in the map file. The table keeps every county.</p>
      {tip.node}
    </div>
  );
});
