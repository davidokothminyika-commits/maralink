import { useLocale, t } from './i18n';

export default function RouteMapIllustration() {
  const { locale } = useLocale();
  return (
    <div className="relative w-full overflow-hidden rounded-medium border border-border bg-surface p-3 shadow-card">
      <p className="mb-2 text-caption text-muted">{t(locale, 'routeMap.illustration')}</p>
      <svg
        viewBox="0 0 320 90"
        className="h-24 w-full"
        role="img"
        aria-label={t(locale, 'routeMap.aria')}
      >
        <path
          d="M 20 60 Q 80 20 160 45 T 300 30"
          fill="none"
          stroke="#DCE3EF"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M 20 60 Q 80 20 160 45 T 300 30"
          fill="none"
          stroke="#3674D5"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="6 6"
          className="route-map-dash"
        />
        {[
          [20, 60],
          [160, 45],
          [300, 30],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="5" fill="#3674D5" />
        ))}
        <g className="route-map-bus">
          <rect x="-10" y="-6" width="20" height="12" rx="3" fill="#DB8F30" />
          <circle cx="-6" cy="7" r="2" fill="#0F1F3A" />
          <circle cx="6" cy="7" r="2" fill="#0F1F3A" />
        </g>
      </svg>
      <style>{`
        .route-map-bus {
          offset-path: path('M 20 60 Q 80 20 160 45 T 300 30');
          animation: route-map-move 4s linear infinite;
        }
        .route-map-dash {
          animation: route-map-dash 2s linear infinite;
        }
        @keyframes route-map-move {
          0% { offset-distance: 0%; }
          100% { offset-distance: 100%; }
        }
        @keyframes route-map-dash {
          0% { stroke-dashoffset: 0; }
          100% { stroke-dashoffset: -12; }
        }
        @media (prefers-reduced-motion: reduce) {
          .route-map-bus, .route-map-dash { animation: none; }
        }
      `}</style>
    </div>
  );
}
