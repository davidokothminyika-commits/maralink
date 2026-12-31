/* eslint-disable @typescript-eslint/no-explicit-any */
import { Check, Lock, User } from 'lucide-react';
import { useLocale, t } from './i18n';

export interface LayoutSeat {
  id: string;
  label: string;
  kind: 'PASSENGER' | 'DRIVER' | 'CREW';
}
export interface BusLayoutConfig {
  leftCount: number;
  rightCount: number;
  rowCount: number;
  backRowCount: number;
}
export interface ParsedBusLayout {
  driverSeats: LayoutSeat[];
  crewSeats: LayoutSeat[];
  rows: { left: LayoutSeat[]; right: LayoutSeat[] }[];
  backRow: LayoutSeat[];
  leftCount: number;
  rightCount: number;
}

export function normalizeLayoutSeats(layout: any): LayoutSeat[] {
  const raw = Array.isArray(layout)
    ? layout
    : layout && typeof layout === 'object' && Array.isArray(layout.seats)
      ? layout.seats
      : [];
  const seats: LayoutSeat[] = [];
  const seen = new Set<string>();
  raw.forEach((item: any, index: number) => {
    if (!item || typeof item !== 'object') return;
    const id = String(item.id ?? item.seatId ?? `s${index + 1}`).trim() || `s${index + 1}`;
    if (seen.has(id)) return;
    seen.add(id);
    const label = String(item.label ?? id).trim() || id;
    const rawKind = String(item.kind ?? item.type ?? item.role ?? 'PASSENGER').toUpperCase();
    const kind = rawKind === 'DRIVER' || rawKind === 'CREW' ? rawKind : 'PASSENGER';
    seats.push({ id, label, kind });
  });
  return seats;
}

function readConfig(layout: any): BusLayoutConfig | null {
  const candidates = [
    layout?.config,
    layout?.layout?.config,
    layout?.meta?.config,
    layout?.structure,
  ];
  for (const c of candidates) {
    if (
      c &&
      typeof c === 'object' &&
      Number.isFinite(c.leftCount) &&
      Number.isFinite(c.rightCount)
    ) {
      return {
        leftCount: Math.max(1, Number(c.leftCount)),
        rightCount: Math.max(1, Number(c.rightCount)),
        rowCount: Math.max(0, Number(c.rowCount ?? 0)),
        backRowCount: Math.max(0, Number(c.backRowCount ?? 0)),
      };
    }
  }
  const rowsCfg = layout?.rows ?? layout?.layout?.rows;
  if (Array.isArray(rowsCfg) && rowsCfg.length > 0) {
    const first = rowsCfg[0];
    const lc = Array.isArray(first?.left) ? first.left.length : 0;
    const rc = Array.isArray(first?.right) ? first.right.length : 0;
    if (lc > 0 || rc > 0)
      return {
        leftCount: Math.max(1, lc || 2),
        rightCount: Math.max(1, rc || 2),
        rowCount: rowsCfg.length,
        backRowCount: 0,
      };
  }
  return null;
}

