/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { NightShiftEngine } from './game/engine';
import {
  ENVIRONMENT_ORDER,
  ENVIRONMENT_PRESETS,
  formatTime,
  type EnvironmentPreset,
  type HudSnapshot,
  type QualityPreset,
} from './game/rules';
import { Minimap, type MinimapHandle } from './components/Minimap';
import { TitleScreen } from './components/TitleScreen';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  speedKmh: 0,
  gear: 'N',
  rpm: 880,
  surface: 'asphalt',
  boost: 100,
  isBoosting: false,
  isDrifting: false,
  driftAngleDeg: 0,
  cameraMode: 'chase',
  environment: 'day',
  onFoot: false,
  canExitVehicle: true,
  canEnterVehicle: false,
  nearbyNpcName: null,
  dialogue: null,
  lap: 1,
  totalLaps: 3,
  checkpointCleared: 0,
  checkpointsCount: 5,
  elapsedTime: 0,
  bestLapTime: null,
  lastLapTime: null,
  lastCheckpointLabel: 'Central Exchange',
  fps: 60,
  toastText: null,
  cash: 0,
  wantedStars: 0,
  activeMission: null,
  missionLabel: null,
  missionProgress: 0,
  racePlace: 1,
  deliveryHealth: 100,
  missionPrompt: null,
  missionBanner: null,
  districtName: 'HUB 04 · Garage',
  compass: 'N',
  evadeProgress: 0,
  bustProgress: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<NightShiftEngine | null>(null);
  const minimapRef = useRef<MinimapHandle | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [quality, setQuality] = useState<QualityPreset>(() => {
    const qp = new URLSearchParams(window.location.search).get('quality');
    return qp === 'low' || qp === 'medium' || qp === 'high' ? qp : 'medium';
  });
  const [muted, setMuted] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  // Mount WebGL renderer once so HUD state updates never tear down the 3D scene
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new NightShiftEngine(
      container,
      autostart ? 'playing' : 'title',
      quality,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onMinimapUpdate: (state) => {
          minimapRef.current?.draw(state);
        },
        onContextLost: () => {
          setContextLost(true);
        },
      }
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    engineRef.current?.startShift();
  };

  const handleResume = () => {
    engineRef.current?.setPaused(false);
  };

  const handlePauseToggle = () => {
    const eng = engineRef.current;
    if (!eng) return;
    if (hud.phase === 'playing') eng.setPaused(true);
    else if (hud.phase === 'paused') eng.setPaused(false);
  };

  const handleTitle = () => {
    engineRef.current?.returnToTitle();
  };

  const handleToggleCamera = () => {
    engineRef.current?.toggleCamera();
  };

  const handleReset = () => {
    engineRef.current?.resetCarToNearestRoad();
  };

  const handleToggleMute = () => {
    const next = engineRef.current?.toggleMute();
    if (typeof next === 'boolean') setMuted(next);
  };

  const handleQualityChange = (next: QualityPreset) => {
    setQuality(next);
    engineRef.current?.setQuality(next);
  };

  const handleEnvironmentChange = (next: EnvironmentPreset) => {
    engineRef.current?.setEnvironment(next);
  };

  const boostPct = Math.max(0, Math.min(100, hud.boost));

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0b111e]">
      {/* Dedicated isolated WebGL canvas container */}
      <div
        ref={mountRef}
        data-testid="game-viewport"
        className="absolute inset-0 h-full w-full"
      />

      {/* WebGL context-lost fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/95 p-6 text-center">
          <div className="hud-panel max-w-sm rounded-lg p-6">
            <h2 className="font-display text-xl font-bold text-slate-100">
              Graphics Context Reset
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Your browser interrupted the 3D view. Reload the page to continue driving.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-md bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              Reload
            </button>
          </div>
        </div>
      )}

      {/* TITLE SCREEN */}
      {hud.phase === 'title' && (
        <TitleScreen
          bestLapFormatted={formatTime(hud.bestLapTime)}
          onStart={handleStart}
        />
      )}

      {/* PLAYING HUD (Minimal perimeter clusters, >85% clear center viewport) */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 md:p-5">
          {/* Top Row: Race Progress (left) & Compact Utility Controls + Graphics Toggle (right) */}
          <div className="flex items-start justify-between gap-4">
            {/* Top-Left: Lap / Checkpoint / Timer */}
            <div className="hud-panel rounded-md px-4 py-2.5">
              <div className="flex items-baseline gap-5">
                <div>
                  <div className="text-[10px] font-medium tracking-[0.16em] text-slate-400">
                    LAP
                  </div>
                  <div
                    data-testid="hud-lap"
                    className="font-display text-2xl font-bold leading-tight text-slate-100 tabular-nums"
                  >
                    {hud.lap}
                    <span className="text-sm font-semibold text-slate-400">
                      /{hud.totalLaps}
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-medium tracking-[0.16em] text-slate-400">
                    GATE
                  </div>
                  <div
                    data-testid="hud-checkpoint"
                    className="font-display text-2xl font-bold leading-tight text-cyan-300 tabular-nums"
                  >
                    {hud.checkpointCleared}
                    <span className="text-sm font-semibold text-slate-400">
                      /{hud.checkpointsCount}
                    </span>
                  </div>
                </div>

                <div className="border-l border-slate-700/70 pl-4">
                  <div className="text-[10px] font-medium tracking-[0.16em] text-slate-400">
                    TIME
                  </div>
                  <div
                    data-testid="hud-timer"
                    className="font-mono-hud text-xl font-bold leading-tight text-slate-100"
                  >
                    {formatTime(hud.elapsedTime)}
                  </div>
                </div>
              </div>

              <div className="mt-1 flex items-center gap-2 text-[11px] font-mono-hud text-slate-400">
                <span data-testid="hud-compass" className="rounded bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300">
                  {hud.compass}
                </span>
                <span data-testid="hud-district" className="text-slate-200 font-semibold">
                  {hud.districtName}
                </span>
                <span aria-hidden="true">·</span>
                <span data-testid="hud-cash" className="font-bold text-emerald-400">
                  ${hud.cash.toLocaleString()}
                </span>
                {hud.wantedStars > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      data-testid="hud-wanted"
                      className="font-bold tracking-widest text-rose-400 animate-pulse"
                    >
                      {'★'.repeat(hud.wantedStars)}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>BEST {formatTime(hud.bestLapTime)}</span>
              </div>

              {hud.wantedStars > 0 && (hud.evadeProgress > 0.02 || hud.bustProgress > 0.02) && (
                <div className="mt-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono-hud font-bold tracking-wider">
                    <span className={hud.bustProgress > 0.02 ? 'text-rose-400' : 'text-cyan-300'}>
                      {hud.bustProgress > 0.02 ? 'GETTING BUSTED' : 'EVADING PURSUIT'}
                    </span>
                    <span className="text-slate-300">
                      {Math.round((hud.bustProgress > 0.02 ? hud.bustProgress : hud.evadeProgress) * 100)}%
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        hud.bustProgress > 0.02 ? 'bg-rose-500' : 'bg-cyan-400'
                      }`}
                      style={{
                        width: `${Math.max(4, Math.min(100, (hud.bustProgress > 0.02 ? hud.bustProgress : hud.evadeProgress) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              {hud.missionLabel && (
                <div className="mt-1.5 border-t border-slate-700/60 pt-1.5">
                  <div className="flex items-center justify-between gap-3 text-[10px] font-mono-hud font-bold tracking-wider text-cyan-200">
                    <span>{hud.missionLabel}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
                    <div
                      className={`h-full transition-[width] duration-75 ${
                        hud.activeMission === 'robbery'
                          ? 'bg-rose-500'
                          : hud.activeMission === 'delivery'
                          ? 'bg-amber-400'
                          : 'bg-blue-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, hud.missionProgress * 100))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Center Mission Banner / Transient Toast */}
            <div className="flex flex-col items-center gap-1 pt-1">
              {hud.missionBanner && (
                <div
                  data-testid="mission-banner"
                  className={`hud-panel rounded-md border-l-4 px-5 py-2 text-center shadow-2xl ${
                    hud.missionBanner.tone === 'passed'
                      ? 'border-l-emerald-400'
                      : hud.missionBanner.tone === 'wanted'
                      ? 'border-l-rose-500'
                      : 'border-l-cyan-400'
                  }`}
                >
                  <div
                    className={`font-display text-lg font-extrabold tracking-[0.16em] uppercase ${
                      hud.missionBanner.tone === 'passed'
                        ? 'text-emerald-300'
                        : hud.missionBanner.tone === 'wanted'
                        ? 'text-rose-300'
                        : 'text-cyan-200'
                    }`}
                  >
                    {hud.missionBanner.title}
                  </div>
                  <div className="font-mono-hud text-[11px] font-semibold tracking-wider text-slate-200">
                    {hud.missionBanner.subtitle}
                  </div>
                </div>
              )}
              {!hud.missionBanner && hud.toastText && (
                <div className="hud-text-shadow hidden md:block text-center font-display text-sm font-semibold tracking-[0.14em] text-cyan-200 uppercase">
                  {hud.toastText}
                </div>
              )}
            </div>

            {/* Top-Right: Time-of-Day/Weather Toggle + Graphics Quality Toggle + Utility Buttons */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
              <div
                className="hud-panel flex items-center rounded-md p-0.5"
                role="group"
                aria-label="Time of day and weather"
              >
                {ENVIRONMENT_ORDER.map((envId) => {
                  const active = hud.environment === envId;
                  return (
                    <button
                      key={envId}
                      type="button"
                      tabIndex={-1}
                      data-testid={`env-${envId}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        handleEnvironmentChange(envId);
                      }}
                      className={`rounded px-2 py-1.5 text-[10px] font-semibold tracking-wider transition cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-cyan-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {ENVIRONMENT_PRESETS[envId].label}
                    </button>
                  );
                })}
              </div>

              <div
                className="hud-panel flex items-center rounded-md p-0.5"
                role="group"
                aria-label="Graphics quality"
              >
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="quality-low"
                  aria-pressed={quality === 'low'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleQualityChange('low');
                  }}
                  className={`rounded px-2.5 py-1.5 text-[11px] font-semibold tracking-wider transition cursor-pointer whitespace-nowrap shrink-0 ${
                    quality === 'low'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  LOW
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="quality-medium"
                  aria-pressed={quality === 'medium'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleQualityChange('medium');
                  }}
                  className={`rounded px-2.5 py-1.5 text-[11px] font-semibold tracking-wider transition cursor-pointer whitespace-nowrap shrink-0 ${
                    quality === 'medium'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  MED
                </button>
                <button
                  type="button"
                  tabIndex={-1}
                  data-testid="quality-high"
                  aria-pressed={quality === 'high'}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleQualityChange('high');
                  }}
                  className={`rounded px-2.5 py-1.5 text-[11px] font-semibold tracking-wider transition cursor-pointer whitespace-nowrap shrink-0 ${
                    quality === 'high'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  HIGH
                </button>
              </div>

              {/* Minimal live FPS counter badge */}
              <div
                data-testid="fps-badge"
                aria-label="Frames per second"
                className="hud-panel hidden sm:flex h-9 items-center gap-1 rounded-md px-2.5 font-mono-hud text-[11px] font-bold tracking-wider"
              >
                <span
                  className={
                    hud.fps >= 45
                      ? 'text-emerald-400'
                      : hud.fps >= 25
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }
                >
                  {hud.fps}
                </span>
                <span className="text-[9px] font-medium text-slate-400">FPS</span>
              </div>

              <button
                type="button"
                tabIndex={-1}
                aria-label="Cycle camera mode (C)"
                title="Camera [C]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleCamera();
                }}
                className="hud-btn flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
              >
                <Camera className="h-4 w-4" />
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label="Reset onto nearest road (R)"
                title="Reset [R]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleReset();
                }}
                className="hud-btn flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
                title="Mute [M]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleMute();
                }}
                className="hud-btn flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4 text-amber-400" /> : <Volume2 className="h-4 w-4" />}
              </button>

              <button
                type="button"
                tabIndex={-1}
                aria-label="Pause (P)"
                title="Pause [P]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handlePauseToggle();
                }}
                className="hud-btn flex h-9 w-9 items-center justify-center rounded-md cursor-pointer"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Contextual Dialogue Bubble & Interaction Prompts anchored right above speedometer (never blocking E36 plate) */}
          <div className="flex flex-1 flex-col items-end justify-end gap-2 pb-2.5">
            {hud.dialogue && (
              <div
                data-testid="npc-dialogue"
                className="hud-panel max-w-md rounded-lg border-l-4 border-l-cyan-400 px-4 py-3 text-left"
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="font-display text-xs font-bold tracking-[0.14em] text-cyan-300 uppercase">
                    {hud.dialogue.speaker}
                  </span>
                  <span className="font-mono-hud text-[10px] text-slate-400">[F] NEXT</span>
                </div>
                <p className="mt-1 text-sm leading-snug text-slate-100">
                  “{hud.dialogue.text}”
                </p>
              </div>
            )}

            {!hud.dialogue && (hud.missionPrompt || hud.nearbyNpcName || hud.canEnterVehicle || (!hud.onFoot && hud.canExitVehicle && hud.speedKmh < 8 && hud.elapsedTime > 0.4)) && (
              <div className="hud-panel flex items-center gap-3 rounded-md px-3.5 py-1.5 text-xs font-semibold tracking-wider text-slate-100">
                {hud.missionPrompt && (
                  <span data-testid="prompt-mission" className="text-emerald-300">
                    {hud.missionPrompt}
                  </span>
                )}
                {hud.nearbyNpcName && (
                  <span data-testid="prompt-talk" className="text-cyan-300">
                    [F] Talk to {hud.nearbyNpcName}
                  </span>
                )}
                {hud.canEnterVehicle && (
                  <span data-testid="prompt-enter" className="text-amber-300">
                    [E] Enter BMW E36
                  </span>
                )}
                {!hud.onFoot && hud.canExitVehicle && hud.speedKmh < 8 && hud.elapsedTime > 0.4 && (
                  <span data-testid="prompt-exit" className="text-amber-300">
                    [E] Step Out
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Bottom Row: Top-Down Radar Minimap (left) & Speedometer + Boost (right) */}
          <div className="flex items-end justify-between gap-4">
            {/* Bottom-Left: Minimap */}
            <Minimap ref={minimapRef} />

            {/* Subtle bottom-center inline control reminder */}
            <div className="hud-text-shadow hidden lg:flex items-center gap-2.5 pb-1 text-[11px] font-medium tracking-[0.06em] text-slate-300/85">
              {hud.onFoot ? (
                <>
                  <span>WASD Walk</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift Sprint</span>
                  <span aria-hidden="true">·</span>
                  <span>Space Jump</span>
                  <span aria-hidden="true">·</span>
                  <span>Drag/Arrows Look</span>
                  <span aria-hidden="true">·</span>
                  <span>F Talk</span>
                  <span aria-hidden="true">·</span>
                  <span>E Enter E36</span>
                </>
              ) : (
                <>
                  <span>WASD Drive</span>
                  <span aria-hidden="true">·</span>
                  <span>Space Drift</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift Boost/Kick</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    C Cam (
                    {hud.cameraMode === 'cockpit'
                      ? 'Cockpit'
                      : hud.cameraMode === 'hood'
                      ? 'Hood'
                      : 'Chase'}
                    )
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>T/Y Sky</span>
                  <span aria-hidden="true">·</span>
                  <span>E Exit</span>
                  <span aria-hidden="true">·</span>
                  <span>R Reset</span>
                </>
              )}
            </div>

            {/* Bottom-Right: Speedometer, Gear, Boost Gauge */}
            <div className="hud-panel min-w-[168px] rounded-md px-4 py-3 text-right">
              <div className="flex items-baseline justify-end gap-2.5">
                <span
                  data-testid="hud-gear"
                  className="font-display text-lg font-bold text-amber-400"
                >
                  {hud.gear}
                </span>
                <span
                  data-testid="hud-speed"
                  className="font-display text-5xl font-extrabold leading-none tracking-tight text-slate-50 tabular-nums"
                >
                  {hud.speedKmh}
                </span>
                <span className="text-[11px] font-semibold tracking-[0.14em] text-slate-400">
                  KM/H
                </span>
              </div>

              {/* Slim RPM Shift Bar */}
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800/90">
                <div
                  className={`h-full transition-[width,background-color] duration-75 ${
                    hud.rpm >= 6500
                      ? 'bg-red-500'
                      : hud.rpm >= 5200
                      ? 'bg-amber-400'
                      : 'bg-slate-200'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(4, ((hud.rpm - 800) / 6800) * 100))}%` }}
                />
              </div>

              {/* Boost Bar */}
              <div className="mt-2">
                <div className="mb-1 flex items-center justify-between text-[10px] font-medium tracking-[0.14em]">
                  <span className={hud.isDrifting ? 'text-amber-300' : hud.surface !== 'asphalt' ? 'text-orange-300' : 'text-slate-400'}>
                    {hud.isDrifting
                      ? `DRIFT${hud.driftAngleDeg >= 8 ? ` · ${hud.driftAngleDeg}°` : ''}`
                      : hud.surface === 'curb'
                      ? 'CURB'
                      : hud.surface === 'shoulder'
                      ? 'OFF-LINE'
                      : 'BOOST'}
                  </span>
                  <span className="font-mono-hud text-slate-300">{boostPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-sm bg-slate-800/90">
                  <div
                    className={`h-full origin-left transition-[width,background-color] duration-75 ${
                      hud.isBoosting ? 'bg-cyan-300' : 'bg-cyan-500'
                    }`}
                    style={{ width: `${boostPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAUSED MODAL */}
      {hud.phase === 'paused' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="hud-panel w-full max-w-sm rounded-lg p-6">
            <h2 className="font-display text-2xl font-bold tracking-wider text-slate-100">
              SHIFT PAUSED
            </h2>
            <p className="mt-1 text-xs font-mono-hud text-slate-400">
              Lap {hud.lap}/{hud.totalLaps} · Gate {hud.checkpointCleared}/{hud.checkpointsCount} · {formatTime(hud.elapsedTime)}
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleResume}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-amber-500 px-5 py-2.5 font-display text-sm font-bold tracking-[0.12em] text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                <Play className="h-4 w-4" />
                RESUME
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="hud-btn w-full rounded-md px-5 py-2.5 font-display text-sm font-semibold tracking-[0.12em] cursor-pointer"
              >
                RESTART SHIFT
              </button>
              <button
                type="button"
                onClick={handleTitle}
                className="hud-btn w-full rounded-md px-5 py-2.5 font-display text-sm font-semibold tracking-[0.12em] text-slate-300 cursor-pointer"
              >
                TITLE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SHIFT COMPLETE / FINISH MODAL */}
      {hud.phase === 'gameover' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="hud-panel w-full max-w-md rounded-lg p-7">
            <div className="text-[11px] font-semibold tracking-[0.2em] text-cyan-300">
              DISTRICT 04 · 3 LAPS
            </div>
            <h2 className="mt-1 font-display text-3xl font-extrabold tracking-wide text-slate-50">
              SHIFT COMPLETE
            </h2>

            <div className="mt-6 grid grid-cols-2 gap-4 border-y border-slate-700/70 py-4">
              <div>
                <div className="text-[10px] font-medium tracking-[0.16em] text-slate-400">
                  TOTAL TIME
                </div>
                <div className="font-mono-hud mt-0.5 text-2xl font-bold text-slate-100">
                  {formatTime(hud.elapsedTime)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-medium tracking-[0.16em] text-slate-400">
                  BEST LAP
                </div>
                <div className="font-mono-hud mt-0.5 text-2xl font-bold text-amber-400">
                  {formatTime(hud.bestLapTime)}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                data-start="true"
                onClick={handleStart}
                className="flex-1 rounded-md bg-amber-500 px-5 py-2.5 font-display text-sm font-bold tracking-[0.12em] text-slate-950 hover:bg-amber-400 cursor-pointer"
              >
                DRIVE AGAIN
              </button>
              <button
                type="button"
                onClick={handleTitle}
                className="hud-btn rounded-md px-5 py-2.5 font-display text-sm font-semibold tracking-[0.12em] cursor-pointer"
              >
                TITLE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
