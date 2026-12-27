import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, Clock3, Languages, Wifi } from 'lucide-react';
import { DEFAULT_LOCALE, type HealthResponse, type Locale } from '@maralink/shared';
import { nextLocale, translate } from './i18n';

type ApiState = 'checking' | 'connected' | 'unavailable';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1';

export function App() {
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [apiState, setApiState] = useState<ApiState>('checking');

  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch(`${API_BASE_URL}/health`, { signal: controller.signal });
        if (!response.ok) throw new Error('API health check failed');
        const body = (await response.json()) as HealthResponse;
        if (!cancelled) {
          setApiState(body.data?.status === 'ok' ? 'connected' : 'unavailable');
        }
      } catch (error) {
        if (!cancelled && !(error instanceof DOMException && error.name === 'AbortError')) {
          setApiState('unavailable');
        }
      }
    }

    void checkHealth();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-[10] border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-pill bg-brand text-brand-contrast">
              <Wifi aria-hidden="true" size={20} strokeWidth={2} />
            </span>
            <div>
              <p className="text-heading text-text">{t('app.title')}</p>
              <p className="text-caption text-muted">{t('app.tagline')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLocale(nextLocale(locale))}
            className="flex min-h-[44px] items-center gap-2 rounded-pill border border-border bg-surface px-4 text-label text-text transition-colors duration-fast ease-out hover:bg-brand-soft"
            aria-label={`${t('language.toggle')} (${t('language.current')})`}
          >
            <Languages aria-hidden="true" size={18} strokeWidth={2} />
            <span>{locale === 'en' ? 'Kiswahili' : 'English'}</span>
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-8 sm:px-6">
        <section className="rounded-large bg-surface p-6 shadow-card">
          <span className="inline-flex items-center rounded-pill bg-brand-soft px-3 py-1 text-caption text-brand-strong">
            {t('foundation.badge')}
          </span>
          <h1 className="mt-4 text-display text-text">{t('shell.heading')}</h1>
          <p className="mt-2 max-w-2xl text-body text-muted">{t('shell.description')}</p>
        </section>

        <section
          className="rounded-large bg-surface p-6 shadow-card"
          aria-live="polite"
          aria-busy={apiState === 'checking'}
        >
          <h2 className="text-heading text-text">{t('api.heading')}</h2>
          <div className="mt-3 flex items-start gap-3">
            {apiState === 'checking' && (
              <>
                <Clock3 aria-hidden="true" className="mt-0.5 text-accent-strong" size={20} />
                <p className="text-body text-muted">{t('api.checking')}</p>
              </>
            )}
            {apiState === 'connected' && (
              <>
                <CircleCheck aria-hidden="true" className="mt-0.5 text-success" size={20} />
                <p className="text-body text-success">{t('api.connected')}</p>
              </>
            )}
            {apiState === 'unavailable' && (
              <>
                <CircleX aria-hidden="true" className="mt-0.5 text-accent-strong" size={20} />
                <p className="text-body text-accent-strong">{t('api.unavailable')}</p>
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto w-full max-w-5xl px-4 py-4 text-caption text-muted sm:px-6">
          {t('footer.note')}
        </div>
      </footer>
    </div>
  );
}
