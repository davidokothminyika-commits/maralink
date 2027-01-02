/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Calendar, Plus, RefreshCw, Users } from 'lucide-react';
import { normalizeKenyanPhone, getKenyanPhoneValidationReason, needsKenyanPhoneConfirmation } from '@maralink/shared';
import { api } from '../api';
import { useAuth } from '../auth';
import { dateInputValue, formatDateTime, formatMoney } from '../format';
import { useLocale, t } from '../i18n';
import SeatMap, { normalizeLayoutSeats } from '../SeatMap';
import ProgressSteps from '../ProgressSteps';
import {
  Alert,
  Button,
  buttonClass,
  Card,
  EmptyState,
  Field,
  inputClass,
  PageHeader,
  selectClass,
} from '../components/ui';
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
  const navigate = useNavigate();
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
    legs.length > 0 &&
    legs.every((leg) => {
      const avail = availabilities[leg.id];
      return (
        !!avail && !legErrors[leg.id] && (selectedSeats[leg.id] ?? []).length === passengerCount
      );
    }) &&
    passengers.every((p) => p.fullName.trim().length > 0);

  async function holdSeats() {
    if (submittingRef.current) return;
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
            ? (locale === 'sw' ? 'Nambari ya simu lazima iwe na tarakimu 9 hadi 12 baada ya +254.' : 'Phone number must have 9 to 12 digits after +254.')
            : t(locale, 'payment.phoneInvalid');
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
      const bookingId = data?.booking?.id ?? data?.bookings?.[0]?.id;
      if (!bookingId) {
        setError(t(locale, 'book.error.hold'));
        return;
      }
      navigate(`/payment?bookingId=${encodeURIComponent(bookingId)}`);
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
      <EmptyState
        icon={Calendar}
        title={t(locale, 'book.chooseTripFirst.title')}
        description={t(locale, 'book.chooseTripFirst.body')}
        action={
          <Link to="/search" className={buttonClass('primary')}>
            {t(locale, 'book.searchTrips')}
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6 pb-[max(2rem,env(safe-area-inset-bottom))]">
      <ProgressSteps current="seats" loggedIn={!!user} />
      <PageHeader
        title={t(locale, 'book.chooseSeats.title')}
        subtitle={t(locale, 'book.chooseSeats.subtitle', {
          count: passengerCount,
          plural: passengerCount === 1 ? '' : 's',
        })}
      />

      {notice && <Alert tone="warning">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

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
          <Card key={leg.id} ariaLabel={`${leg.label} leg`} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-heading text-heading text-text">{leg.label}</h2>
                {avail ? (
                  <>
                    <p className="mt-1 font-body text-label text-muted">
                      {avail.trip.company.name} · {formatDateTime(avail.trip.departureAt)}
                    </p>
                    <p className="mt-1 flex items-center gap-1.5 font-caption text-caption text-muted">
                      <Calendar size={14} aria-hidden="true" />
                      Boarding and alighting determine which seats are available.
                    </p>
                  </>
                ) : (
                  <p className="mt-1 font-body text-label text-muted">
                    {legLoading[leg.id]
                      ? t(locale, 'book.leg.loading')
                      : t(locale, 'book.leg.waiting')}
                  </p>
                )}
              </div>
              {avail && (
                <p className="font-numeric text-numeric text-brand-strong">
                  {formatMoney(avail.fare.amount, avail.fare.currency)}{' '}
                  <span className="font-body text-caption text-muted">
                    {t(locale, 'book.perSeat')}
                  </span>
                </p>
              )}
            </div>

            {legErrors[leg.id] && <Alert tone="error">{legErrors[leg.id]}</Alert>}

            {stops.length > 0 && (
              <div className="grid gap-3 rounded-medium bg-background p-3 sm:grid-cols-2">
                <Field label={`${leg.label} boarding stop`} htmlFor={`${leg.id}-boarding`}>
                  <select
                    id={`${leg.id}-boarding`}
                    aria-label={`${leg.label} boarding stop`}
                    className={selectClass}
                    value={leg.boardingLocationId}
                    onChange={(e) => changeBoarding(leg, e.target.value)}
                  >
                    {boardingOptions.map((stop) => (
                      <option key={stop.locationId} value={stop.locationId}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={`${leg.label} alighting stop`} htmlFor={`${leg.id}-alighting`}>
                  <select
                    id={`${leg.id}-alighting`}
                    aria-label={`${leg.label} alighting stop`}
                    className={selectClass}
                    value={leg.alightingLocationId}
                    onChange={(e) => updateLeg(leg.id, { alightingLocationId: e.target.value })}
                  >
                    {alightingOptions.map((stop) => (
                      <option key={stop.locationId} value={stop.locationId}>
                        {stop.name}
                      </option>
                    ))}
                  </select>
                </Field>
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
                  busy={saving}
                />
                <div
                  className="rounded-medium bg-background p-3 font-body text-label"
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
                  <p className="mt-1 font-caption text-caption text-muted">
                    {t(locale, 'book.leg.holdTime', {
                      min: Math.round((avail.holdDurationSeconds ?? 600) / 60),
                    })}
                  </p>
                </div>
              </>
            ) : (
              <p className="font-body text-label text-muted">
                {legLoading[leg.id]
                  ? t(locale, 'book.leg.loadingSeats')
                  : t(locale, 'book.leg.seatMapUnavailable')}
              </p>
            )}
          </Card>
        );
      })}

      {legs.some((l) => l.kind !== 'return') && (
        <div>
          {!showConnection ? (
            <Button
              variant="secondary"
              onClick={openConnectionForm}
              icon={<Plus size={16} aria-hidden="true" />}
            >
              {t(locale, 'book.connection.add')}
            </Button>
          ) : (
            <Card ariaLabel="Add connecting leg" className="space-y-3">
              <div>
                <h2 className="font-heading text-heading text-text">
                  {t(locale, 'book.connection.title')}
                </h2>
                <p className="mt-1 font-body text-label text-muted">
                  {t(locale, 'book.connection.subtitle')}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t(locale, 'book.connection.origin')} htmlFor="connection-origin">
                  <select
                    id="connection-origin"
                    className={selectClass}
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
                </Field>
                <Field
                  label={t(locale, 'book.connection.destination')}
                  htmlFor="connection-destination"
                >
                  <select
                    id="connection-destination"
                    className={selectClass}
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
                </Field>
                <Field label={t(locale, 'book.connection.date')} htmlFor="connection-date">
                  <input
                    id="connection-date"
                    type="date"
                    className={inputClass}
                    value={connDate}
                    onChange={(e) => setConnDate(e.target.value)}
                  />
                </Field>
              </div>
              {connError && <Alert tone="error">{connError}</Alert>}
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={searchConnection}
                  disabled={connSearching}
                  loading={connSearching}
                >
                  {connSearching
                    ? t(locale, 'book.connection.searching')
                    : t(locale, 'book.connection.search')}
                </Button>
                <Button variant="tertiary" onClick={() => setShowConnection(false)}>
                  {t(locale, 'book.connection.cancel')}
                </Button>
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
                          <Button variant="secondary" size="sm" onClick={() => addConnection(trip)}>
                            {t(locale, 'book.connection.addLeg')}
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </Card>
          )}
        </div>
      )}

      <Card ariaLabel="Passenger details" className="space-y-4">
        <h2 className="font-heading text-heading text-text">{t(locale, 'book.passenger.title')}</h2>
        {!user && (
          <Alert tone="warning">
            <Link to="/login" className="font-medium underline">
              {t(locale, 'book.passenger.signInLink')}
            </Link>{' '}
            to hold seats and keep your bookings.
          </Alert>
        )}
        <div className="space-y-3">
          {passengers.map((passenger, index) => (
            <div key={index} className="grid gap-3 sm:grid-cols-2">
              <Field
                label={t(locale, 'book.passenger.name', { n: index + 1 })}
                htmlFor={`passenger-name-${index}`}
              >
                <input
                  id={`passenger-name-${index}`}
                  className={inputClass}
                  value={passenger.fullName}
                  onChange={(e) =>
                    setPassengers((prev) =>
                      prev.map((p, i) => (i === index ? { ...p, fullName: e.target.value } : p)),
                    )
                  }
                />
              </Field>
              <Field
                label={t(locale, 'book.passenger.phone', { n: index + 1 })}
                htmlFor={`passenger-phone-${index}`}
              >
                <PhoneInput
                  id={`passenger-phone-${index}`}
                  value={passenger.phone}
                  onChange={(value) => {
                    setPassengers((prev) => prev.map((p, i) => (i === index ? { ...p, phone: value } : p)));
                    setConfirmedPhones((prev: Record<number, string>) => ({ ...prev, [index]: '' }));
                  }}
                />
                <PhoneConfirmPrompt
                  localDigits={passenger.phone}
                  confirmed={confirmedPhones[index] === passenger.phone && needsKenyanPhoneConfirmation(passenger.phone)}
                  onEdit={() => {
                    setConfirmedPhones((prev: Record<number, string>) => ({ ...prev, [index]: '' }));
                    document.getElementById(`passenger-phone-${index}`)?.focus();
                  }}
                  onConfirm={() => setConfirmedPhones((prev: Record<number, string>) => ({ ...prev, [index]: passenger.phone }))}
                />
              </Field>
            </div>
          ))}
        </div>

        <div className="rounded-medium bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-body text-label text-muted">
              <Users size={15} aria-hidden="true" />
              {t(locale, 'book.totals.label')}
            </span>
            <strong className="font-numeric text-numeric text-brand-strong">
              {formatMoney(estimatedTotal.total, estimatedTotal.currency)}
            </strong>
          </div>
          <p className="mt-1 font-body text-label text-muted">
            {legs
              .map(
                (leg) => `${leg.label}: ${selectedLabels(leg.id) || t(locale, 'book.leg.noneYet')}`,
              )
              .join(' · ')}
          </p>
          {!estimatedTotal.complete && (
            <p className="mt-1 font-caption text-caption text-muted">
              {t(locale, 'book.fareUpdates')}
            </p>
          )}
        </div>
      </Card>

      <div
        className="mt-4 flex flex-wrap items-center gap-2 border-t border-border bg-surface px-4 py-3"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <Button
          onClick={holdSeats}
          disabled={!canHold}
          loading={saving}
          icon={<ArrowRight size={16} aria-hidden="true" />}
          className="w-full sm:w-auto"
        >
          {saving ? t(locale, 'book.holding') : t(locale, 'book.holdSeats')}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => loadAvailabilityForLegs(legs)}
          disabled={saving}
          aria-label={t(locale, 'book.refreshSeats')}
          icon={<RefreshCw size={15} aria-hidden="true" />}
        />
      </div>
    </div>
  );
}
