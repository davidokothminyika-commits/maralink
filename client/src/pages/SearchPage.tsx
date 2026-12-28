/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bus, Calendar, MapPin, Search, Users } from 'lucide-react';
import { api } from '../api';
import { dateInputValue, formatDateTime, formatMoney } from '../format';
import { useLocale, t } from '../i18n';

export default function SearchPage() {
  const nav = useNavigate();
  const { locale } = useLocale();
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
        className={`rounded-medium border bg-surface p-4 shadow-card ${selected ? 'border-brand ring-2 ring-brand-soft' : 'border-border'}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="font-semibold text-text">{trip.company.name}</p>
            <p className="text-sm text-muted">
              {trip.boarding.name} → {trip.alighting.name}
            </p>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Calendar size={15} aria-hidden="true" />
              {formatDateTime(trip.departureAt)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-numeric font-medium text-brand-strong">{formatMoney(trip.fare.amount, trip.fare.currency)}</p>
            <p className="text-caption text-muted">
              {t(locale, 'search.seatsAvailable', { available: trip.availableSeats, total: trip.totalSeats })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onSelect}
          className={`mt-3 inline-flex items-center gap-2 rounded-pill px-4 py-2 text-sm font-medium ${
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
      <div className="flex items-center gap-2">
        <Bus size={24} className="text-brand" aria-hidden="true" />
        <div>
          <h1 className="text-display font-semibold text-text">{t(locale, 'search.title')}</h1>
          <p className="text-sm text-muted">{t(locale, 'search.subtitle')}</p>
        </div>
      </div>

      <section className="rounded-large border border-border bg-surface p-4 shadow-card sm:p-6" aria-label={t(locale, 'search.section')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="search-origin" className="mb-1 block text-label text-text">
              <MapPin size={14} className="mr-1 inline" aria-hidden="true" />
              {t(locale, 'search.origin')}
            </label>
            <select
              id="search-origin"
              className="w-full rounded-medium border border-border p-2.5"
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
          <div>
            <label htmlFor="search-destination" className="mb-1 block text-label text-text">
              <MapPin size={14} className="mr-1 inline" aria-hidden="true" />
              {t(locale, 'search.destination')}
            </label>
            <select
              id="search-destination"
              className="w-full rounded-medium border border-border p-2.5"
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
          <div>
            <label htmlFor="search-date" className="mb-1 block text-label text-text">
              <Calendar size={14} className="mr-1 inline" aria-hidden="true" />
              {t(locale, 'search.date')}
            </label>
            <input
              id="search-date"
              type="date"
              className="w-full rounded-medium border border-border p-2.5"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="search-passengers" className="mb-1 block text-label text-text">
              <Users size={14} className="mr-1 inline" aria-hidden="true" />
              {t(locale, 'search.passengers')}
            </label>
            <input
              id="search-passengers"
              type="number"
              min={1}
              max={6}
              className="w-full rounded-medium border border-border p-2.5"
              value={passengers}
              onChange={(e) => setPassengers(Math.max(1, Math.min(6, Number(e.target.value) || 1)))}
            />
          </div>
          <div>
            <label htmlFor="search-journey-type" className="mb-1 block text-label text-text">
              {t(locale, 'search.journeyType')}
            </label>
            <select
              id="search-journey-type"
              className="w-full rounded-medium border border-border p-2.5"
              value={journeyType}
              onChange={(e) => setJourneyType(e.target.value as 'ONE_WAY' | 'RETURN')}
            >
              <option value="ONE_WAY">{t(locale, 'search.journey.oneWay')}</option>
              <option value="RETURN">{t(locale, 'search.journey.return')}</option>
            </select>
          </div>
          {journeyType === 'RETURN' && (
            <div>
              <label htmlFor="search-return-date" className="mb-1 block text-label text-text">
                <Calendar size={14} className="mr-1 inline" aria-hidden="true" />
                {t(locale, 'search.returnDate')}
              </label>
              <input
                id="search-return-date"
                type="date"
                className="w-full rounded-medium border border-border p-2.5"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={search}
          disabled={searching || loading}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-pill bg-brand px-5 py-3 font-medium text-white disabled:opacity-50 sm:w-auto"
        >
          <Search size={17} aria-hidden="true" />
          {searching ? t(locale, 'search.submitting') : t(locale, 'search.submit')}
        </button>
        {error && (
          <p role="alert" className="mt-3 text-sm text-accent-strong">
            {error}
          </p>
        )}
      </section>

      {outboundResults !== null && (
        <section className="space-y-3" aria-label="Outbound trips">
          <h2 className="text-heading font-semibold text-text">{t(locale, 'search.outbound')}</h2>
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
          <h2 className="text-heading font-semibold text-text">{t(locale, 'search.return')}</h2>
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
              className="inline-flex items-center gap-2 rounded-pill bg-brand px-5 py-3 font-medium text-white"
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
