interface TitleScreenProps {
  bestLapFormatted: string;
  onStart: () => void;
}

export function TitleScreen({ bestLapFormatted, onStart }: TitleScreenProps) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-12"
      style={{
        background:
          'radial-gradient(ellipse 58% 52% at 0% 0%, rgba(7, 12, 24, 0.72) 0%, rgba(7, 12, 24, 0.28) 58%, rgba(7, 12, 24, 0) 100%)',
      }}
    >
      {/* Top-Left Negative Space Lockup (leaves Garage Hub & coupe clear in lower-center) */}
      <div className="max-w-lg">
        <svg
          viewBox="0 0 460 124"
          className="w-full max-w-[430px] h-auto drop-shadow-[0_6px_22px_rgba(0,0,0,0.75)]"
          role="img"
          aria-label="Night Shift: District 04"
        >
          {/* Minimalist road-chevron mark */}
          <polygon points="0,12 18,12 8,54 -10,54" transform="translate(12, 0)" fill="#f59e0b" />
          <polygon points="24,12 34,12 24,54 14,54" transform="translate(12, 0)" fill="#22d3ee" opacity="0.92" />

          {/* Main Display Wordmark */}
          <text
            x="58"
            y="52"
            fill="#f8fafc"
            fontFamily="Oxanium, system-ui, sans-serif"
            fontSize="50"
            fontWeight="800"
            letterSpacing="3"
          >
            NIGHT SHIFT
          </text>

          {/* Hairline horizontal rule */}
          <line x1="2" y1="68" x2="432" y2="68" stroke="#94a3b8" strokeOpacity="0.4" strokeWidth="1.5" />
          <line x1="2" y1="68" x2="112" y2="68" stroke="#f59e0b" strokeWidth="2.5" />

          {/* District Sub-lockup */}
          <text
            x="4"
            y="102"
            fill="#fbbf24"
            fontFamily="Oxanium, system-ui, sans-serif"
            fontSize="24"
            fontWeight="700"
            letterSpacing="8"
          >
            DISTRICT 04
          </text>
          <text
            x="248"
            y="100"
            fill="#94a3b8"
            fontFamily="JetBrains Mono, monospace"
            fontSize="12"
            fontWeight="500"
            letterSpacing="2"
          >
            5-GATE LOOP · 3 LAPS
          </text>
        </svg>

        <div className="pointer-events-auto mt-7 flex flex-wrap items-center gap-6">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="font-display rounded-md bg-amber-500 px-8 py-3 text-base font-bold tracking-[0.14em] text-slate-950 shadow-[0_8px_24px_rgba(245,158,11,0.35)] transition hover:bg-amber-400 active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 cursor-pointer"
          >
            DRIVE
          </button>

          {bestLapFormatted !== '--:--.-' && (
            <div className="hud-text-shadow flex flex-col">
              <span className="text-[10px] font-medium tracking-[0.2em] text-slate-400">
                BEST LAP
              </span>
              <span className="font-mono-hud text-lg font-bold text-slate-100">
                {bestLapFormatted}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Safe-Margin Single Flat Control Hint */}
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold tracking-[0.06em] text-slate-100"
        style={{ textShadow: '0 2px 10px rgba(4, 8, 18, 0.98), 0 0 4px rgba(4, 8, 18, 0.95)' }}
      >
        <span>WASD Drive</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>Space Drift</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>Shift Boost</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>C Camera</span>
        <span aria-hidden="true" className="text-slate-400">·</span>
        <span>R Reset</span>
      </div>
    </div>
  );
}