export function parseBusLayout(layout: any): ParsedBusLayout {
  const seats = normalizeLayoutSeats(layout);
  const driverSeats = seats.filter((s) => s.kind === 'DRIVER');
  const crewSeats = seats.filter((s) => s.kind === 'CREW');
  const passengers = seats.filter((s) => s.kind === 'PASSENGER');

  const rowsCfg = layout?.rows ?? layout?.layout?.rows;
  const backCfg = layout?.backRow ?? layout?.layout?.backRow;
  if (Array.isArray(rowsCfg) && rowsCfg.length > 0) {
    const byId = new Map(passengers.map((s) => [s.id, s]));
    const rows = rowsCfg.map((r: any) => ({
      left: (Array.isArray(r.left) ? r.left : [])
        .map(
          (x: any) =>
            byId.get(typeof x === 'string' ? x : x?.id) ??
            (typeof x === 'object' ? (x as LayoutSeat) : null),
        )
        .filter(Boolean) as LayoutSeat[],
      right: (Array.isArray(r.right) ? r.right : [])
        .map(
          (x: any) =>
            byId.get(typeof x === 'string' ? x : x?.id) ??
            (typeof x === 'object' ? (x as LayoutSeat) : null),
        )
        .filter(Boolean) as LayoutSeat[],
    }));
    let backRow: LayoutSeat[] = [];
    if (Array.isArray(backCfg))
      backRow = backCfg
        .map(
          (x: any) =>
            byId.get(typeof x === 'string' ? x : x?.id) ??
            (typeof x === 'object' ? (x as LayoutSeat) : null),
        )
        .filter(Boolean) as LayoutSeat[];
    if (backRow.length === 0) {
      const used = new Set(rows.flatMap((r) => [...r.left, ...r.right].map((s) => s.id)));
      backRow = passengers.filter((s) => !used.has(s.id));
    }
    const lc = rows[0]?.left.length || 2;
    const rc = rows[0]?.right.length || 2;
    return { driverSeats, crewSeats, rows, backRow, leftCount: lc, rightCount: rc };
  }

  const cfg = readConfig(layout);
  let leftCount = 2,
    rightCount = 2,
    rowCount = 0;
  if (cfg) {
    leftCount = cfg.leftCount;
    rightCount = cfg.rightCount;
    rowCount = cfg.rowCount;
  } else {
    const perRow = 4;
    rowCount = Math.floor(passengers.length / perRow);
  }
  if (rowCount === 0 && passengers.length > 0) {
    const perRow = leftCount + rightCount;
    rowCount = Math.floor(passengers.length / perRow);
  }

  const rows: { left: LayoutSeat[]; right: LayoutSeat[] }[] = [];
  let idx = 0;
  for (let r = 0; r < rowCount; r++) {
    const left = passengers.slice(idx, idx + leftCount);
    idx += leftCount;
    const right = passengers.slice(idx, idx + rightCount);
    idx += rightCount;
    rows.push({ left, right });
  }
  const backRow = passengers.slice(idx);
  return { driverSeats, crewSeats, rows, backRow, leftCount, rightCount };
}

