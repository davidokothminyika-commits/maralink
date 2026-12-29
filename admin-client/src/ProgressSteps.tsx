import { useLocale, t, type MessageKey } from './i18n';

const STEPS = ['search', 'seats', 'details', 'verify', 'pay', 'receipt'] as const;
type Step = (typeof STEPS)[number];

const LABEL_KEY: Record<Step, MessageKey> = {
  search: 'progress.search',
  seats: 'progress.seats',
  details: 'progress.details',
  verify: 'progress.verify',
  pay: 'progress.pay',
  receipt: 'progress.receipt',
};

export default function ProgressSteps({
  current,
  loggedIn,
}: {
  current: Step;
  loggedIn: boolean;
}) {
  const { locale } = useLocale();
  const currentIndex = STEPS.indexOf(current);
  return (
    <nav aria-label={t(locale, 'progress.aria')} className="w-full">
      <ol className="flex items-center justify-between gap-1">
        {STEPS.map((step, index) => {
          const done =
            index < currentIndex || (step === 'verify' && loggedIn && index <= currentIndex);
          const active = index === currentIndex;
          return (
            <li key={step} className="flex-1 min-w-0">
              <div className="flex flex-col items-center gap-1">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-caption font-medium ${
                    done
                      ? 'bg-success text-white'
                      : active
                        ? 'bg-brand text-white'
                        : 'bg-border text-muted'
                  }`}
                  aria-current={active ? 'step' : undefined}
                >
                  {done ? '✓' : index + 1}
                </span>
                <span
                  className={`truncate text-[10px] font-medium ${
                    active ? 'text-brand-strong' : 'text-muted'
                  }`}
                >
                  {t(locale, LABEL_KEY[step])}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}