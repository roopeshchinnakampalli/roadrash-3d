# Ebbrunner

An original motorbike racing game for iPhone, iPad and the browser. Riders race along a sandbar at low tide towards a lighthouse, while the returning tide chases them. "Ebbrunner" is a working title.

Built with TypeScript, Three.js, Vite and Capacitor. Every model, sound and tune is made in code, so there are no outside art or music files. The fonts, Unbounded and Figtree, are open source (SIL Open Font License).

## How to play

| | iPhone and iPad | Keyboard |
| --- | --- | --- |
| Steer | Drag your left thumb | Left and right arrows |
| Brake | Pull your left thumb down | Down arrow |
| Shove a rival | Shove button | Space |
| Surge | Hold the Surge button | Hold Shift |
| Pause | Pause button | Esc |

The bike speeds up by itself. Wet sand at the edge, close calls, jumps and shoves all fill Surge. Fall too far behind and the tide washes you out.

## Run it

```bash
npm install
npm run dev
```

### On an iPhone or iPad

Needs a Mac with Xcode 26 or later.

```bash
npm install
npm run build:ios
npx cap open ios
```

In Xcode, choose your team under *Signing & Capabilities*, pick your device and press Run.

## Where things are

- `src/config.ts`: places, bikes, rivals and paint. Start here to change how the game feels.
- `src/sim/`: the rules of the race, with no graphics.
- `src/view/`: the 3D world, bikes and camera.
- `src/ui/`, `src/styles.css`, `index.html`: screens and race display.
- `tools/balance.ts`: plays 180 races with simulated riders to check difficulty. Run it with `npm run balance`.
