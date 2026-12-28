'use client';

import { useEffect, useState } from 'react';

export default function KerbalTransferHUD({ engine }) {
  const [state, setState] = useState(null);

  useEffect(() => {
    if (!engine) return undefined;
    const tick = () => {
      const p = engine.missionPhysics;
      const j = engine.journey;
      if (!p || !j || engine.mode !== 'starship') {
        setState(null);
        return;
      }
      const show = p.phase === 'ORBIT' || p.phase === 'INTERPLANETARY' || j.active;
      if (!show) {
        setState(null);
        return;
      }
      const maneuver = j.getManeuverTelemetry?.(p.destination) || null;
      if (!maneuver) {
        setState(null);
        return;
      }
      setState({
        ...maneuver,
        timeScale: engine.timeScale || 1,
        fuelPct: Math.round(p.starshipFuel || 0),
        requiredFuelPct: engine.getTransferFuelRequirement?.(maneuver.to) || 0,
        tankerActive: Boolean(p.tankerActive)
      });
    };
    tick();
    const id = setInterval(tick, 180);
    return () => clearInterval(id);
  }, [engine]);

  if (!state) return null;

  const isBurn = state.stage === 'INJECTION' || state.stage === 'CAPTURE';
  const burnPct = state.stage === 'CAPTURE'
    ? (state.captureRequiredDeltaV > 0 ? Math.min(100, (state.captureDeltaV / state.captureRequiredDeltaV) * 100) : 100)
    : (state.injectionDeltaV > 0 ? Math.min(100, (state.burnDeltaV / state.injectionDeltaV) * 100) : 0);

  return (
    <aside className="cp-ksp-hud" aria-label="Orbital Transfer Maneuver Node">
      <div className="cp-ksp-head">
        <span className="cp-ksp-title">
          {String(state.from || '').toUpperCase()} → {String(state.to || '').toUpperCase()}
        </span>
        <span className={`cp-ksp-badge${isBurn ? ' burn' : ''}`}>
          {state.active ? state.stage : 'MANEUVER NODE'}
        </span>
      </div>

      {!state.active ? (
        <>
          <div className="cp-ksp-stats">
            <div className="cp-ksp-stat">
              <span>EJECTION ΔV</span>
              <b>{state.injectionDeltaV.toLocaleString()} m/s</b>
            </div>
            <div className="cp-ksp-stat">
              <span>CAPTURE ΔV</span>
              <b>{state.captureRequiredDeltaV.toLocaleString()} m/s</b>
            </div>
            <div className="cp-ksp-stat">
              <span>PHASE ANGLE</span>
              <b>{state.phaseAngleDeg}°</b>
            </div>
            <div className="cp-ksp-stat">
              <span>TRANSFER TIME</span>
              <b>{state.totalDays} DAYS</b>
            </div>
          </div>
          <button
            type="button"
            className="cp-btn"
            disabled={state.tankerActive}
            onClick={() => engine.beginTransfer()}
          >
            {state.tankerActive
              ? 'REFUELING AT TANKER...'
              : state.fuelPct < state.requiredFuelPct
                ? `CALL TANKER (${state.fuelPct}% / ${state.requiredFuelPct}%)`
                : 'EXECUTE TRANSFER BURN'}
          </button>
        </>
      ) : (
        <>
          <div className="cp-ksp-stats">
            <div className="cp-ksp-stat">
              <span>{state.stage === 'CAPTURE' ? 'RETRO ΔV LEFT' : 'INJECTION ΔV'}</span>
              <b>
                {state.stage === 'CAPTURE'
                  ? `${state.remainingCaptureDeltaV.toLocaleString()} m/s`
                  : `${state.burnDeltaV.toLocaleString()} / ${state.injectionDeltaV.toLocaleString()}`}
              </b>
            </div>
            <div className="cp-ksp-stat">
              <span>PROGRESS</span>
              <b>{Math.round(state.progress * 100)}% · D{state.elapsedDays}/{state.totalDays}</b>
            </div>
            <div className="cp-ksp-stat">
              <span>SPEED</span>
              <b>{state.speedKmS} km/s</b>
            </div>
            <div className="cp-ksp-stat">
              <span>DISTANCE</span>
              <b>{state.distanceKm.toLocaleString()} km</b>
            </div>
          </div>

          <div className="cp-bar-track" aria-label="Burn progress">
            <div
              className="cp-bar-fill"
              style={{
                width: `${isBurn ? burnPct : Math.round(state.progress * 100)}%`,
                background: isBurn ? 'var(--cp-magenta)' : 'var(--cp-cyan)'
              }}
            />
          </div>

          {state.stage === 'COAST' && (
            <>
              <button type="button" className="cp-btn" onClick={() => engine.warpToEncounter()}>
                WARP TO ENCOUNTER
              </button>
              <div className="cp-ksp-warp-row">
                {[1, 4, 100, 1000].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    className={`cp-warp-btn${state.timeScale === rate ? ' active' : ''}`}
                    onClick={() => engine.setTimeScale(rate)}
                  >
                    {rate}X
                  </button>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </aside>
  );
}
