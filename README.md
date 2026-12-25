# Throttle Feud

An original 3D motorcycle combat racing game for iPhone, iPad and the browser, built with **Vite**, **TypeScript**, **Three.js** and **Capacitor**. "Throttle Feud" is a working title.

## Highlights

- **True 3D Spline Highways & PBR Materials**: Smooth curved, elevated, banked 3D tracks with procedural asphalt albedo/roughness/bump maps, metallic guardrails, crest jumps (`BIG AIR!`), and selective **UnrealBloom** post-processing.
- **5 Modern 3D Biomes**:
  1. **Sunset Strand** *(Golden Hour)* — turquoise ocean cliffs, California palms, sunlit coastal curves.
  2. **Granite Pass** *(Crisp Morning)* — snow-capped 3D mountain peaks, instanced pines, granite boulders.
  3. **Mistwood** *(Misty Dusk)* — towering 28m sequoias in atmospheric emerald mist.
  4. **Ember Mesa** *(Red Sunset)* — Mojave flat-top red-rock mesas, 3D saguaro cacti, 190 MPH straights.
  5. **Neon Expressway** *(Midnight Wet)* — glossy wet asphalt, glowing overhead neon arches, cyberpunk skyscrapers, headlights, and flashing red/blue police point lights.
- **3D Superbikes, Articulated Riders & Combat Juice**:
  - Spinning wheels, leaning chassis, articulated punch/kick/club/chain animations, metallic collision sparks, Nitro afterburner flames, 40ms hit-stop impact freeze, FOV speed warp, and 3 camera views (`CHASE` / `ACTION` / `COCKPIT`).
  - Directional combat, weapon stealing (Club & Chain), slipstream drafting, oncoming & same-lane traffic cars, and flashing Police interceptors with **BUSTED!** arrests.
- **3D Bike Shop Garage & Career Mode**:
  - Live 360° rotating PBR showroom turntable for 5 unlockable superbikes (*Kestrel 400* up to the 205 MPH *Nullstar X* with 4x Nitro).
  - Prize purses, knockdown bonuses, bike repair bills, police bail fines, and on-device auto-save.
- **Spatial Web Audio & Gamepad API**:
  - 5-gear RPM superbike synth, Doppler car whoosh, stereo-panned police sirens, synthwave soundtrack, and Xbox/PlayStation controller support with haptic rumble.

## Getting Started

```bash
npm install
npm run dev
```

### Production Build

```bash
npm run build
npm run preview
```

### iPhone & iPad

Needs a Mac with Xcode 26 or later.

```bash
npm install
npm run build:ios
npx cap open ios
```

In Xcode, choose your team under *Signing & Capabilities*, pick your device and press Run. The iOS build leaves out Google sign-in and the online leaderboard, and saves progress on the device.

## Controls

- **iPhone / iPad:** drag on the left side to steer, tap the buttons on the right. The throttle is automatic.

- **Throttle / Brake:** `↑` / `W` and `↓` *(Gamepad: `RT` / `LT`)*
- **Steer / Lean:** `←` / `→` *(Gamepad: Left Stick / D-Pad)*
- **Punch / Weapon:** `A`, `Z`, or `Space` *(Gamepad: `X` / `Square`)*
- **Heavy Kick:** `S` or `X` *(Gamepad: `B` / `Circle`)*
- **Nitro Boost:** `Shift` or `N` *(Gamepad: `RB` / `Y`)*
- **Toggle Camera:** `V` or `C` *(Gamepad: `LB`)*
- **3D Bike Garage:** `B`
- **Pause / Mute:** `P` / `Esc` and `M`
