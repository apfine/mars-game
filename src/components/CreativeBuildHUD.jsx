'use client';

import { useEffect, useState } from 'react';

export default function CreativeBuildHUD({ engine }) {
  const build = engine?.creativeBuild;
  const [snapshot, setSnapshot] = useState(() => build?.snapshot() || null);

  useEffect(() => {
    if (!build) return undefined;
    setSnapshot(build.snapshot());
    return build.subscribe(setSnapshot);
  }, [build]);

  if (!build || !snapshot) return null;

  const {
    active, locked, mobile, planetName, page, pages, items, selectedIndex, selected,
    rotation, valid, status, counts, storageWarning, controls
  } = snapshot;

  if (!active) {
    return (
      <div className="creative-ui">
        <button
          type="button"
          className="creative-build-launcher"
          onClick={() => build.enter()}
          title="Enter the unlimited creative sandbox (V)"
        >
          <span className="creative-launcher-kicker">UNLIMITED SANDBOX</span>
          <span className="creative-launcher-title">CREATIVE BUILD <kbd>V</kbd></span>
        </button>
      </div>
    );
  }

  return (
    <div className="creative-ui creative-ui-active">
      <header className="creative-top">
        <div>
          <b>CREATIVE BUILD</b>
          <span>{planetName} // {counts.blocks} BLOCKS · {counts.prefabs} PREFABS</span>
        </div>
        <div className="creative-readout">
          <span>{page === 'prefabs' ? `ROT ${rotation * 90}°` : 'BLOCK GRID 4 M'}</span>
          <span>{locked ? 'MOUSE LOCKED' : 'CLICK TO LOOK'}</span>
        </div>
      </header>

      <button type="button" className="creative-exit" onClick={() => build.exit()} title="Leave creative build (V or Esc)">
        EXIT BUILD <kbd>V</kbd>
      </button>

      <div className={`creative-crosshair${valid ? ' valid' : ' invalid'}`} aria-hidden="true">
        <span />
      </div>

      {!locked && !mobile && (
        <div className="creative-lock-hint">CLICK THE WORLD TO LOOK · ESC RELEASES THE MOUSE</div>
      )}
      {mobile && (
        <div className="creative-lock-hint">DRAG TO LOOK · TAP TO PLACE · USE THE PAGE TABS BELOW</div>
      )}

      <div className="creative-bottom">
        <div className={`creative-status${valid ? ' valid' : ' invalid'}`} role="status">
          <b>{status}</b>
          {selected?.description && <span>{selected.description}</span>}
          {storageWarning && <em>{storageWarning}</em>}
        </div>

        <div className="creative-pages" role="tablist" aria-label="Creative build pages">
          {pages.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={page === item.id}
              className={page === item.id ? 'active' : ''}
              onClick={() => build.selectPage(item.id)}
            >
              {item.label} <small>{item.count}</small>
            </button>
          ))}
          <span className="creative-page-hint">TAB TO SWITCH</span>
        </div>

        <div className="creative-hotbar" role="toolbar" aria-label="Creative hotbar">
          {Array.from({ length: 9 }, (_, index) => {
            const item = items[index];
            if (!item) {
              return (
                <div className="creative-slot empty" key={`empty-${index}`} aria-hidden="true">
                  <span className="creative-slot-key">{index + 1}</span>
                </div>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                className={`creative-slot${selectedIndex === index ? ' selected' : ''}`}
                style={{ '--slot-color': item.color }}
                onClick={() => build.selectSlot(index)}
                aria-pressed={selectedIndex === index}
                aria-label={`${index + 1}: ${item.name}`}
                title={`${item.name} — ${item.description}`}
              >
                <span className="creative-slot-key">{index + 1}</span>
                <span className="creative-slot-icon" aria-hidden="true">{item.icon}</span>
                <span className="creative-slot-name">{item.shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="creative-touch-actions">
          <button type="button" className="creative-place" onClick={() => build.placeFromUI()}>PLACE</button>
          <button type="button" className="creative-break" onClick={() => build.removeFromUI()}>BREAK</button>
        </div>

        <div className="creative-hints">
          <span><kbd>WASD</kbd> FLY</span>
          <span><kbd>SPACE</kbd> UP</span>
          <span><kbd>SHIFT</kbd> DOWN</span>
          <span><kbd>CTRL</kbd> FAST</span>
          <span><kbd>{controls.place}</kbd> PLACE</span>
          <span><kbd>{controls.break}</kbd> BREAK</span>
          <span><kbd>1-9</kbd> SELECT</span>
          <span><kbd>WHEEL</kbd> CYCLE</span>
          <span><kbd>TAB</kbd> PAGE</span>
          {page === 'prefabs' && <span><kbd>R</kbd> ROTATE</span>}
          <span><kbd>V</kbd> EXIT</span>
        </div>
      </div>
    </div>
  );
}
