/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpDown, Bus, Calendar, MapPin, Search, Users } from 'lucide-react';
import { api } from '../api';
import { dateInputValue, formatDateTime, formatMoney } from '../format';
import { useLocale, t } from '../i18n';
import { useAuth } from '../auth';
import ProgressSteps from '../ProgressSteps';
import RouteMapIllustration from '../RouteMapIllustration';

export default function SearchPage() {
  const nav = useNavigate();
  const { locale } = useLocale();
  const { user } = useAuth();
  const nairobiToday = (() => {
    const shifted = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const y = shifted.getUTCFullYear();
    const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const d = String(shifted.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  })();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const [locations, setLocations] = useState<Array<{ id: string; name: string }>>([]);
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [date, setDate] = useState(dateInputValue(tomorrow));
  const [journeyType, setJourneyType] = useState<'ONE_WAY' | 'RETURN'>('ONE_WAY');
  const [returnDate, setReturnDate] = useState(() => {
    const d = new Date(tomorrow);
    d.setDate(d.getDate() + 1);
    return dateInputValue(d);
  });
  const [passengers, setPassengers] = useState(1);
  const [loading, setLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState('');
  const [outboundResults, setOutboundResults] = useState<any[] | null>(null);
  const [returnResults, setReturnResults] = useState<any[] | null>(null);
  const [selectedOutbound, setSelectedOutbound] = useState<any | null>(null);
  const [selectedReturn, setSelectedReturn] = useState<any | null>(null);

  useEffect(() => {
    setLoading(true);
    api('/search/locations')
      .then((list) => setLocations(Array.isArray(list) ? list : []))
      .catch((e: any) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  async function search() {
    setError('');
    setSelectedOutbound(null);
    setSelectedReturn(null);
    setOutboundResults(null);
    setReturnResults(null);
    if (!origin || !destination) {
      setError(t(locale, 'search.error.originDestination'));
      return;
    }
    if (origin === destination) {
      setError(t(locale, 'search.error.same'));
      return;
    }
    setSearching(true);
    try {
      const query = (params: Record<string, string>) => {
        const q = new URLSearchParams(params);
        return api(`/search?${q.toString()}`);
      };
      const outbound = await query({
        originLocationId: origin,
        destinationLocationId: destination,
        date,
        passengers: String(passengers),
      });
      setOutboundResults(Array.isArray(outbound) ? outbound : []);
      if (journeyType === 'RETURN') {
        const returning = await query({
          originLocationId: destination,
          destinationLocationId: origin,
          date: returnDate,
          passengers: String(passengers),
        });
        setReturnResults(Array.isArray(returning) ? returning : []);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSearching(false);
    }
  }

  function chooseOutbound(trip: any) {
    if (journeyType === 'ONE_WAY') {
      const q = new URLSearchParams({
        tripId: trip.tripId,
        from: trip.boarding.locationId,
        to: trip.alighting.locationId,
        passengers: String(passengers),
        date,
      });
      nav(`/book?${q.toString()}`);
      return;
    }
    setSelectedOutbound(trip);
  }

  function chooseReturn(trip: any) {
    setSelectedReturn(trip);
  }

  function continueReturn() {
    if (!selectedOutbound || !selectedReturn) return;
    const q = new URLSearchParams({
      tripId: selectedOutbound.tripId,
      from: selectedOutbound.boarding.locationId,
      to: selectedOutbound.alighting.locationId,
      passengers: String(passengers),
      returnTripId: selectedReturn.tripId,
      returnFrom: selectedReturn.boarding.locationId,
      returnTo: selectedReturn.alighting.locationId,
      date,
      returnDate,
    });
    nav(`/book?${q.toString()}`);
  }

  function swapRoute() {
    const tmp = origin;
    setOrigin(destination);
    setDestination(tmp);
  }

  function TripCard({
    trip,
    selected,
    onSelect,
    actionLabel,
  }: {
    trip: any;
    selected: boolean;
    onSelect: () => void;
    actionLabel: string;
  }) {
    return (
      <li
        className={`rounded-large border bg-surface p-5 shadow-card transition-colors ${
          selected ? 'border-brand ring-2 ring-brand-soft' : 'border-transparent hover:border-brand'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand">
              <Bus size={16} aria-hidden="true" />
            </span>
            <span className="font-label text-label text-text">{trip.company.name}</span>
          </div>
          <span className="rounded-full bg-brand-soft px-3 py-1 font-caption text-caption text-brand-strong">
            {trip.boarding.name} → {trip.alighting.name}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-[auto_1fr_auto] items-center gap-3">
          <div className="flex flex-col gap-1">
            <span className="font-numeric text-numeric text-text tabular-nums">
              {formatDateTime(trip.departureAt).split(',')[1]?.trim() ??
                formatDateTime(trip.departureAt)}
            </span>
            <span className="font-caption text-caption text-muted">{trip.boarding.name}</span>
          </div>
          <div className="flex flex-col items-center gap-1 px-1">
            <span className="font-caption text-caption text-muted tabular-nums">Trip</span>
            <div className="flex w-full items-center gap-1">
              <span className="h-2 w-2 shrink-0 rounded-full bg-accent" />
              <span className="w-full border-t border-border" />
              <span className="h-2 w-2 shrink-0 rounded-full bg-brand" />
            </div>
            <span className="font-caption text-caption text-muted">Est. arrival</span>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="font-numeric text-numeric text-text tabular-nums">
              {trip.alighting.name}
            </span>
            <span className="font-caption text-caption text-muted">{trip.alighting.name}</span>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-border pt-3">
          <div className="flex items-center gap-1.5 text-muted">
            <Users size={14} className="text-brand" aria-hidden="true" />
            <span className="font-caption text-caption tabular-nums">
              {t(locale, 'search.seatsAvailable', {
                available: trip.availableSeats,
                total: trip.totalSeats,
              })}
            </span>
          </div>
          <span className="font-numeric text-numeric text-brand tabular-nums">
            {formatMoney(trip.fare.amount, trip.fare.currency)}
          </span>
        </div>

        <button
          type="button"
          onClick={onSelect}
          className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-pill px-4 py-2.5 font-label text-label font-medium ${
            selected ? 'bg-brand-soft text-brand-strong' : 'bg-brand text-white'
          }`}
        >
          {selected ? t(locale, 'search.selected') : actionLabel}
          {!selected && <ArrowRight size={15} aria-hidden="true" />}
        </button>
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <ProgressSteps current="search" loggedIn={!!user} />

      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
          <Bus size={24} aria-hidden="true" />
        </span>
        <div>
          <h1 className="font-display text-display text-text">{t(locale, 'search.title')}</h1>
          <p className="font-body text-body text-muted">{t(locale, 'search.subtitle')}</p>
        </div>
      </div>

      <section
        className="rounded-large border border-border bg-surface p-5 shadow-card sm:p-6"
        aria-label={t(locale, 'search.section')}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            search();
          }}
        >
          <div className="relative flex flex-col gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-caption text-caption text-muted">
                {t(locale, 'search.origin')}
              </span>
              <div className="flex min-h-[48px] items-center gap-3 rounded-medium border border-border bg-surface px-4 py-2 focus-within:outline focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                  <MapPin size={16} aria-hidden="true" />
                </span>
                <select
                  id="search-origin"
                  aria-label={t(locale, 'search.origin')}
                  className="w-full border-0 bg-transparent p-0 font-body text-body text-text focus:ring-0"
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  disabled={loading}
                >
                  <option value="">{t(locale, 'search.origin.choose')}</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            </label>

            <button
              type="button"
              aria-label="Swap origin and destination"
              onClick={swapRoute}
              className="absolute right-4 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-surface text-brand shadow-card transition-colors hover:bg-brand-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
            >
              <ArrowUpDown size={18} aria-hidden="true" />
            </button>

            <label className="flex flex-col gap-1">
              <span className="font-caption text-caption text-muted">
                {t(locale, 'search.destination')}
              </span>
              <div className="flex min-h-[48px] items-center gap-3 rounded-medium border border-border bg-surface px-4 py-2 focus-within:outline focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
                  <MapPin size={16} aria-hidden="true" />
                </span>
                <select
                  id="search-destination"
                  aria-label={t(locale, 'search.destination')}
                  className="w-full border-0 bg-transparent p-0 font-body text-body text-text focus:ring-0"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  disabled={loading}
                >
                  <option value="">{t(locale, 'search.destination.choose')}</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-caption text-caption text-muted">
                {t(locale, 'search.date')}
              </span>
              <div className="flex min-h-[48px] items-center gap-2 rounded-small border border-border bg-surface px-3 py-2 focus-within:outline focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2">
                <Calendar size={16} className="shrink-0 text-brand" aria-hidden="true" />
                <input
                  id="search-date"
                  type="date"
                  min={nairobiToday}
                  aria-label={t(locale, 'search.date')}
                  className="w-full border-0 bg-transparent p-0 font-label text-label text-text focus:ring-0"
                  value={date < nairobiToday ? nairobiToday : date}
                  onChange={(e) => setDate(e.target.value < nairobiToday ? nairobiToday : e.target.value)}
                />
              </div>
            </label>

            <div className="flex flex-col gap-1">
              <span className="font-caption text-caption text-muted">
                {t(locale, 'search.passengers')}
              </span>
              <div className="flex min-h-[48px] items-center justify-between gap-2 rounded-small border border-border bg-surface px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Users size={16} className="shrink-0 text-brand" aria-hidden="true" />
                  <input
                    id="search-passengers"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={6}
                    aria-label={t(locale, 'search.passengers')}
                    className="w-full border-0 bg-transparent p-0 text-center font-label text-label text-text focus:ring-0"
                    value={passengers}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isNaN(n)) return;
                      setPassengers(Math.max(1, Math.min(6, n || 1)));
                    }}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label="Decrease passengers"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand-strong transition-colors hover:bg-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                    onClick={() => setPassengers((p) => Math.max(1, p - 1))}
                    disabled={passengers <= 1}
                  >
                    -
                  </button>
                  <button
                    type="button"
                    aria-label="Increase passengers"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft text-brand-strong transition-colors hover:bg-border focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                    onClick={() => setPassengers((p) => Math.min(6, p + 1))}
                    disabled={passengers >= 6}
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="search-journey-type" className="font-caption text-caption text-muted">
              {t(locale, 'search.journeyType')}
            </label>
            <select
              id="search-journey-type"
              aria-label={t(locale, 'search.journeyType')}
              className="min-h-[48px] w-full rounded-small border border-border bg-surface px-3 py-2 font-body text-body text-text focus:outline focus:outline-2 focus:outline-brand focus:outline-offset-2"
              value={journeyType}
              onChange={(e) => setJourneyType(e.target.value as 'ONE_WAY' | 'RETURN')}
            >
              <option value="ONE_WAY">{t(locale, 'search.journey.oneWay')}</option>
              <option value="RETURN">{t(locale, 'search.journey.return')}</option>
            </select>
          </div>

          {journeyType === 'RETURN' && (
            <label className="flex flex-col gap-1">
              <span className="font-caption text-caption text-muted">
                {t(locale, 'search.returnDate')}
              </span>
              <div className="flex min-h-[48px] items-center gap-2 rounded-small border border-border bg-surface px-3 py-2 focus-within:outline focus-within:outline-2 focus-within:outline-brand focus-within:outline-offset-2">
                <Calendar size={16} className="shrink-0 text-brand" aria-hidden="true" />
                <input
                  id="search-return-date"
                  type="date"
                  aria-label={t(locale, 'search.returnDate')}
                  className="w-full border-0 bg-transparent p-0 font-label text-label text-text focus:ring-0"
                  value={returnDate}
                  onChange={(e) => setReturnDate(e.target.value)}
                />
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={searching || loading}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-pill bg-brand px-6 py-3 font-label text-label font-medium text-white transition-colors hover:bg-brand-strong disabled:opacity-50"
          >
            <Search size={18} aria-hidden="true" />
            {searching ? t(locale, 'search.submitting') : t(locale, 'search.submit')}
          </button>
        </form>
      </section>

      <RouteMapIllustration />

      {error && (
        <p
          role="alert"
          className="rounded-medium border border-accent bg-accent-soft px-4 py-3 text-sm text-accent-strong"
        >
          {error}
        </p>
      )}

      {outboundResults !== null && (
        <section className="space-y-3" aria-label="Outbound trips">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-heading text-text">{t(locale, 'search.outbound')}</h2>
            <span className="font-caption text-caption text-muted">
              {outboundResults.length} trips available
            </span>
          </div>
          {outboundResults.length === 0 ? (
            <p className="rounded-medium border border-border bg-surface p-4 text-sm text-muted">
              {t(locale, 'search.outbound.empty')}
            </p>
          ) : (
            <ul className="space-y-3">
              {outboundResults.map((trip) => (
                <TripCard
                  key={trip.tripId}
                  trip={trip}
                  selected={selectedOutbound?.tripId === trip.tripId}
                  onSelect={() => chooseOutbound(trip)}
                  actionLabel={t(locale, 'search.select')}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {journeyType === 'RETURN' && returnResults !== null && (
        <section className="space-y-3" aria-label="Return trips">
          <h2 className="font-heading text-heading text-text">{t(locale, 'search.return')}</h2>
          {returnResults.length === 0 ? (
            <p className="rounded-medium border border-border bg-surface p-4 text-sm text-muted">
              {t(locale, 'search.return.empty')}
            </p>
          ) : (
            <ul className="space-y-3">
              {returnResults.map((trip) => (
                <TripCard
                  key={trip.tripId}
                  trip={trip}
                  selected={selectedReturn?.tripId === trip.tripId}
                  onSelect={() => chooseReturn(trip)}
                  actionLabel={t(locale, 'search.selectReturn')}
                />
              ))}
            </ul>
          )}
          {selectedOutbound && selectedReturn && (
            <button
              type="button"
              onClick={continueReturn}
              className="inline-flex w-full items-center justify-center gap-2 rounded-pill bg-brand px-5 py-3 font-label text-label font-medium text-white"
            >
              {t(locale, 'search.continue')}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          )}
        </section>
      )}
    </div>
  );
}
