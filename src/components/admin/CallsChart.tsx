import { useState } from 'react';
import type { AdminOverview } from '../../contracts/admin';
import { count, dayLabel } from '../../lib/admin';
import { cn } from '../../lib/utils';
import { usePhoneNav } from '../phone/phoneNav';

const CHART_MAX_STEPS = [500, 1000, 1500, 2500, 5000, 10000, 25000, 50000, 100000];

type ChartDays = AdminOverview['aiCallsByDay'];
type Geometry = ReturnType<typeof chartGeometry>;

/** Sizes and the scale: the top line is the next round number over the busiest day. */
function chartGeometry(days: ChartDays, phone: boolean) {
  const width = phone ? 337 : 960;
  const height = phone ? 140 : 170;
  const left = phone ? 34 : 44;
  const top = 6;
  const plotHeight = height - 22 - top;
  const highest = Math.max(...days.map((day) => day.calls), 1);
  const max = CHART_MAX_STEPS.find((step) => step >= highest) ?? Math.ceil(highest / 1000) * 1000;
  const slot = (width - left) / days.length;
  return {
    width,
    height,
    left,
    top,
    plotHeight,
    max,
    slot,
    barWidth: Math.min(phone ? 14 : 28, slot - 6),
    labelEvery: phone ? 4 : 2,
    y: (value: number) => top + plotHeight - (value / max) * plotHeight,
  };
}

const dayName = (days: ChartDays, index: number) =>
  index === days.length - 1 ? 'Today' : dayLabel(`${days[index].day}T12:00:00Z`);

function ChartGrid({ g }: { g: Geometry }) {
  return [0, g.max / 3, (g.max * 2) / 3, g.max].map((line) => (
    <g key={line}>
      <line
        x1={g.left}
        x2={g.width}
        y1={g.y(line)}
        y2={g.y(line)}
        className={line ? 'stroke-border-subtle' : 'stroke-border-default'}
      />
      <text
        x={g.left - 8}
        y={g.y(line) + 4}
        textAnchor="end"
        className="fill-text-tertiary text-[11px] tabular-nums"
      >
        {count(Math.round(line))}
      </text>
    </g>
  ));
}

/** One day: a bar with round top corners on the base line, a wide hover area and its label. */
function ChartBar({
  g,
  days,
  index,
  hovered,
  onHover,
}: {
  g: Geometry;
  days: ChartDays;
  index: number;
  hovered: boolean;
  onHover: (index: number | null) => void;
}) {
  const calls = days[index].calls;
  const base = g.top + g.plotHeight;
  const x = g.left + g.slot * index + (g.slot - g.barWidth) / 2;
  const barTop = g.y(calls);
  const r = Math.min(4, (base - barTop) / 2);
  const right = x + g.barWidth;
  return (
    <g onMouseEnter={() => onHover(index)} onMouseLeave={() => onHover(null)}>
      <rect
        x={g.left + g.slot * index}
        y={g.top}
        width={g.slot}
        height={g.plotHeight}
        className="fill-transparent"
      />
      {calls > 0 && (
        <path
          d={`M${x},${base} V${barTop + r} Q${x},${barTop} ${x + r},${barTop} H${right - r} Q${right},${barTop} ${right},${barTop + r} V${base} Z`}
          className={cn(
            'fill-link',
            index === days.length - 1 && 'opacity-55',
            hovered && 'opacity-100 brightness-110',
          )}
        />
      )}
      {(days.length - 1 - index) % g.labelEvery === 0 && (
        <text
          x={g.left + g.slot * index + g.slot / 2}
          y={g.height - 6}
          textAnchor="middle"
          className="fill-text-tertiary text-[11px]"
        >
          {dayName(days, index)}
        </text>
      )}
    </g>
  );
}

/** AI calls per day, one bar a day; today's bar is lighter because the day is not over. */
export function CallsChart({ days }: { days: ChartDays }) {
  const phone = !!usePhoneNav();
  const [hover, setHover] = useState<number | null>(null);
  const g = chartGeometry(days, phone);
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${g.width} ${g.height}`}
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`AI calls per day, last ${days.length} days`}
      >
        <ChartGrid g={g} />
        {days.map((day, index) => (
          <ChartBar
            key={day.day}
            g={g}
            days={days}
            index={index}
            hovered={hover === index}
            onHover={setHover}
          />
        ))}
      </svg>
      {hover !== null && (
        <div
          role="status"
          className="pointer-events-none absolute -top-2 rounded-lg bg-[#18181b] px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow-popup"
          style={{
            left: `${((g.left + g.slot * hover + g.slot / 2) / g.width) * 100}%`,
            translate: '-50% -100%',
          }}
        >
          {hover === days.length - 1 ? 'Today (so far)' : dayName(days, hover)}:{' '}
          {count(days[hover].calls)} AI calls
        </div>
      )}
    </div>
  );
}
