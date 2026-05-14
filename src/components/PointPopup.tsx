import type { CapturePoint, MatchState } from '../types/game';
import { OUTPOST_COST, POINT_TURRET_COST } from '../game/constants';

interface Props {
  point: CapturePoint;
  state: MatchState;
  pos: { x: number; y: number };
  onBuildOutpost: () => void;
  onBuildTurret: () => void;
  onClose: () => void;
}

export function PointPopup({ point, state, pos, onBuildOutpost, onBuildTurret, onClose }: Props) {
  const left = Math.max(8, Math.min(window.innerWidth - 200, pos.x - 90));
  const top = Math.max(60, pos.y - 200);
  const resources = state.playerResources;

  const hasTurret = state.turrets.some(t => t.pointId === point.id);
  const laneLabel = state.laneCount === 3
    ? (point.lane === 0 ? 'TOP' : point.lane === 1 ? 'MID' : 'BOT')
    : `L${point.lane + 1}`;

  const statusBits: string[] = [];
  if (point.hasOutpost) statusBits.push('Outpost');
  if (hasTurret) statusBits.push('Turret');
  const statusLine = statusBits.length ? statusBits.join(' + ') : 'Undeveloped';

  return (
    <div className="point-popup" style={{ left, top, minWidth: 180 }}>
      <button className="close-x" onClick={onClose}>×</button>
      <h4>◆ CAPTURE POINT · {laneLabel}</h4>
      <div style={{ fontSize: 10, color: '#7a849c', marginBottom: 4 }}>
        {statusLine}
      </div>

      {!point.hasOutpost && (
        <button disabled={resources < OUTPOST_COST} onClick={onBuildOutpost}>
          ◈ Build Outpost · {OUTPOST_COST}
        </button>
      )}
      {point.hasOutpost && (
        <div style={{ fontSize: 10, color: '#3de0a0', padding: '4px 0' }}>
          ✓ Outpost · +3/s res
        </div>
      )}

      {!hasTurret && (
        <button disabled={resources < POINT_TURRET_COST} onClick={onBuildTurret}>
          ⛨ Build Turret · {POINT_TURRET_COST}
        </button>
      )}
      {hasTurret && (
        <div style={{ fontSize: 10, color: '#ffd040', padding: '4px 0' }}>
          ✓ Turret · auto-fires on enemies
        </div>
      )}

      <div style={{ fontSize: 9, color: '#7a849c', marginTop: 6, lineHeight: 1.4 }}>
        Outpost: eco building<br/>
        Turret: shoots enemies in range; decays 10s after losing point
      </div>
    </div>
  );
}
