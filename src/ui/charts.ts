import { h, svg, swatch } from './dom.ts';
import { longDate, percent } from './format.ts';

export interface Series { name: string; color: string; values: number[] }

/** Round axis steps covering a range: 1, 2 or 5 times a power of ten. */
export function ticks(min: number, max: number, count = 5): number[] {
  const raw = (max - min || Math.abs(max) || 1) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw)!;
  const first = Math.floor(min / step), last = Math.max(first + 1, Math.ceil(max / step)); // flat data still needs a range
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}

/** Lines over time with a crosshair. Works with a pointer, touch, or the arrow keys. */
export function lineChart(label: string, dates: string[], series: Series[], format: (v: number) => string, axis = format): HTMLElement {
  const height = 280, top = 12, bottom = 26, left = 58, right = 14;
  const plot = h('div', { class: 'plot' }), tooltip = h('div', { class: 'tooltip', hidden: true });
  const root = h('figure', { class: 'chart' },
    h('figcaption', { class: 'legend' }, series.map(s => h('span', null, swatch(s.color), s.name))), plot, tooltip);

  const all = series.flatMap(s => s.values), yTicks = ticks(Math.min(...all), Math.max(...all));
  const lo = yTicks[0]!, hi = yTicks.at(-1)!;
  let active = dates.length - 1;

  const draw = (width: number) => {
    const x = (i: number) => left + ((width - left - right) * i) / Math.max(1, dates.length - 1);
    const y = (v: number) => top + (height - top - bottom) * (1 - (v - lo) / (hi - lo));
    const text = (tx: number, ty: number, anchor: string, content: string) => svg('text', { x: tx, y: ty, 'text-anchor': anchor, class: 'axis-label' }, content);

    const chart = svg('svg', { width, height, role: 'img', tabindex: 0, 'aria-label': `${label}. ${series.map(s => `${s.name}: ${format(s.values.at(-1)!)}`).join(', ')}. Use the arrow keys to explore.` });
    for (const v of yTicks) chart.append(svg('line', { x1: left, x2: width - right, y1: y(v), y2: y(v), class: 'grid' }), text(left - 8, y(v) + 4, 'end', axis(v)));

    // Label years on long ranges and months on short ones, skipping any that would touch.
    const long = dates.length > 500;
    let lastX = -Infinity;
    dates.forEach((d, i) => {
      if (!(long ? d.endsWith('-01-01') : d.endsWith('-01')) || x(i) - lastX < 52 || x(i) > width - 24) return;
      lastX = x(i);
      chart.append(text(x(i), height - 6, 'middle', long ? d.slice(0, 4) : new Date(d).toLocaleDateString('en-CA', { month: 'short', timeZone: 'UTC' })));
    });
    for (const s of series) {
      chart.append(svg('path', { d: s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(''), class: 'line', style: `stroke:${s.color}` }));
    }
    const cross = svg('g', { visibility: 'hidden' }, svg('line', { y1: top, y2: height - bottom, class: 'crosshair' }), ...series.map(s => svg('circle', { r: 5, class: 'dot', style: `fill:${s.color}` })));
    chart.append(cross);

    const show = (i: number) => {
      active = Math.min(dates.length - 1, Math.max(0, i));
      const [line, ...dots] = cross.children;
      line!.setAttribute('x1', String(x(active)));
      line!.setAttribute('x2', String(x(active)));
      dots.forEach((dot, k) => { dot.setAttribute('cx', String(x(active))); dot.setAttribute('cy', String(y(series[k]!.values[active]!))); });
      cross.setAttribute('visibility', 'visible');
      tooltip.replaceChildren(h('div', { class: 'note' }, longDate(dates[active]!)),
        ...series.map(s => h('div', { class: 'tooltip-row' }, swatch(s.color), h('span', null, s.name), h('strong', null, format(s.values[active]!)))));
      tooltip.hidden = false;
      const w = tooltip.offsetWidth, px = x(active);
      tooltip.style.left = `${px + w + 16 > width ? Math.max(0, px - w - 12) : px + 12}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tooltip.hidden = true; };
    chart.addEventListener('pointermove', e => show(Math.round(((e.clientX - chart.getBoundingClientRect().left - left) / (width - left - right)) * (dates.length - 1))));
    chart.addEventListener('pointerleave', hide);
    chart.addEventListener('blur', hide);
    chart.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -30, PageDown: 30 }[e.key];
      if (!step) return;
      e.preventDefault();
      show(active + step);
    });
    plot.replaceChildren(chart);
  };

  let drawn = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.floor(entry!.contentRect.width);
    if (width > 0 && width !== drawn) draw((drawn = width));
  }).observe(plot);
  return root;
}

export interface Part { name: string; color: string; value: number; darkText?: boolean }

/** One whole split into parts. The table next to it carries every value. */
export function segmentedBar(label: string, parts: Part[]): HTMLElement {
  const shown = parts.filter(p => p.value > 0), total = shown.reduce((t, p) => t + p.value, 0);
  return h('div', { class: 'segments', role: 'img', 'aria-label': `${label}: ${shown.map(p => `${p.name} ${percent(p.value / total)}`).join(', ')}` },
    shown.map(p => h('div', { title: `${p.name}: ${percent(p.value / total)}`, class: p.darkText && 'dark-text', style: { flex: `${p.value / total} 1 0`, background: p.color } },
      p.value / total > 0.09 && percent(p.value / total))));
}
