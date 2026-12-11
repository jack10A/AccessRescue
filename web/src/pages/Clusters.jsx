import { useMemo, useState } from 'react';
import { useFilters } from '../store.jsx';
import { fmt } from '../data/stats.js';
import { Bars, CAT, ChartFrame, CountyMap, DataTable, Heatmap, Scatter, StateMap } from '../components/charts.jsx';
import { DataChip, Section, Seg, Stat } from '../components/ui.jsx';
import { WithData } from './common.jsx';

const FEATURE = { avg_dependent: 'Average beneficiaries', avg_rate: 'Average rate', peak_dependent: 'Peak beneficiaries', std_dependent: 'Monthly variation', growth_pct: 'Growth',
  mobility_pct: 'Mobility', hearing_pct: 'Hearing', vision_pct: 'Vision', cognitive_pct: 'Cognitive', cost_barrier_pct: 'Cost barrier', dependency_rate: 'Dependency rate', annual_growth_pct: 'Annual growth' };

// Profiles are hubs on a ring; members sit around their hub. Layout is deterministic.
function Network({ profiles, members, selected, onPick, onMember, memberKey, chosen }) {
  const W = 960; const H = 520; const cx = W / 2; const cy = H / 2;
  const R = profiles.length > 3 ? 175 : 150;
  const hubs = profiles.map((p, i) => {
    const a = (2 * Math.PI * i) / profiles.length - Math.PI / 2;
    return { ...p, x: cx + R * Math.cos(a) * 1.5, y: cy + R * 0.82 * Math.sin(a), color: CAT[i % CAT.length] };
  });
  const maxSize = Math.max(...profiles.map((p) => p.size));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Network of community profiles. Each hub is a profile; select one to see its members.">
      {hubs.map((h) => {
        const ms = members.filter((m) => m.profile === h.profile);
        const shown = ms.slice(0, 40);
        return (
          <g key={h.profile}>
            {shown.map((m, k) => {
              const a = (2 * Math.PI * k) / Math.max(shown.length, 1);
              const rr = 62 + (k % 3) * 16;
              const x = h.x + rr * Math.cos(a); const y = h.y + rr * Math.sin(a);
              const on = selected === h.profile;
              const isChosen = chosen && String(m[memberKey]) === String(chosen);
              return (
                <g key={m[memberKey]} opacity={selected && !on ? 0.25 : 1}>
                  <line x1={h.x} y1={h.y} x2={x} y2={y} stroke={h.color} strokeOpacity=".25" />
                  {onMember ? (
                    <g role="button" tabIndex={on ? 0 : -1} className="clickable" aria-label={`${m.label}, ${h.profile}`} onClick={() => onMember(m[memberKey])}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMember(m[memberKey]); } }}>
                      <circle className="hit" cx={x} cy={y} r={11} fill="transparent" />
                      <circle cx={x} cy={y} r={isChosen ? 9 : 7} fill={h.color} stroke={isChosen ? 'var(--text)' : 'none'} strokeWidth="2" />
                      {shown.length <= 20 && <text x={x} y={y - 11} textAnchor="middle" fontSize="11" fill="var(--text-2)">{m.label}</text>}
                    </g>
                  ) : <circle cx={x} cy={y} r={4} fill={h.color} />}
                </g>
              );
            })}
            <g role="button" tabIndex={0} className="clickable" aria-pressed={selected === h.profile} aria-label={`${h.profile}: ${h.size} members`}
              onClick={() => onPick(selected === h.profile ? null : h.profile)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(selected === h.profile ? null : h.profile); } }}>
              <circle className="hit" cx={h.x} cy={h.y} r={32 + 8} fill="transparent" />
              <circle cx={h.x} cy={h.y} r={18 + 22 * Math.sqrt(h.size / maxSize)} fill="var(--card)" stroke={h.color} strokeWidth={selected === h.profile ? 3 : 1.5} />
              <text x={h.x} y={h.y + 5} textAnchor="middle" fontSize="14" fill="var(--text)" className="num">{h.size.toLocaleString('en-US')}</text>
            </g>
          </g>
        );
      })}
    </svg>
  );
}

