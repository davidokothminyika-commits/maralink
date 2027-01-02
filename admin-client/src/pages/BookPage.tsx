/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Calendar, Plus, RefreshCw, Users } from 'lucide-react';
import { normalizeKenyanPhone, getKenyanPhoneValidationReason, needsKenyanPhoneConfirmation } from '@maralink/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { dateInputValue, formatDateTime, formatMoney } from '../format';
import HoldCountdown from '../HoldCountdown';
import { useLocale, t } from '../i18n';
import SeatMap, { normalizeLayoutSeats } from '../SeatMap';
import ProgressSteps from '../ProgressSteps';
import { PhoneInput, PhoneConfirmPrompt } from '../components/PhoneInput';

type LegKind = 'outbound' | 'return' | 'connection';

interface Leg {
  id: string;
  kind: LegKind;
  label: string;
  tripId: string;
  boardingLocationId: string;
  alightingLocationId: string;
}

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `booking-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function BookPage() {
  const { user } = useAuth();
  const { locale } = useLocale();
  const [searchParams] = useSearchParams();
  const passengerCount = Math.max(
    1,
    Math.min(8, Number(searchParams.get('passengers') ?? '1') || 1),
  );

  const [legs, setLegs] = useState<Leg[]>(() => {
    const outTrip = searchParams.get('tripId');
    const outFrom = searchParams.get('from');
    const outTo = searchParams.get('to');
    if (!outTrip || !outFrom || !outTo) return [];
    const initial: Leg[] = [
      {
        id: 'outbound',
        kind: 'outbound',
        label: 'Outbound',
        tripId: outTrip,
        boardingLocationId: outFrom,
        alightingLocationId: outTo,
      },
    ];
    const retTrip = searchParams.get('returnTripId');
    const retFrom = searchParams.get('returnFrom');
    const retTo = searchParams.get('returnTo');
    if (retTrip && retFrom && retTo) {
      initial.push({
        id: 'return',
        kind: 'return',
        label: 'Return',
        tripId: retTrip,
        boardingLocationId: retFrom,
        alightingLocationId: retTo,
      });
    }
    return initial;
  });

  const [availabilities, setAvailabilities] = useState<Record<string, any>>({});
  const [legLoading, setLegLoading] = useState<Record<string, boolean>>({});
  const [legErrors, setLegErrors] = useState<Record<string, string>>({});
  const [selectedSeats, setSelectedSeatsState] = useState<Record<string, string[]>>({});
  const selectedSeatsRef = useRef<Record<string, string[]>>({});
  const [passengers, setPassengers] = useState<Array<{ fullName: string; phone: string }>>(() =>
    Array.from({ length: passengerCount }, () => ({ fullName: '', phone: '' })),
  );
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const [confirmedPhones, setConfirmedPhones] = useState<Record<number, string>>({});
  const idempotencyKeyRef = useRef(makeIdempotencyKey());
  const [bookingResponse, setBookingResponse] = useState<any | null>(null);
  const bookingResult = bookingResponse?.booking ?? null;

  // Connection search state.
  const [locations, setLocations] = useState<Array<{ id: string; name: string }>>([]);
  const [showConnection, setShowConnection] = useState(false);
  const [connOrigin, setConnOrigin] = useState('');
  const [connDestination, setConnDestination] = useState('');
  const [connDate, setConnDate] = useState(() => {
    const fromUrl = searchParams.get('date');
    if (fromUrl) return fromUrl;
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return dateInputValue(d);
  });
  const [connResults, setConnResults] = useState<any[] | null>(null);
  const [connSearching, setConnSearching] = useState(false);
  const [connError, setConnError] = useState('');

  useEffect(() => {
    api('/search/locations')
      .then((list) => setLocations(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  function setSelectedForLeg(legId: string, ids: string[]) {
    const next = { ...selectedSeatsRef.current, [legId]: ids };
    selectedSeatsRef.current = next;
    setSelectedSeatsState(next);
  }

  const loadAvailabilityForLegs = useCallback(
    async (targets: Leg[], opts?: { takenNotice?: boolean }) => {
      setLegLoading((prev) => {
        const next = { ...prev };
        targets.forEach((leg) => {
          next[leg.id] = true;
        });
        return next;
      });
      const map: Record<string, any> = {};
      const errMap: Record<string, string> = {};
      await Promise.all(
        targets.map(async (leg) => {
          try {
            const q = new URLSearchParams({
              boardingLocationId: leg.boardingLocationId,
              alightingLocationId: leg.alightingLocationId,
            });
            map[leg.id] = await api(`/trips/${leg.tripId}/availability?${q.toString()}`);
          } catch (e: any) {
            errMap[leg.id] = e.message;
          }
        }),
      );
      setAvailabilities((prev) => ({ ...prev, ...map }));
      setLegErrors((prev) => {
        const next = { ...prev };
        targets.forEach((leg) => {
          if (errMap[leg.id]) next[leg.id] = errMap[leg.id]!;
          else delete next[leg.id];
        });
        return next;
      });
      const removedLabels: string[] = [];
      const nextSelected = { ...selectedSeatsRef.current };
      for (const leg of targets) {
        const avail = map[leg.id];
        if (!avail) continue;
        const occupied = new Set<string>(avail.occupiedSeatIds ?? []);
        const current = selectedSeatsRef.current[leg.id] ?? [];
        const kept = current.filter((id) => !occupied.has(id));
        if (kept.length !== current.length) {
          const labelById = new Map(
            normalizeLayoutSeats(avail.trip.seatLayout.layout).map((seat) => [seat.id, seat.label]),
          );
          current
            .filter((id) => occupied.has(id))
            .forEach((id) => removedLabels.push(labelById.get(id) ?? id));
          nextSelected[leg.id] = kept;
        }
      }
      if (removedLabels.length > 0) {
        selectedSeatsRef.current = nextSelected;
        setSelectedSeatsState(nextSelected);
        if (opts?.takenNotice !== false) {
          setNotice(t(locale, 'book.notice.taken', { seats: removedLabels.join(', ') }));
        }
      }
      setLegLoading((prev) => {
        const next = { ...prev };
        targets.forEach((leg) => {
          next[leg.id] = false;
        });
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    if (legs.length > 0) loadAvailabilityForLegs(legs);
  }, [legs]);

  function updateLeg(legId: string, patch: Partial<Leg>) {
    setLegs((prev) => prev.map((leg) => (leg.id === legId ? { ...leg, ...patch } : leg)));
    setNotice('');
    setError('');
  }

  function changeBoarding(leg: Leg, newBoardingId: string) {
    const avail = availabilities[leg.id];
    const stops: any[] = avail?.trip?.stops ?? [];
    const boardingSeq = stops.find((s) => s.locationId === newBoardingId)?.sequence ?? 0;
    const currentAlighting = stops.find((s) => s.locationId === leg.alightingLocationId);
    let nextAlighting = leg.alightingLocationId;
    if (!currentAlighting || currentAlighting.sequence <= boardingSeq) {
      const candidates = stops.filter((s) => s.sequence > boardingSeq);
      nextAlighting =
        candidates.length > 0
          ? candidates[candidates.length - 1].locationId
          : leg.alightingLocationId;
    }
    updateLeg(leg.id, { boardingLocationId: newBoardingId, alightingLocationId: nextAlighting });
  }

  function toggleSeat(legId: string, seatId: string) {
    if (bookingResult) return;
    const current = selectedSeatsRef.current[legId] ?? [];
    setNotice('');
    if (current.includes(seatId)) {
      setSelectedForLeg(
        legId,
        current.filter((id) => id !== seatId),
      );
      return;
    }
    if (current.length >= passengerCount) {
      setNotice(
        `You can choose ${passengerCount} seat${passengerCount === 1 ? '' : 's'} for this leg.`,
      );
      return;
    }
    setSelectedForLeg(legId, [...current, seatId]);
  }

  function seatLabel(legId: string, seatId: string): string {
    const avail = availabilities[legId];
    const seats = normalizeLayoutSeats(avail?.trip?.seatLayout?.layout);
    return seats.find((s) => s.id === seatId)?.label ?? seatId;
  }

  function selectedLabels(legId: string): string {
    const ids = selectedSeats[legId] ?? [];
    return ids.map((id) => seatLabel(legId, id)).join(', ');
  }

  const estimatedTotal = useMemo(() => {
    let total = 0;
    let complete = true;
    for (const leg of legs) {
      const avail = availabilities[leg.id];
      if (!avail) {
        complete = false;
        continue;
      }
      const count = (selectedSeats[leg.id] ?? []).length;
      total += Number(avail.fare.amount) * count;
    }
    const firstLeg = legs[0];
    return {
      total,
      complete,
      currency: (firstLeg ? availabilities[firstLeg.id]?.fare?.currency : null) ?? 'KES',
    };
  }, [legs, availabilities, selectedSeats]);

  const canHold =
    !saving &&
    !bookingResult &&
    legs.length > 0 &&
    legs.every((leg) => {
      const avail = availabilities[leg.id];
      return (
        !!avail && !legErrors[leg.id] && (selectedSeats[leg.id] ?? []).length === passengerCount
      );
    }) &&
    passengers.every((p) => p.fullName.trim().length > 0);

  async function holdSeats() {
    if (submittingRef.current || bookingResult) return;
    setError('');
    setNotice('');
    if (!canHold) {
      setError(t(locale, 'book.error.hold'));
      return;
    }
    submittingRef.current = true;
    setSaving(true);
    try {
      const mapLeg = (leg: Leg) => ({
        tripId: leg.tripId,
        boardingLocationId: leg.boardingLocationId,
        alightingLocationId: leg.alightingLocationId,
        seatIds: selectedSeatsRef.current[leg.id] ?? [],
      });
      const normalizedPassengers = passengers.map((p, index) => {
        const fullName = p.fullName.trim();
        const rawPhone = p.phone.trim();
        if (!rawPhone) return { fullName };
        const reason = getKenyanPhoneValidationReason(rawPhone);
        const normalized = normalizeKenyanPhone(rawPhone);
        if (reason || !normalized.e164) {
          const msg = reason === 'too_short' || reason === 'too_long'
            ? 'Phone number must have 9 to 12 digits after +254.'
            : (locale === 'sw' ? 'Weka nambari sahihi ya simu ya Kenya.' : 'Enter a valid Kenyan phone number.');
          throw new Error(`${t(locale, 'book.passenger.phone', { n: index + 1 })}: ${msg}`);
        }
        if (needsKenyanPhoneConfirmation(normalized.localDigits) && confirmedPhones[index] !== normalized.localDigits) {
          throw new Error(`${t(locale, 'book.passenger.phone', { n: index + 1 })}: ${locale === 'sw' ? 'Tafadhali thibitisha nambari ya simu kabla ya kuendelea.' : 'Please confirm the phone number before continuing.'}`);
        }
        return { fullName, phone: normalized.e164 };
      });
      const body: any = {
        idempotencyKey: idempotencyKeyRef.current,
        passengers: normalizedPassengers,
        legs: legs.filter((l) => l.kind !== 'return').map(mapLeg),
      };
      const returnLegs = legs.filter((l) => l.kind === 'return');
      if (returnLegs.length > 0) body.returnLegs = returnLegs.map(mapLeg);
      const data = await api('/bookings', { method: 'POST', body: JSON.stringify(body) });
      setBookingResponse(data);
    } catch (e: any) {
      setError(e.message);
      if (e.status === 409) {
        await loadAvailabilityForLegs(legs);
      }
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  async function searchConnection() {
    setConnError('');
    setConnResults(null);
    if (!connOrigin || !connDestination) {
      setConnError('Choose the connection origin and destination.');
      return;
    }
    setConnSearching(true);
    try {
      const q = new URLSearchParams({
        originLocationId: connOrigin,
        destinationLocationId: connDestination,
        date: connDate,
        passengers: String(passengerCount),
      });
      const results = await api(`/search?${q.toString()}`);
      setConnResults(Array.isArray(results) ? results : []);
    } catch (e: any) {
      setConnError(e.message);
    } finally {
      setConnSearching(false);
    }
  }

  function openConnectionForm() {
    const nonReturn = legs.filter((l) => l.kind !== 'return');
    const last = nonReturn[nonReturn.length - 1];
    if (!last) return;
    setConnOrigin(last.alightingLocationId);
    setConnDestination('');
    setConnResults(null);
    setConnError('');
    setShowConnection(true);
  }

  function addConnection(trip: any) {
    const connectionCount = legs.filter((l) => l.kind === 'connection').length;
    const newLeg: Leg = {
      id: `connection-${Date.now()}`,
      kind: 'connection',
      label: `Connection ${connectionCount + 1}`,
      tripId: trip.tripId,
      boardingLocationId: trip.boarding.locationId,
      alightingLocationId: trip.alighting.locationId,
    };
    setLegs((prev) => {
      const returnLegs = prev.filter((l) => l.kind === 'return');
      const others = prev.filter((l) => l.kind !== 'return');
      return [...others, newLeg, ...returnLegs];
    });
    setShowConnection(false);
    setConnResults(null);
    setNotice(t(locale, 'book.notice.connection'));
  }

  if (legs.length === 0) {
    return (
      <div className="rounded-large border border-border bg-surface p-6 shadow-card">
        <h1 className="text-heading font-semibold text-text">
          {t(locale, 'book.chooseTripFirst.title')}
        </h1>
        <p className="mt-2 text-sm text-muted">{t(locale, 'book.chooseTripFirst.body')}</p>
        <Link
          to="/search"
          className="mt-4 inline-flex items-center gap-2 rounded-pill bg-brand px-4 py-2 text-sm text-white"
        >
          {t(locale, 'book.searchTrips')}
          <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const allBookings = bookingResponse?.bookings ?? (bookingResult ? [bookingResult] : []);
  const combinedTotal = allBookings.reduce((sum: number, b: any) => sum + Number(b.totalAmount), 0);
  const combinedCurrency = allBookings[0]?.currency ?? 'KES';
  const combinedSeats = allBookings.flatMap((b: any) =>
    (b.legs ?? []).flatMap((leg: any) =>
      (leg.allocations ?? []).map((a: any) => {
        const passenger = (b.passengers ?? []).find((p: any) => p.id === a.bookingPassengerId);
        return `${a.seatLabel}${passenger ? ` (${passenger.fullName})` : ''}`;
      }),
    ),
  );

  return (
    <div className="space-y-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <ProgressSteps current="seats" loggedIn={!!user} />
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Users size={22} aria-hidden="true" />
        </span>
        <div>
          <h1 className="font-display text-display text-text">
            {t(locale, 'book.chooseSeats.title')}
          </h1>
          <p className="font-body text-body text-muted">
            {passengerCount} passenger{passengerCount === 1 ? '' : 's'} · select one seat per
            passenger on each leg.
          </p>
        </div>
      </div>

      {notice && (
        <p
          role="status"
          className="rounded-medium border border-accent bg-accent-soft px-4 py-3 text-sm text-accent-strong"
        >
          {notice}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-medium border border-accent bg-accent-soft px-4 py-3 text-sm text-accent-strong"
        >
          {error}
        </p>
      )}

      {legs.map((leg) => {
        const avail = availabilities[leg.id];
        const stops: any[] = avail?.trip?.stops ?? [];
        const segmentEnabled = avail?.trip?.route?.segmentSalesEnabled ?? true;
        const minSeq = stops.length > 0 ? Math.min(...stops.map((s) => s.sequence)) : 1;
        const maxSeq = stops.length > 0 ? Math.max(...stops.map((s) => s.sequence)) : 1;
        const boardingSeq =
          stops.find((s) => s.locationId === leg.boardingLocationId)?.sequence ?? minSeq;
        const boardingOptions = stops.filter((s) =>
          segmentEnabled ? s.sequence < maxSeq : s.sequence === minSeq,
        );
        const alightingOptions = stops.filter(
          (s) => s.sequence > boardingSeq && (segmentEnabled ? true : s.sequence === maxSeq),
        );
        const chosenIds = selectedSeats[leg.id] ?? [];
        const legFare = avail ? Number(avail.fare.amount) * chosenIds.length : 0;

        return (
          <section
            key={leg.id}
            className="rounded-large border border-transparent bg-surface p-5 shadow-card sm:p-6 hover:border-brand"
            aria-label={`${leg.label} leg`}
          >
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-heading font-semibold text-text">{leg.label}</h2>
                {avail ? (
                  <>
                    <p className="text-sm text-muted">
                      {avail.trip.company.name} · {formatDateTime(avail.trip.departureAt)}
                    </p>
                    <p className="flex items-center gap-1.5 text-sm text-muted">
                      <Calendar size={14} aria-hidden="true" />
                      Boarding and alighting determine which seats are available.
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-muted">
                    {legLoading[leg.id]
                      ? t(locale, 'book.leg.loading')
                      : t(locale, 'book.leg.waiting')}
                  </p>
                )}
              </div>
              {avail && (
                <p className="text-sm font-medium text-brand-strong">
                  {formatMoney(avail.fare.amount, avail.fare.currency)} per seat
                </p>
              )}
            </div>

            {legErrors[leg.id] && (
              <p
                role="alert"
                className="mb-3 rounded-medium border border-accent bg-accent-soft px-3 py-2 text-sm text-accent-strong"
              >
                {legErrors[leg.id]}
              </p>
            )}

            {stops.length > 0 && (
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${leg.id}-boarding`} className="mb-1 block text-label text-text">
                    {leg.label} boarding stop
                  </label>
                  <select
                    id={`${leg.id}-boarding`}
                    aria-label={`${leg.label} boarding stop`}
                    className="w-full rounded-medium border border-border p-2.5"
                    value={leg.boardingLocationId}
                    disabled={!!bookingResult}
                    onChange={(e) => changeBoarding(leg, e.target.value)}
                  >
                    {boardingOptions.map((stop) => (
                      <option key={stop.locationId} value={stop.locationId}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor={`${leg.id}-alighting`}
                    className="mb-1 block text-label text-text"
                  >
                    {leg.label} alighting stop
                  </label>
                  <select
                    id={`${leg.id}-alighting`}
                    aria-label={`${leg.label} alighting stop`}
                    className="w-full rounded-medium border border-border p-2.5"
                    value={leg.alightingLocationId}
                    disabled={!!bookingResult}
                    onChange={(e) => updateLeg(leg.id, { alightingLocationId: e.target.value })}
                  >
                    {alightingOptions.map((stop) => (
                      <option key={stop.locationId} value={stop.locationId}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {avail ? (
              <>
                <SeatMap
                  layout={avail.trip.seatLayout.layout}
                  occupiedSeatIds={avail.occupiedSeatIds ?? []}
                  selectedSeatIds={chosenIds}
                  onToggleSeat={(seatId) => toggleSeat(leg.id, seatId)}
                  maxSelected={passengerCount}
                  busy={saving || !!bookingResult}
                />
                <div
                  className="mt-4 rounded-medium bg-background p-3 text-sm"
                  aria-label={`${leg.label} fare summary`}
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-muted">{t(locale, 'book.leg.selectedSeats')}</span>
                    <span
                      className="font-medium text-text"
                      data-testid={`selected-seats-${leg.id}`}
                    >
                      {chosenIds.length > 0
                        ? selectedLabels(leg.id)
                        : t(locale, 'book.leg.noneYet')}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap justify-between gap-2">
                    <span className="text-muted">{t(locale, 'book.leg.legTotal')}</span>
                    <span className="font-medium text-brand-strong">
                      {formatMoney(legFare, avail.fare.currency)}
                    </span>
                  </div>
                  <p className="mt-1 text-caption text-muted">
                    {t(locale, 'book.leg.holdTime', {
                      min: Math.round((avail.holdDurationSeconds ?? 600) / 60),
                    })}
                  </p>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">
                {' '}
                {legLoading[leg.id]
                  ? t(locale, 'book.leg.loadingSeats')
                  : t(locale, 'book.leg.seatMapUnavailable')}
              </p>
            )}
          </section>
        );
      })}

      {legs.some((l) => l.kind !== 'return') && (
        <div>
          {!showConnection ? (
            <button
              type="button"
              onClick={openConnectionForm}
              disabled={!!bookingResult}
              className="inline-flex items-center gap-2 rounded-pill border border-brand px-4 py-2 text-sm font-medium text-brand-strong disabled:opacity-50"
            >
              <Plus size={16} aria-hidden="true" />
              {t(locale, 'book.connection.add')}
            </button>
          ) : (
            <section
              className="rounded-large border border-border bg-surface p-4 shadow-card"
              aria-label="Add connecting leg"
            >
              <h2 className="text-heading font-semibold text-text">
                {t(locale, 'book.connection.title')}
              </h2>
              <p className="text-sm text-muted">{t(locale, 'book.connection.subtitle')}</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="connection-origin" className="mb-1 block text-label text-text">
                    {t(locale, 'book.connection.origin')}
                  </label>
                  <select
                    id="connection-origin"
                    className="w-full rounded-medium border border-border p-2.5"
                    value={connOrigin}
                    onChange={(e) => setConnOrigin(e.target.value)}
                  >
                    <option value="">Choose origin</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="connection-destination"
                    className="mb-1 block text-label text-text"
                  >
                    {t(locale, 'book.connection.destination')}
                  </label>
                  <select
                    id="connection-destination"
                    className="w-full rounded-medium border border-border p-2.5"
                    value={connDestination}
                    onChange={(e) => setConnDestination(e.target.value)}
                  >
                    <option value="">Choose destination</option>
                    {locations
                      .filter((loc) => loc.id !== connOrigin)
                      .map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="connection-date" className="mb-1 block text-label text-text">
                    {t(locale, 'book.connection.date')}
                  </label>
                  <input
                    id="connection-date"
                    type="date"
                    className="w-full rounded-medium border border-border p-2.5"
                    value={connDate}
                    onChange={(e) => setConnDate(e.target.value)}
                  />
                </div>
              </div>
              {connError && (
                <p role="alert" className="mt-2 text-sm text-accent-strong">
                  {connError}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={searchConnection}
                  disabled={connSearching}
                  className="rounded-pill bg-brand px-4 py-2 text-sm text-white disabled:opacity-50"
                >
                  {connSearching
                    ? t(locale, 'book.connection.searching')
                    : t(locale, 'book.connection.search')}
                </button>
                <button
                  type="button"
                  onClick={() => setShowConnection(false)}
                  className="rounded-pill border border-border px-4 py-2 text-sm"
                >
                  {t(locale, 'book.connection.cancel')}
                </button>
              </div>
              {connResults !== null && (
                <div className="mt-3 space-y-2">
                  {connResults.length === 0 ? (
                    <p className="text-sm text-muted">{t(locale, 'book.connection.none')}</p>
                  ) : (
                    <ul className="space-y-2">
                      {connResults.map((trip) => (
                        <li
                          key={trip.tripId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-medium border border-border p-3"
                        >
                          <div className="text-sm">
                            <p className="font-medium text-text">
                              {trip.company.name} · {trip.boarding.name} → {trip.alighting.name}
                            </p>
                            <p className="text-muted">
                              {formatDateTime(trip.departureAt)} ·{' '}
                              {formatMoney(trip.fare.amount, trip.fare.currency)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => addConnection(trip)}
                            className="rounded-pill bg-brand px-3 py-1.5 text-sm text-white"
                          >
                            {t(locale, 'book.connection.addLeg')}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      <section
        className="rounded-large border border-border bg-surface p-4 shadow-card sm:p-6"
        aria-label="Passenger details"
      >
        <h2 className="text-heading font-semibold text-text">
          {t(locale, 'book.passenger.title')}
        </h2>
        {!user && (
          <p className="mt-2 rounded-medium bg-accent-soft p-3 text-sm text-accent-strong">
            <Link to="/login" className="font-medium underline">
              {t(locale, 'book.passenger.signInLink')}
            </Link>{' '}
            to hold seats and keep your bookings.
          </p>
        )}
        <div className="mt-4 space-y-3">
          {passengers.map((passenger, index) => (
            <div key={index} className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={`passenger-name-${index}`}
                  className="mb-1 block text-label text-text"
                >
                  {t(locale, 'book.passenger.name', { n: index + 1 })}
                </label>
                <input
                  id={`passenger-name-${index}`}
                  className="w-full rounded-medium border border-border p-2.5"
                  value={passenger.fullName}
                  disabled={!!bookingResult}
                  onChange={(e) =>
                    setPassengers((prev) =>
                      prev.map((p, i) => (i === index ? { ...p, fullName: e.target.value } : p)),
                    )
                  }
                />
              </div>
              <div>
                <label
                  htmlFor={`passenger-phone-${index}`}
                  className="mb-1 block text-label text-text"
                >
                  {t(locale, 'book.passenger.phone', { n: index + 1 })}
                </label>
                <PhoneInput
                  id={`passenger-phone-${index}`}
                  value={passenger.phone}
                  disabled={!!bookingResult}
                  onChange={(value) => {
                    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, phone: value } : p)));
                    setConfirmedPhones((prev) => ({ ...prev, [index]: '' }));
                  }}
                />
                <PhoneConfirmPrompt
                  localDigits={passenger.phone}
                  confirmed={confirmedPhones[index] === passenger.phone && needsKenyanPhoneConfirmation(passenger.phone)}
                  onEdit={() => {
                    setConfirmedPhones((prev) => ({ ...prev, [index]: '' }));
                    document.getElementById(`passenger-phone-${index}`)?.focus();
                  }}
                  onConfirm={() => setConfirmedPhones((prev) => ({ ...prev, [index]: passenger.phone }))}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 rounded-medium bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-sm text-muted">
              <Users size={15} aria-hidden="true" />
              {t(locale, 'book.totals.label')}
            </span>
            <strong className="text-numeric font-medium text-brand-strong">
              {formatMoney(
                bookingResult ? combinedTotal : estimatedTotal.total,
                bookingResult ? combinedCurrency : estimatedTotal.currency,
              )}
            </strong>
          </div>
          <p className="mt-1 text-sm text-muted">
            {legs
              .map(
                (leg) => `${leg.label}: ${selectedLabels(leg.id) || t(locale, 'book.leg.noneYet')}`,
              )
              .join(' · ')}
          </p>
          {!estimatedTotal.complete && !bookingResult && (
            <p className="mt-1 text-caption text-muted">{t(locale, 'book.fareUpdates')}</p>
          )}
        </div>

        <div
          className="mt-4 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-4 py-3"
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
        >
          <button
            type="button"
            onClick={holdSeats}
            disabled={!canHold}
            className="inline-flex w-full items-center justify-center gap-2 rounded-pill bg-brand px-5 py-3 font-medium text-white disabled:opacity-50 sm:w-auto"
          >
            {saving ? t(locale, 'book.holding') : t(locale, 'book.holdSeats')}
            <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => loadAvailabilityForLegs(legs)}
            disabled={saving || !!bookingResult}
            className="ml-2 inline-flex items-center gap-1.5 rounded-pill border border-border px-4 py-3 text-sm disabled:opacity-50"
          >
            <RefreshCw size={15} aria-hidden="true" />
            {t(locale, 'book.refreshSeats')}
          </button>
        </div>
      </section>

      {bookingResult && (
        <section
          data-testid="booking-held-panel"
          className="rounded-large border-2 border-accent bg-accent-soft p-5 shadow-card"
          aria-label="Seat hold result"
        >
          <h2 className="text-heading font-semibold text-text">{t(locale, 'book.held.title')}</h2>
          <p className="mt-1 text-sm text-text">
            {t(locale, 'book.held.body', {
              refs: allBookings.map((b: any) => b.reference).join(' and '),
            })}
          </p>
          <p className="mt-2 text-sm text-text">
            {t(locale, 'book.held.seats')}: <strong>{combinedSeats.join(', ')}</strong>
          </p>
          <p className="mt-1 text-sm text-text">
            {t(locale, 'book.held.total')}:{' '}
            <strong>{formatMoney(combinedTotal, combinedCurrency)}</strong>
          </p>
          <p className="mt-2 text-sm text-text">
            <HoldCountdown
              expiresAt={bookingResult.holdExpiresAt}
              label={t(locale, 'hold.label')}
              className="font-medium"
            />
          </p>
          <Link
            to={`/bookings/${bookingResult.id}`}
            className="mt-4 inline-flex items-center gap-2 rounded-pill bg-brand px-4 py-2 text-sm font-medium text-white"
          >
            {t(locale, 'book.held.view')}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
