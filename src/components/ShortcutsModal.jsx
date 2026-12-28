'use client';

import { useEffect, useState } from 'react';

const GROUPS = [
  {
    title: 'Surface & Vehicles',
    cls: '',
    rows: [
      ['Drive / Walk', 'W A S D / Arrows'],
      ['Boost / Sprint', 'Shift'],
      ['Handbrake', 'Space'],
      ['Mine Ore Deposit (Hold)', 'G'],
      ['EVA / Board Vehicle', 'E'],
      ['Launch Pad / Lights', 'F'],
      ['Toggle Headlights', 'L'],
      ['Rover Stability Assist', 'R']
    ]
  },
  {
    title: 'Interplanetary Flight',
    cls: '',
    rows: [
      ['Launch / Stage Separate', 'Space'],
      ['Manual Pitch / Yaw / Roll', 'W S A D / Q E'],
      ['Throttle Up / Down', 'Shift / Ctrl'],
      ['Full / Cut Throttle', 'Z / X'],
      ['Landing Legs', 'G'],
      ['Cargo Bay Doors', 'B'],
      ['Toggle Minimal HUD', 'H']
    ]
  },
  {
    title: 'Building Mode (Ground Only)',
    cls: 'build',
    rows: [
      ['Start / Exit Build Mode', 'V'],
      ['Fly Build Camera', 'W A S D · Space / Shift'],
      ['Fast Fly', 'Ctrl'],
      ['Switch Blocks / Prefabs', 'Tab'],
      ['Select Hotbar Slot', '1 – 9'],
      ['Rotate Prefab', 'R'],
      ['Place / Remove', 'LMB / RMB']
    ]
  },
  {
    title: 'Camera & Interface',
    cls: 'ui',
    rows: [
      ['Cycle Camera', 'C'],
      ['Orbit & Zoom', 'Drag / Scroll'],
      ['Mission / Planet Map', 'M'],
      ['Settings', 'P'],
      ['All Keyboard Shortcuts', '?'],
      ['Close Active Menu', 'Esc']
    ]
  }
];

export default function ShortcutsModal({ engine }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const toggle = () => setOpen(prev => {
      const next = !prev;
      if (next) {
        // Strictly close any open dropdowns or other modals for zero overlap
        document.querySelectorAll('.spx-dropdown-menu.open').forEach(el => el.classList.remove('open'));
        document.querySelectorAll('.modal-backdrop.active').forEach(el => el.classList.remove('active'));
      }
      return next;
    });

    const onKeyDown = (event) => {
      const target = event.target;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (event.key === '?' || (event.code === 'Slash' && event.shiftKey)) {
        event.preventDefault();
        event.stopPropagation();
        toggle();
        return;
      }
      if (event.code === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };

    const onOpenEvent = () => toggle();
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mars:toggle-shortcuts', onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mars:toggle-shortcuts', onOpenEvent);
    };
  }, [open]);

  useEffect(() => {
    if (engine?.input) {
      engine.input.suspended = open;
    }
    return () => {
      if (engine?.input && open) engine.input.suspended = false;
    };
  }, [engine, open]);

  if (!open) return null;

  return (
    <div
      id="shortcuts-modal"
      className="sf-shortcuts-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
    >
      <div className="sf-shortcuts-modal">
        <header className="sf-shortcuts-header">
          <div>
            <h2>Controls &amp; Shortcuts</h2>
            <p>Press <kbd>?</kbd> or <kbd>Esc</kbd> anytime to toggle this overlay. Building (<kbd>V</kbd>) is available on the ground only.</p>
          </div>
          <button
            type="button"
            className="sf-close-btn"
            aria-label="Close shortcuts"
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </header>
        <div className="sf-shortcuts-grid">
          {GROUPS.map((group) => (
            <section className={`sf-shortcut-group ${group.cls}`} key={group.title}>
              <h3>{group.title}</h3>
              {group.rows.map(([label, keys]) => (
                <div className="sf-shortcut-row" key={label}>
                  <span>{label}</span>
                  <kbd>{keys}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
