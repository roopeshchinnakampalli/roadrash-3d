import { BikeLivery, BikeSpec } from '../types';

// Conversion: 1 world m/s ≈ 1.95 arcade MPH feel (so 75 m/s feels blisteringly fast at ~146 MPH)
export const MPS_TO_MPH = 1.95;

export const BIKE_CATALOG: BikeSpec[] = [
  {
    id: 'shuriken-400',
    name: 'SHURIKEN 400',
    classLabel: 'CLASS C • STREET',
    tagline: 'Razor-sharp starter sportbike with balanced cornering and crisp throttle response.',
    price: 0,
    topSpeedMph: 146,
    maxSpeedMps: 75,
    accelMult: 0.96,
    handlingMult: 1.0,
    maxArmor: 100,
    nitroCharges: 1,
    repairCost: 350,
    bailCost: 400,
    bodyColor: 0xd92323,
    accentColor: 0xf4f6f8,
    rimColor: 0xffc400,
    jacketColor: 0xc62828,
    helmetColor: 0xf5f5f5,
    emissiveAccent: 0xff3d00
  },
  {
    id: 'panda-600',
    name: 'PANDA 600 RR',
    classLabel: 'CLASS B • SUPERSPORT',
    tagline: 'Track-tuned inline-four painted in cobalt metallic with stronger brakes and 2x Nitro.',
    price: 1500,
    topSpeedMph: 160,
    maxSpeedMps: 82,
    accelMult: 1.08,
    handlingMult: 1.09,
    maxArmor: 118,
    nitroCharges: 2,
    repairCost: 500,
    bailCost: 550,
    bodyColor: 0x1565c0,
    accentColor: 0x00e5ff,
    rimColor: 0xe0f7fa,
    jacketColor: 0x1b263b,
    helmetColor: 0xffffff,
    emissiveAccent: 0x00e5ff
  },
  {
    id: 'banzai-750',
    name: 'BANZAI 750 GT',
    classLabel: 'CLASS A • OUTLAW',
    tagline: 'Aggressive emerald-and-gold highway bruiser built for high-speed canyon battles.',
    price: 3500,
    topSpeedMph: 173,
    maxSpeedMps: 89,
    accelMult: 1.18,
    handlingMult: 1.14,
    maxArmor: 135,
    nitroCharges: 2,
    repairCost: 680,
    bailCost: 700,
    bodyColor: 0x00894b,
    accentColor: 0xffd54f,
    rimColor: 0xffd54f,
    jacketColor: 0x14532d,
    helmetColor: 0xecfdf5,
    emissiveAccent: 0x69f0ae
  },
  {
    id: 'diablo-1000',
    name: 'DIABLO 1000 R',
    classLabel: 'CLASS S • LITER',
    tagline: 'Carbon-trimmed yellow beast that shrugs off rival hits and shreds uphill climbs.',
    price: 7000,
    topSpeedMph: 187,
    maxSpeedMps: 96,
    accelMult: 1.29,
    handlingMult: 1.19,
    maxArmor: 155,
    nitroCharges: 3,
    repairCost: 850,
    bailCost: 850,
    bodyColor: 0xf9a825,
    accentColor: 0x14171f,
    rimColor: 0xff6d00,
    jacketColor: 0x1e222b,
    helmetColor: 0xfdd835,
    emissiveAccent: 0xffab00
  },
  {
    id: 'wild-thing-2000',
    name: 'WILD THING 2000',
    classLabel: 'CLASS X • PROTOTYPE',
    tagline: 'Midnight purple cyber-prototype — 205 MPH top speed, reinforced frame, and 4x Nitro.',
    price: 13000,
    topSpeedMph: 205,
    maxSpeedMps: 105,
    accelMult: 1.44,
    handlingMult: 1.26,
    maxArmor: 180,
    nitroCharges: 4,
    repairCost: 1100,
    bailCost: 1000,
    bodyColor: 0x3b1378,
    accentColor: 0xff2a85,
    rimColor: 0x00f0ff,
    jacketColor: 0x240a4a,
    helmetColor: 0x11131a,
    emissiveAccent: 0xff2a85
  }
];

export const LIVERY_CATALOG: BikeLivery[] = [
  {
    id: 'factory',
    name: 'FACTORY',
    swatch: 'linear-gradient(135deg, #e53935, #ffd54f)'
  },
  {
    id: 'stealth',
    name: 'CARBON',
    swatch: 'linear-gradient(135deg, #11151f, #ff1744)',
    bodyColor: 0x14171f,
    accentColor: 0xff1744,
    rimColor: 0xff1744,
    jacketColor: 0x12151d,
    helmetColor: 0x1b202c,
    emissiveAccent: 0xff1744,
    metalnessOverride: 0.62,
    roughnessOverride: 0.42,
    clearcoatOverride: 0.25
  },
  {
    id: 'gulf',
    name: 'GULF',
    swatch: 'linear-gradient(135deg, #42b4e6, #ff6b00)',
    bodyColor: 0x42b4e6,
    accentColor: 0xff6b00,
    rimColor: 0xff6b00,
    jacketColor: 0x1e4e6e,
    helmetColor: 0xf4f7fb,
    emissiveAccent: 0xff6b00,
    metalnessOverride: 0.36,
    roughnessOverride: 0.14,
    clearcoatOverride: 1.0
  },
  {
    id: 'miami',
    name: 'MIAMI',
    swatch: 'linear-gradient(135deg, #ff2a85, #00f0ff)',
    bodyColor: 0xeef3fa,
    accentColor: 0xff2a85,
    rimColor: 0x00f0ff,
    jacketColor: 0x1c1438,
    helmetColor: 0xffffff,
    emissiveAccent: 0xff2a85,
    metalnessOverride: 0.35,
    roughnessOverride: 0.12,
    clearcoatOverride: 1.0
  },
  {
    id: 'gold',
    name: 'GOLD',
    swatch: 'linear-gradient(135deg, #f5b82e, #181a20)',
    bodyColor: 0xf5b82e,
    accentColor: 0x12141a,
    rimColor: 0xffd54f,
    jacketColor: 0x16181f,
    helmetColor: 0xf5b82e,
    emissiveAccent: 0xffb300,
    metalnessOverride: 0.88,
    roughnessOverride: 0.14,
    clearcoatOverride: 1.0
  },
  {
    id: 'chrome',
    name: 'CHROME',
    swatch: 'linear-gradient(135deg, #e2e8f0, #00e5ff)',
    bodyColor: 0xdce4ee,
    accentColor: 0x00e5ff,
    rimColor: 0x00e5ff,
    jacketColor: 0x192334,
    helmetColor: 0xe2e8f0,
    emissiveAccent: 0x00e5ff,
    metalnessOverride: 0.96,
    roughnessOverride: 0.08,
    clearcoatOverride: 1.0
  }
];

export function resolveBikeLivery(spec: BikeSpec, liveryId?: string) {
  const liv = LIVERY_CATALOG.find((l) => l.id === liveryId) || LIVERY_CATALOG[0];
  return {
    bodyColor: liv.bodyColor ?? spec.bodyColor,
    accentColor: liv.accentColor ?? spec.accentColor,
    rimColor: liv.rimColor ?? spec.rimColor,
    jacketColor: liv.jacketColor ?? spec.jacketColor,
    helmetColor: liv.helmetColor ?? spec.helmetColor,
    emissiveAccent: liv.emissiveAccent ?? spec.emissiveAccent,
    metalnessOverride: liv.metalnessOverride,
    roughnessOverride: liv.roughnessOverride,
    clearcoatOverride: liv.clearcoatOverride
  };
}