function SteeringWheelSvg() {
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="4" />
      <circle cx="24" cy="24" r="6" fill="none" stroke="currentColor" strokeWidth="3" />
      <path
        d="M24 10v8M9 30l9-3M39 30l-9-3"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export interface SeatMapProps {
  layout: any;
  occupiedSeatIds: string[];
  selectedSeatIds: string[];
  onToggleSeat?: (seatId: string) => void;
  maxSelected?: number;
  busy?: boolean;
}

export default function SeatMap({
  layout,
  occupiedSeatIds,
  selectedSeatIds,
  onToggleSeat,
  maxSelected,
  busy = false,
}: SeatMapProps) {
  const { locale } = useLocale();
  const parsed = parseBusLayout(layout);
  const occupied = new Set(occupiedSeatIds);
  const selected = new Set(selectedSeatIds);

  const handleToggle = (seatId: string) => {
    if (!onToggleSeat || busy) return;
    if (occupied.has(seatId)) return;
    if (!selected.has(seatId) && maxSelected !== undefined && selected.size >= maxSelected) return;
    onToggleSeat(seatId);
  };

  const renderSeat = (seat: LayoutSeat) => {
    const isOccupied = occupied.has(seat.id);
    const isSelected = selected.has(seat.id) && !isOccupied;
    const state = isOccupied ? 'unavailable' : isSelected ? 'selected' : 'available';
    const seatAriaLabel =
      state === 'unavailable'
        ? t(locale, 'seatmap.seat.unavailable', { label: seat.label })
        : state === 'selected'
          ? t(locale, 'seatmap.seat.selected', { label: seat.label })
          : t(locale, 'seatmap.seat.available', { label: seat.label });
    const disabled = isOccupied || !onToggleSeat || busy;
    return (
      <button
        key={seat.id}
        type="button"
        className={`seat-btn seat-${state}`}
        disabled={disabled}
        aria-label={seatAriaLabel}
        aria-pressed={isSelected}
        data-seat-id={seat.id}
        data-seat-label={seat.label}
        data-seat-state={state}
        onClick={() => handleToggle(seat.id)}
      >
        <span className="seat-backrest" aria-hidden="true" />
        {state === 'available' && (
          <span className="seat-circle" aria-hidden="true">
            {seat.label}
          </span>
        )}
        {state === 'selected' && (
          <span className="seat-tick" aria-hidden="true">
            <Check size={18} strokeWidth={3} />
          </span>
        )}
        {state === 'unavailable' && (
          <span className="seat-lock" aria-hidden="true">
            <Lock size={16} strokeWidth={2.5} />
          </span>
        )}
        <span className="seat-armrest seat-armrest-left" aria-hidden="true" />
        <span className="seat-armrest seat-armrest-right" aria-hidden="true" />
      </button>
    );
  };

  return (
    <div className="seat-map-wrap">
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-muted"
        aria-label={t(locale, 'seatmap.legend.aria')}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-available">
            <span className="seat-legend-circle" aria-hidden="true" />
          </span>
          {t(locale, 'seatmap.legend.available')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-selected">
            <Check size={12} aria-hidden="true" />
          </span>
          {t(locale, 'seatmap.legend.selected')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-unavailable">
            <Lock size={12} aria-hidden="true" />
          </span>
          {t(locale, 'seatmap.legend.unavailable')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-blocked">
            <User size={12} aria-hidden="true" />
          </span>
          {t(locale, 'seatmap.legend.blocked')}
        </span>
      </div>

      <div className="bus-shell" role="group" aria-label={t(locale, 'seatmap.aria')}>
        <div className="bus-windows bus-windows-left" aria-hidden="true" />
        <div className="bus-windows bus-windows-right" aria-hidden="true" />

        <div className="bus-front">
          <div className="bus-windscreen" aria-hidden="true" />
          <div className="bus-dashboard" aria-hidden="true" />
          <div className="bus-front-door" aria-label={t(locale, 'seatmap.door.aria')}>
            <span className="bus-door-frame" aria-hidden="true" />
            <span className="bus-door-panel" aria-hidden="true" />
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted">
              {t(locale, 'seatmap.door')}
            </span>
          </div>
          {parsed.crewSeats.length > 0 && (
            <div className="bus-crew-area">
              {parsed.crewSeats.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  disabled
                  className="seat-btn seat-blocked"
                  aria-label={t(locale, 'seatmap.crewSeat', { label: seat.label })}
                >
                  <span className="seat-backrest" aria-hidden="true" />
                  <span className="seat-cushion">
                    <span className="seat-icon" aria-hidden="true">
                      <User size={13} />
                    </span>
                    <span className="seat-label">{seat.label}</span>
                  </span>
                  <span className="seat-armrest seat-armrest-left" aria-hidden="true" />
                  <span className="seat-armrest seat-armrest-right" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          <div className="bus-driver-block">
            <div className="bus-driver-area">
              <div className="bus-wheel" aria-hidden="true">
                <SteeringWheelSvg />
              </div>
              {parsed.driverSeats.length > 0 ? (
                parsed.driverSeats.map((seat) => (
                  <button
                    key={seat.id}
                    type="button"
                    disabled
                    className="seat-btn seat-blocked"
                    aria-label={t(locale, 'seatmap.driverSeat', { label: seat.label })}
                  >
                    <span className="seat-backrest" aria-hidden="true" />
                    <span className="seat-cushion">
                      <span className="seat-icon" aria-hidden="true">
                        <User size={13} />
                      </span>
                      <span className="seat-label">{seat.label}</span>
                    </span>
                    <span className="seat-armrest seat-armrest-left" aria-hidden="true" />
                    <span className="seat-armrest seat-armrest-right" aria-hidden="true" />
                  </button>
                ))
              ) : (
                <div
                  className="seat-btn seat-blocked"
                  role="img"
                  aria-label={t(locale, 'seatmap.driverGeneric')}
                >
                  <span className="seat-backrest" aria-hidden="true" />
                  <span className="seat-cushion">
                    <span className="seat-icon" aria-hidden="true">
                      <User size={13} />
                    </span>
                    <span className="seat-label">{t(locale, 'seatmap.driver')}</span>
                  </span>
                  <span className="seat-armrest seat-armrest-left" aria-hidden="true" />
                  <span className="seat-armrest seat-armrest-right" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="bus-rows">
          {parsed.rows.map((row, rowIndex) => (
            <div className="bus-row" key={`row-${rowIndex}`}>
              <div className="bus-side bus-side-left">{row.left.map(renderSeat)}</div>
              <span className="bus-aisle" aria-hidden="true" />
              <div className="bus-side bus-side-right">{row.right.map(renderSeat)}</div>
            </div>
          ))}
          {parsed.rows.length === 0 && parsed.backRow.length === 0 && (
            <p className="text-sm text-muted">{t(locale, 'seatmap.noSeats')}</p>
          )}
        </div>

        {parsed.backRow.length > 0 && (
          <div className="bus-back-row">{parsed.backRow.map(renderSeat)}</div>
        )}
      </div>
    </div>
  );
}
