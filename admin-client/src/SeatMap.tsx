/* eslint-disable @typescript-eslint/no-explicit-any */
import { Armchair, Check, Lock, User } from 'lucide-react';
import { useLocale, t } from './i18n';

export interface LayoutSeat {
  id: string;
  label: string;
  kind: 'PASSENGER' | 'DRIVER' | 'CREW';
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

function chunkRows<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

function SteeringWheelSvg() {
  return (
    <svg viewBox="0 0 48 48" className="h-11 w-11" aria-hidden="true" focusable="false">
      <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="4" />
      <circle cx="24" cy="24" r="6" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M24 10v8M9 30l9-3M39 30l-9-3" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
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
  const seats = normalizeLayoutSeats(layout);
  const occupied = new Set(occupiedSeatIds);
  const selected = new Set(selectedSeatIds);
  const passengerSeats = seats.filter((s) => s.kind === 'PASSENGER');
  const driverSeats = seats.filter((s) => s.kind === 'DRIVER');
  const crewSeats = seats.filter((s) => s.kind === 'CREW');
  const rows = chunkRows(passengerSeats, 4);

  const handleToggle = (seatId: string) => {
    if (!onToggleSeat || busy) return;
    if (occupied.has(seatId)) return;
    if (!selected.has(seatId) && maxSelected !== undefined && selected.size >= maxSelected) return;
    onToggleSeat(seatId);
  };

  return (
    <div className="seat-map-wrap">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-muted" aria-label={t(locale, 'seatmap.legend.aria')}>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-available"><Armchair size={12} aria-hidden="true" /></span>
          {t(locale, 'seatmap.legend.available')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-selected"><Check size={12} aria-hidden="true" /></span>
          {t(locale, 'seatmap.legend.selected')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-unavailable"><Lock size={12} aria-hidden="true" /></span>
          {t(locale, 'seatmap.legend.unavailable')}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="seat-legend seat-legend-blocked"><User size={12} aria-hidden="true" /></span>
          {t(locale, 'seatmap.legend.blocked')}
        </span>
      </div>

      <div className="bus-shell" role="group" aria-label={t(locale, 'seatmap.aria')}>
        <div className="bus-front">
          <div className="bus-front-door" aria-label={t(locale, 'seatmap.door.aria')}>
            <span className="bus-door-outline" aria-hidden="true" />
            <span className="text-[10px] font-medium uppercase tracking-wide text-muted">{t(locale, 'seatmap.door')}</span>
          </div>
          <div className="bus-driver-area">
            <div className="bus-wheel" aria-hidden="true">
              <SteeringWheelSvg />
            </div>
            {driverSeats.length > 0 ? (
              driverSeats.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  disabled
                  className="seat-btn seat-blocked"
                  aria-label={t(locale, 'seatmap.driverSeat', { label: seat.label })}
                >
                  <User size={15} aria-hidden="true" />
                  <span>{seat.label}</span>
                </button>
              ))
            ) : (
              <div className="seat-btn seat-blocked" role="img"                   aria-label={t(locale, 'seatmap.driverGeneric')}>
                <User size={15} aria-hidden="true" />
                <span>{t(locale, 'seatmap.driver')}</span>
              </div>
            )}
          </div>
          {crewSeats.length > 0 && (
            <div className="bus-crew-area">
              {crewSeats.map((seat) => (
                <button
                  key={seat.id}
                  type="button"
                  disabled
                  className="seat-btn seat-blocked"
                  aria-label={t(locale, 'seatmap.crewSeat', { label: seat.label })}
                >
                  <User size={15} aria-hidden="true" />
                  <span>{seat.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bus-rows">
          {rows.map((row, rowIndex) => (
            <div className="bus-row" key={`row-${rowIndex}`}>
              {row.map((seat, seatIndex) => {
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
                    className={`seat-btn seat-${state} seat-pos-${seatIndex}`}
                    disabled={disabled}
                    aria-label={seatAriaLabel}
                    aria-pressed={isSelected}
                    data-seat-id={seat.id}
                    data-seat-label={seat.label}
                    data-seat-state={state}
                    onClick={() => handleToggle(seat.id)}
                  >
                    <span className="seat-icon" aria-hidden="true">
                      {isOccupied ? <Lock size={14} /> : isSelected ? <Check size={14} /> : <Armchair size={14} />}
                    </span>
                    <span className="seat-label">{seat.label}</span>
                  </button>
                );
              })}
              <span className="bus-aisle" aria-hidden="true">
                {t(locale, 'seatmap.aisle')}
              </span>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm text-muted">{t(locale, 'seatmap.noSeats')}</p>}
        </div>
      </div>
    </div>
  );
}
