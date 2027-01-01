import { useImperativeHandle, useRef, forwardRef } from 'react';
import type { MinimapFrameState } from '../game/engine';

export interface MinimapHandle {
  draw: (state: MinimapFrameState) => void;
}

const SIZE = 166;
const PADDING = 10;

export const Minimap = forwardRef<MinimapHandle>(function Minimap(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useImperativeHandle(ref, () => ({
    draw: (state: MinimapFrameState) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetPx = Math.round(SIZE * dpr);
      if (canvas.width !== targetPx || canvas.height !== targetPx) {
        canvas.width = targetPx;
        canvas.height = targetPx;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const { world, carX, carZ, heading, activeCheckpointIndex } = state;
      const minX = world.westHill.minX + 18;
      const maxX = world.pier.endX + 24;
      const spanX = maxX - minX;
      const mapW = SIZE - PADDING * 2;
      const scale = mapW / spanX;
      const zSpan = world.boundaryHalfSize * 2;
      const zOffset = (SIZE - zSpan * scale) * 0.5;
      const toPx = (wx: number, wz: number) => ({
        x: PADDING + (wx - minX) * scale,
        y: zOffset + (wz + world.boundaryHalfSize) * scale,
      });

      // Coastal bay backdrop
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.fillStyle = 'rgba(7, 24, 38, 0.90)';
      ctx.fillRect(0, 0, SIZE, SIZE);

      // West coastal hill peninsula footprint
      const wh = world.westHill;
      const whTL = toPx(wh.minX + 32, wh.minZ + 38);
      ctx.fillStyle = 'rgba(54, 102, 58, 0.88)';
      ctx.beginPath();
      ctx.roundRect(
        whTL.x,
        whTL.y,
        (wh.maxX - wh.minX - 24) * scale,
        (wh.maxZ - wh.minZ - 76) * scale,
        12
      );
      ctx.fill();

      // Winding touge road across west hill
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.72)';
      ctx.lineWidth = Math.max(2, 14 * scale);
      ctx.beginPath();
      wh.tougePoints.forEach((pt, i) => {
        const p = toPx(pt.x, pt.z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();

      // Main city island footprint
      const islTL = toPx(-world.boundaryHalfSize, -world.boundaryHalfSize);
      const islSize = zSpan * scale;
      ctx.fillStyle = 'rgba(20, 29, 46, 0.96)';
      ctx.fillRect(islTL.x, islTL.y, islSize, islSize);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(islTL.x, islTL.y, islSize, islSize);

      // Central City Park green blocks & duck pond
      for (const pb of world.park.blocks) {
        const pt = toPx(pb.minX, pb.minZ);
        ctx.fillStyle = 'rgba(46, 125, 66, 0.85)';
        ctx.fillRect(pt.x, pt.y, (pb.maxX - pb.minX) * scale, (pb.maxZ - pb.minZ) * scale);
      }
      const pondP = toPx(world.park.pond.x, world.park.pond.z);
      ctx.fillStyle = 'rgba(34, 211, 238, 0.65)';
      ctx.beginPath();
      ctx.arc(pondP.x, pondP.y, Math.max(1.8, world.park.pond.radius * scale), 0, Math.PI * 2);
      ctx.fill();

      // East coastal causeway bridge
      const cw = world.causeway;
      const cwTL = toPx(cw.startX, cw.centerZ - cw.halfWidth);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.fillRect(cwTL.x, cwTL.y, (cw.endX - cw.startX) * scale, cw.halfWidth * 2 * scale);

      // Sandy Miami Beach strip
      const bh = world.beach;
      const bhTL = toPx(bh.minX, bh.minZ);
      ctx.fillStyle = 'rgba(232, 208, 162, 0.85)';
      ctx.fillRect(
        bhTL.x,
        bhTL.y,
        (bh.maxX - bh.minX) * scale,
        (bh.maxZ - bh.minZ) * scale
      );

      // Ocean Pier & Ferris Wheel landmark off Miami Beach
      const pr = world.pier;
      const prTL = toPx(pr.startX, pr.centerZ - pr.halfWidth);
      ctx.fillStyle = 'rgba(180, 148, 108, 0.9)';
      ctx.fillRect(prTL.x, prTL.y, (pr.endX - pr.startX) * scale, pr.halfWidth * 2 * scale);
      const fw = toPx(pr.wheelX, pr.wheelZ);
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.arc(fw.x, fw.y, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Building footprints (subtle architectural blocks)
      ctx.fillStyle = 'rgba(51, 65, 85, 0.48)';
      for (let i = 0; i < world.buildings.length; i++) {
        const b = world.buildings[i];
        const bp = toPx(b.x, b.z);
        const bw = b.width * scale;
        const bd = b.depth * scale;
        ctx.fillRect(bp.x - bw * 0.5, bp.y - bd * 0.5, bw, bd);
      }

      // Asphalt road network lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = Math.max(3.5, world.roadWidth * scale);
      ctx.beginPath();
      for (const r of world.roadCoords) {
        const p1 = toPx(r, -world.boundaryHalfSize);
        const p2 = toPx(r, world.boundaryHalfSize);
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);

        const q1 = toPx(-world.boundaryHalfSize, r);
        const q2 = toPx(world.boundaryHalfSize, r);
        ctx.moveTo(q1.x, q1.y);
        ctx.lineTo(q2.x, q2.y);
      }
      ctx.stroke();

      // Live ambient traffic blips
      if (state.traffic && state.traffic.length > 0) {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.72)';
        for (let i = 0; i < state.traffic.length; i++) {
          const tc = state.traffic[i];
          const tp = toPx(tc.x, tc.z);
          ctx.fillRect(tp.x - 1.2, tp.y - 1.2, 2.4, 2.4);
        }
      }

      // Garage Hub marker
      const hubP = toPx(world.garageCenter.x, world.garageCenter.z);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(hubP.x - 4, hubP.y - 3, 8, 6);

      // Elevated Metro Loop line & stations
      const ml = world.metroLoop;
      const mlTL = toPx(-ml.halfSize, -ml.halfSize);
      const mlSide = ml.halfSize * 2 * scale;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(mlTL.x, mlTL.y, mlSide, mlSide);
      ctx.fillStyle = '#38bdf8';
      for (const st of ml.stations) {
        const sp = toPx(st.x, st.z);
        ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
      }

      // Subtle dashed guidance vector to next checkpoint
      const carP = toPx(carX, carZ);
      const activeCp = world.checkpoints[activeCheckpointIndex];
      const activeP = toPx(activeCp.x, activeCp.z);
      ctx.save();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(carP.x, carP.y);
      ctx.lineTo(activeP.x, activeP.y);
      ctx.stroke();
      ctx.restore();

      // All 5 main checkpoints
      for (let i = 0; i < world.checkpoints.length; i++) {
        const cp = world.checkpoints[i];
        const pt = toPx(cp.x, cp.z);
        const isActive = i === activeCheckpointIndex;
        if (isActive) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 6.2, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.3, 0, Math.PI * 2);
          ctx.fillStyle = '#22d3ee';
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.62)';
          ctx.fill();
        }
      }

      // Open-world Mission Marker Blips (Blue Race, Red Robbery, Yellow Delivery)
      if (state.activeMission === null) {
        for (const mm of world.missionMarkers) {
          const mp = toPx(mm.x, mm.z);
          ctx.fillStyle = '#' + mm.colorHex.toString(16).padStart(6, '0');
          ctx.beginPath();
          ctx.arc(mp.x, mp.y, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0b111e';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      } else if (state.activeMission === 'race') {
        const rc = world.raceCheckpoints[Math.min(world.raceCheckpoints.length - 1, state.raceGateIndex)];
        const rp = toPx(rc.x, rc.z);
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 6.2, 0, Math.PI * 2);
        ctx.stroke();
        // Rival racer dots
        for (const rv of state.rivals) {
          const rvp = toPx(rv.x, rv.z);
          ctx.fillStyle = '#' + rv.colorHex.toString(16).padStart(6, '0');
          ctx.beginPath();
          ctx.arc(rvp.x, rvp.y, 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Flashing red/blue police cruiser blips while Wanted Stars > 0
      if (state.wantedStars > 0 && state.police.length > 0) {
        const blink = Math.floor(performance.now() / 180) % 2 === 0;
        for (const cop of state.police) {
          if (!cop.active) continue;
          const cp = toPx(cop.x, cop.z);
          ctx.fillStyle = blink ? '#ef4444' : '#3b82f6';
          ctx.beginPath();
          ctx.arc(cp.x, cp.y, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Player directional chevron (heading 0 = north/-Z -> up/-Y on canvas)
      ctx.save();
      ctx.translate(carP.x, carP.y);
      ctx.rotate(-heading);
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.lineTo(4.6, 4.5);
      ctx.lineTo(0, 2.2);
      ctx.lineTo(-4.6, 4.5);
      ctx.closePath();
      ctx.fillStyle = '#f8fafc';
      ctx.fill();
      ctx.strokeStyle = '#0b111e';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();

      // Outer hairline border
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, SIZE - 1, SIZE - 1);

      ctx.restore();
    },
  }));

  return (
    <div
      className="relative overflow-hidden shadow-xl"
      style={{ width: SIZE, height: SIZE, borderRadius: 6 }}
    >
      <canvas
        ref={canvasRef}
        data-testid="minimap-canvas"
        style={{ width: SIZE, height: SIZE, display: 'block' }}
        aria-label="District 04 radar minimap"
      />
      <div className="pointer-events-none absolute top-1.5 right-2 text-[9px] font-mono-hud tracking-widest text-slate-400">
        N
      </div>
    </div>
  );
});