function View({ data }) {
  const { filters, set } = useFilters();
  const [level, setLevel] = useState('state');
  const [sel, setSel] = useState(null);
  const c = data.clusters[level];
  const m = c.model;
  const profiles = [...c.profiles].sort((a, b) => b.size - a.size);
  const order = profiles.map((p) => p.profile);   // one colour per profile on every chart, matching the network
  const members = useMemo(() => {
    if (level === 'state') return c.assignments.map((a) => ({ ...a, label: a.state }));
    return c.assignments.filter((a) => filters.state === 'All' || a.state === filters.state).sort((a, b) => b.avg_dependent - a.avg_dependent).map((a) => ({ ...a, label: a.county_label }));
  }, [c, level, filters.state]);
  const features = m.features;
  const inSel = sel ? members.filter((x) => x.profile === sel) : [];
  const silRows = c.scores.map((s) => ({ k: `K = ${s.k}`, silhouette: s.silhouette, smallest: s.smallest }));
  const sizeRows = profiles.map((p) => ({ profile: p.profile, size: p.size }));
  const pickState = (code) => set({ state: code === filters.state ? 'All' : code });
  const memberCols = level === 'state'
    ? [{ key: 'state', label: 'State' }, { key: 'profile', label: 'Profile' }, ...features.map((f) => ({ key: f, label: FEATURE[f], num: true, format: f === 'dependency_rate' ? fmt.pct2 : f === 'annual_growth_pct' ? (v) => fmt.signed(v) : fmt.pct1 }))]
    : [{ key: 'county_label', label: 'County' }, { key: 'state', label: 'State' }, { key: 'profile', label: 'Profile' }, { key: 'avg_dependent', label: 'Average beneficiaries', num: true, format: fmt.int }, { key: 'avg_rate', label: 'Average rate', num: true, format: fmt.pct2 }, { key: 'growth_pct', label: 'Growth', num: true, format: (v) => fmt.signed(v) }];
  return (
    <>
      <Section title="Community support network" chips={<DataChip>Spark MLlib K-Means</DataChip>}
        intro={level === 'state' ? 'States grouped by their disability profile and equipment dependency. Select a profile hub, then a state to filter the rest of the site.' : `Counties grouped by the size, rate and trend of their emPOWER series${filters.state !== 'All' ? `, showing ${filters.state}` : ''}. The largest 40 members per profile are drawn; the table lists all.`}
        actions={<Seg label="Level" value={level} onChange={(v) => { setLevel(v); setSel(null); }} options={[{ value: 'state', label: 'States' }, { value: 'county', label: 'Counties' }]} />}>
        <div className="grid g-wide" style={{ alignItems: 'start' }}>
          <div className="card" style={{ padding: 8 }}>
            <Network profiles={profiles} members={members} selected={sel} onPick={setSel} memberKey={level === 'state' ? 'state' : 'county_fips'}
              onMember={level === 'state' ? pickState : null} chosen={filters.state} />
            <div className="row" role="group" aria-label="Profiles" style={{ padding: 8, gap: 8 }}>
              {profiles.map((p, i) => {
                const total = members.filter((x) => x.profile === p.profile).length;
                return (
                  <button key={p.profile} type="button" className="btn sm ghost" aria-pressed={sel === p.profile} onClick={() => setSel(sel === p.profile ? null : p.profile)}>
                    <i className="dot" style={{ background: CAT[i % CAT.length] }} aria-hidden="true" />{p.profile}
                    <span className="muted num">{total > 40 ? `40 of ${total.toLocaleString('en-US')} drawn` : p.size.toLocaleString('en-US')}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="stack">
            <div className="grid g2">
              <Stat label="Profiles (K)" value={m.k} note={`${fmt.int(Number(m.n))} ${level === 'state' ? 'states and territories' : 'counties'}`} />
              <Stat label="Silhouette" value={Number(m.silhouette).toFixed(3)} note="Separation, −1 to 1" />
              <Stat label="Seed agreement" value={`${Math.round(100 * m.seed_agreement)}%`} note="Same grouping across random starts" />
              <Stat label="Features" value={features.length} note="Standardized before clustering" />
            </div>
            <article className="card stack" aria-live="polite">
              <h3 className="chart-title">{sel || 'Select a profile'}</h3>
              {sel ? (
                <>
                  <p className="small">{inSel.length.toLocaleString('en-US')} members{level === 'county' && filters.state !== 'All' ? ` in ${filters.state}` : ''}. Centre, compared with the average:</p>
                  <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
                    {features.map((f) => {
                      const v = c.centers.find((x) => x.profile === sel)?.[f];
                      return v == null ? null : <li key={f}>{FEATURE[f]}: {v > 0.5 ? 'well above' : v > 0.15 ? 'above' : v < -0.5 ? 'well below' : v < -0.15 ? 'below' : 'near'} average <span className="muted num">({v >= 0 ? '+' : ''}{v.toFixed(2)} SD)</span></li>;
                    })}
                  </ul>
                  <p className="xs muted">Members: {inSel.slice(0, 12).map((x) => x.label).join(', ')}{inSel.length > 12 ? '…' : ''}</p>
                </>
              ) : <p className="small text-2">Each hub is one profile. Its size is the number of members. Profiles describe patterns in the data; they are not risk scores.</p>}
            </article>
          </div>
        </div>
      </Section>
      <Section title="How the model was chosen" chips={<DataChip />} intro={m.selection}>
        <div className="grid g2">
          <ChartFrame title="Silhouette by number of profiles" finding={`K = ${m.k} chosen at ${Number(m.silhouette).toFixed(3)}`} rows={silRows}
            columns={[{ key: 'k', label: 'K' }, { key: 'silhouette', label: 'Silhouette', num: true, format: fmt.num3 }, { key: 'smallest', label: 'Smallest cluster', num: true }]}
            explain="A higher silhouette means clearer separation. A model whose smallest cluster has one member scores high but is not useful, so the selection rule requires populated clusters.">
            <Bars rows={silRows} x="k" y="silhouette" label="Silhouette" format={fmt.num3} highlight={`K = ${m.k}`} />
          </ChartFrame>
          <ChartFrame title="Profile sizes" finding={`${profiles[0].profile} is the largest group`} rows={sizeRows} columns={[{ key: 'profile', label: 'Profile' }, { key: 'size', label: 'Members', num: true, format: fmt.int }]}>
            <Bars rows={sizeRows} x="profile" y="size" label="Members" format={fmt.int} highlight={sel || profiles[0].profile} />
          </ChartFrame>
        </div>
        <ChartFrame title="Standardized profile centres" finding="Amber is above average, blue below" rows={c.centers}
          columns={[{ key: 'profile', label: 'Profile' }, ...features.map((f) => ({ key: f, label: FEATURE[f], num: true, format: (v) => (v == null ? '—' : v.toFixed(2)) }))]}>
          <Heatmap rows={c.centers} cols={features} cell={(r, f) => r[f]} rowLabel="profile" colLabels={features.map((f) => FEATURE[f])} format={(v) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)} SD`)} diverging onPickRow={setSel} selectedRow={sel} />
        </ChartFrame>
        {level === 'state' ? (
          <div className="grid g2">
            <ChartFrame title="State profiles on the map" finding="Neighbouring states often share a profile" source="BRFSS + emPOWER" period="2022 to 2023">
              <StateMap rows={c.assignments} value="profile" categorical domain={order} selected={filters.state} onPick={pickState} label="Profile" />
            </ChartFrame>
            <ChartFrame title="Mobility against dependency rate" finding="Coloured by profile" rows={members} columns={memberCols}>
              <Scatter rows={members} x="mobility_pct" y="dependency_rate" name="state" color="profile" domain={order} xLabel="Mobility" yLabel="Dependency rate" highlight={filters.state} onPick={pickState} />
            </ChartFrame>
          </div>
        ) : (
          <div className="grid g2">
            <ChartFrame title="County profiles on the map" finding="Coloured by profile" source="HHS emPOWER" period="2022 to 2023 monthly series" rows={members} columns={memberCols}>
              <CountyMap rows={members} value="profile" domain={order} />
            </ChartFrame>
            <ChartFrame title="Size against rate" finding="Coloured by profile" rows={members} columns={memberCols}>
              <Scatter rows={members.slice(0, 1500)} x="avg_dependent" y="avg_rate" name="county_label" color="profile" domain={order} xLabel="Average beneficiaries" yLabel="Average rate" logX />
            </ChartFrame>
          </div>
        )}
        <DataTable rows={sel ? inSel : members} columns={memberCols} max={200} selected={level === 'state' ? filters.state : undefined} selKey={level === 'state' ? 'state' : undefined} />
        <p className="xs muted">Profiles summarise patterns in two years of published counts and survey estimates. They do not rank places by risk and should be checked with local partners.</p>
      </Section>
    </>
  );
}

export default function Clusters() {
  return <WithData names={['clusters']}>{(data) => <View data={data} />}</WithData>;
}
