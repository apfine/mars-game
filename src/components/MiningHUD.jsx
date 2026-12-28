'use client';

import { useEffect, useState } from 'react';
import { ORE_TYPES } from '../terrain/mining.js';

export default function MiningHUD({ engine }) {
  const mining = engine?.mining;
  const [snap, setSnap] = useState(() => mining?.snapshot() || null);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!mining) return undefined;
    setSnap(mining.snapshot());
    const unsub = mining.subscribe(setSnap);
    const id = setInterval(() => {
      setVisible(engine.mode !== 'starship' && !engine.creativeBuild?.active);
    }, 200);
    return () => {
      unsub();
      clearInterval(id);
    };
  }, [engine, mining]);

  if (!mining || !snap || !visible || snap.planetId === 'miller') return null;

  const { inventory, nearest, miningActive, canRefine, message } = snap;
  const startHold = () => { if (engine) engine.miningHoldUI = true; };
  const stopHold = () => { if (engine) engine.miningHoldUI = false; };

  return (
    <aside className="cp-mining-hud" aria-label="Surface Mining & ISRU">
      <div className="cp-mining-header">
        <span>MINING // ISRU</span>
        <span>{message || (nearest ? `${nearest.label} · ${nearest.distance}M` : 'SCANNING...')}</span>
      </div>

      <div className="cp-mining-grid">
        {Object.values(ORE_TYPES).map((ore) => (
          <div className="cp-ore-chip" key={ore.id}>
            <span>{ore.label}</span>
            <b style={{ color: ore.css }}>{inventory[ore.id] || 0}</b>
          </div>
        ))}
      </div>

      {nearest && (
        <div className="cp-mining-target">
          <div className="cp-mining-target-row">
            <span style={{ color: nearest.css }}>{nearest.fullName}</span>
            <span>{nearest.remaining}%</span>
          </div>
          <div className="cp-bar-track">
            <div
              className="cp-bar-fill"
              style={{
                width: `${(nearest.remaining / nearest.maxYield) * 100}%`,
                background: nearest.css
              }}
            />
          </div>
          {nearest.inRange ? (
            <button
              type="button"
              className={`cp-btn${miningActive ? ' active' : ''}`}
              onPointerDown={startHold}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
            >
              {miningActive ? 'EXTRACTING...' : '[G] HOLD TO MINE'}
            </button>
          ) : (
            <div style={{ fontSize: '9.5px', color: 'var(--cp-muted)', textAlign: 'center' }}>
              APPROACH WITHIN 18M TO MINE ({nearest.distance}M)
            </div>
          )}
        </div>
      )}

      {canRefine && (
        <button
          type="button"
          className="cp-btn mint"
          onClick={() => mining.synthesizePropellant(engine.missionPhysics)}
        >
          REFINE FUEL (+15% SHIP)
        </button>
      )}
    </aside>
  );
}
