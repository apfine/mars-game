# DUNES — Starbase Mars Simulator

Interactive 3D Mars rover driving, resource mining, base building, and Starship orbital flight simulator built with **Next.js**, **React**, and **Three.js**.

## Key Features

- **Procedural Worlds & Terrain** (`src/terrain/`) — Mars terrain with noise-driven topography, scatter props, habitats, mining nodes, plus Moon, Earth (with city grids), and Miller surface modules.
- **Vehicles & EVA** (`src/vehicle/`) — Rover physics, supercar, and astronaut controller.
- **Starship & Orbital Flight** (`src/flight/`) — Launch operations, Starbase layout, orbital mechanics, interplanetary transfer HUD, solid collisions, and mission physics.
- **Creative Base Building** (`src/creative/`) — Grid-based prefab placement with dedicated build HUD and state store.
- **Atmospheric & Visual Effects** (`src/effects/`) — Custom atmosphere rendering, particles, lens optics, procedural audio, and Earth map layers.
- **Progression & Presence** (`src/progression/`, `src/app/api/presence/`) — Career progression panel, repository persistence (with Supabase integration), and live presence API.

## Tech Stack

- **Framework:** Next.js 15, React 19
- **3D Rendering:** Three.js (`^0.170.0`)
- **Backend / Sync:** Supabase (`@supabase/supabase-js`)
- **Testing:** Node.js built-in test runner (`node --test`) + `fake-indexeddb`

## Project Structure

```text
src/
├── app/           # Next.js routes, API endpoints, and HUD stylesheets
├── components/    # MarsCanvas, CareerPanel, CreativeBuildHUD, KerbalTransferHUD, MiningHUD
├── creative/      # Creative build mode grid, palette, prefabs, and store
├── effects/       # Atmosphere, audio, lens optics, particles, realism
├── flight/        # Starship, orbital mechanics, interplanetary transfer, Starbase ops
├── game/          # Core game engine loop
├── progression/   # Career model, controller, cloud & local repository
├── terrain/       # Procedural Mars, Moon, Earth, habitat, and mining terrain
├── ui/            # Controls, HUD, maps, panel manager
├── utils/         # Presence client helpers
└── vehicle/       # Rover, supercar, astronaut, and vehicle physics
tests/             # Automated tests
```

## Getting Started

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production bundle |
| `npm run start` | Serve the production build |
| `npm test` | Run tests in `tests/*.test.js` |

### Environment Variables

Copy `.env.example` to `.env.local` if configuring Supabase persistence or presence features.

## Additional Docs

- [`SPACE_MISSIONS.md`](./SPACE_MISSIONS.md)
- [`CAREER_SETUP.md`](./CAREER_SETUP.md)
- [`NEXT_STEPS.md`](./NEXT_STEPS.md)
- [`TODO.md`](./TODO.md)
