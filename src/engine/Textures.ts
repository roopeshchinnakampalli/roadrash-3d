import * as THREE from 'three';
import { StageConfig } from '../types';

export interface AsphaltTextureSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

export class TextureFactory {
  public static createAsphaltTextures(stage: StageConfig): AsphaltTextureSet {
    const w = 1024;
    const h = 1024;
    const p = stage.palette;

    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = w;
    colorCanvas.height = h;
    const ctx = colorCanvas.getContext('2d')!;

    let seed = stage.seed * 7919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // 1. Gravel/Paved Outer Shoulders with natural variation
    ctx.fillStyle = p.shoulderColor;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {
      const sx = rand() > 0.5 ? rand() * 88 : w - 88 + rand() * 88;
      const sy = rand() * h;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
      ctx.fillRect(sx, sy, 3 + rand() * 4, 2 + rand() * 4);
    }

    // 2. Painted Curbs (subtle weathered edge stripes)
    const curbStripeH = 128;
    for (let y = 0; y < h; y += curbStripeH) {
      const col = (y / curbStripeH) % 2 === 0 ? p.curbPrimary : p.curbSecondary;
      ctx.fillStyle = col;
      ctx.fillRect(88, y, 28, curbStripeH);
      ctx.fillRect(w - 116, y, 28, curbStripeH);
    }

    // 3. Main Asphalt Roadbed (x: 116..908)
    ctx.fillStyle = p.asphaltBase;
    ctx.fillRect(116, 0, w - 232, h);

    // Subtle darkened tire wear bands down each lane center
    const laneCenters = [248, 512, 776];
    for (const lc of laneCenters) {
      const grad = ctx.createLinearGradient(lc - 72, 0, lc + 72, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.2)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(lc - 72, 0, 144, h);
    }

    // Fine realistic aggregate & mineral speckles
    for (let i = 0; i < 18000; i++) {
      const gx = 116 + rand() * (w - 232);
      const gy = rand() * h;
      const bright = rand() > 0.48;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.055)' : 'rgba(0,0,0,0.13)';
      ctx.fillRect(gx, gy, 1.5 + rand() * 2, 1.5 + rand() * 3);
    }

    // Subtle tar repair seams
    ctx.strokeStyle = 'rgba(12, 14, 18, 0.35)';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      const y0 = rand() * h;
      ctx.moveTo(140 + rand() * 200, y0);
      ctx.bezierCurveTo(360, y0 + (rand() - 0.5) * 35, 620, y0 + (rand() - 0.5) * 35, 860 - rand() * 140, y0 + (rand() - 0.5) * 20);
      ctx.stroke();
    }

    // Crisp outer fog lines
    ctx.fillStyle = p.isNight ? '#38bdf8' : '#e6ebf0';
    ctx.fillRect(124, 0, 9, h);
    ctx.fillRect(w - 133, 0, 9, h);

    // Double yellow divider separating oncoming left lane
    const divX = 380;
    ctx.fillStyle = '#f5c22e';
    ctx.fillRect(divX - 9, 0, 7, h);
    ctx.fillRect(divX + 2, 0, 7, h);

    // Dashed white lane divider between middle & right lane
    const dashX = 644;
    ctx.fillStyle = '#e8eef5';
    for (let y = 32; y < h; y += 256) {
      ctx.fillRect(dashX - 4.5, y, 9, 122);
    }

    // 4. Roughness Map (realistic wet puddles + dry shoulder grit)
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = 512;
    roughCanvas.height = 512;
    const rctx = roughCanvas.getContext('2d')!;
    const baseRough = Math.round((1 - p.asphaltWetness * 0.7) * 230);
    rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
    rctx.fillRect(0, 0, 512, 512);

    // Dry matte shoulders
    rctx.fillStyle = 'rgb(245,245,245)';
    rctx.fillRect(0, 0, 56, 512);
    rctx.fillRect(456, 0, 56, 512);

    if (p.asphaltWetness > 0.18) {
      for (let i = 0; i < 75; i++) {
        const px = 68 + rand() * 376;
        const py = rand() * 512;
        const rx = 14 + rand() * 44;
        const ry = 28 + rand() * 95;
        const sheen = Math.max(26, Math.round(baseRough * (1 - p.asphaltWetness * 0.6)));
        rctx.fillStyle = `rgba(${sheen},${sheen},${sheen},0.5)`;
        rctx.beginPath();
        rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        rctx.fill();
      }
    }

    // 5. Bump Map (micro asphalt roughness)
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 256;
    bumpCanvas.height = 256;
    const bctx = bumpCanvas.getContext('2d')!;
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 6500; i++) {
      const v = Math.floor(92 + rand() * 80);
      bctx.fillStyle = `rgb(${v},${v},${v})`;
      bctx.fillRect(rand() * 256, rand() * 256, 2, 2);
    }

    const setupTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 8;
      if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    return {
      map: setupTex(colorCanvas, true),
      roughnessMap: setupTex(roughCanvas, false),
      bumpMap: setupTex(bumpCanvas, false)
    };
  }

  public static createSkyTexture(stage: StageConfig): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const p = stage.palette;

    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, p.skyTop);
    grad.addColorStop(0.42, p.skyHorizon);
    grad.addColorStop(0.51, p.skyBottom);
    grad.addColorStop(1, p.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    let s = stage.seed * 9187;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    if (p.isNight) {
      // Crisp fine stars (not chunky squares)
      for (let i = 0; i < 520; i++) {
        const x = rand() * 1024;
        const y = rand() * 210;
        const r = rand() > 0.88 ? 1.2 : 0.7;
        ctx.fillStyle = `rgba(225,238,255,${0.25 + rand() * 0.7})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle atmospheric city skyglow along horizon
      const glow = ctx.createLinearGradient(0, 195, 0, 268);
      glow.addColorStop(0, 'rgba(139, 92, 246, 0)');
      glow.addColorStop(0.6, 'rgba(236, 72, 153, 0.28)');
      glow.addColorStop(1, 'rgba(14, 165, 233, 0.22)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 195, 1024, 73);
    } else {
      // Soft painterly cumulus & cirrus cloud wisps
      for (let i = 0; i < 38; i++) {
        const cx = rand() * 1024;
        const cy = 65 + rand() * 135;
        const rw = 55 + rand() * 115;
        const rh = 9 + rand() * 18;
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
        cg.addColorStop(0, 'rgba(255,252,245,0.34)');
        cg.addColorStop(0.55, 'rgba(255,245,235,0.14)');
        cg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public static createBannerTexture(label: string, accentHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0e1118';
    ctx.fillRect(0, 0, 1024, 256);

    for (let x = 0; x < 1024; x += 32) {
      const even = (x / 32) % 2 === 0;
      ctx.fillStyle = even ? '#ffffff' : '#111111';
      ctx.fillRect(x, 0, 32, 34);
      ctx.fillStyle = even ? '#111111' : '#ffffff';
      ctx.fillRect(x, 222, 32, 34);
    }

    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 38, 1024, 180);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 112px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 12;
    ctx.fillText(`★  ${label}  ★`, 512, 130);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public static createHighwaySignTexture(title: string, subtitle: string, bgHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12;
    ctx.strokeRect(14, 14, 996, 228);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 76px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 512, 98);

    ctx.fillStyle = '#e2f5e9';
    ctx.font = '700 44px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 512, 182);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public static createBuildingTexture(): THREE.CanvasTexture {
    // Sleek modern glass skyscraper facade with realistic architectural window rows & mullions
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;

    // Deep architectural glass-steel base
    const baseGrad = ctx.createLinearGradient(0, 0, 0, 1024);
    baseGrad.addColorStop(0, '#0c1222');
    baseGrad.addColorStop(1, '#162038');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, 512, 1024);

    let s = 4451;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    // Subtle warm/cool architectural office interior lights (realistic proportion, no chunky candy blocks!)
    const tones = ['#dbeafe', '#fef3c7', '#bae6fd', '#fde68a', '#e0f2fe', '#c4b5fd'];
    const floors = 42;
    const cols = 16;
    const cellW = 512 / cols;
    const cellH = 1024 / floors;

    for (let f = 1; f < floors - 1; f++) {
      // Whole-floor occupancy bias looks much more realistic than random single cells
      const floorLitChance = rand() > 0.35 ? 0.55 : 0.14;
      const floorTone = tones[Math.floor(rand() * tones.length)];
      for (let c = 1; c < cols - 1; c++) {
        if (rand() < floorLitChance) {
          ctx.fillStyle = rand() > 0.88 ? '#38bdf8' : floorTone;
          ctx.globalAlpha = 0.28 + rand() * 0.55;
          ctx.fillRect(c * cellW + 4, f * cellH + 5, cellW - 8, cellH - 10);
        }
      }
      // Subtle floor spandrel dark steel beam
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#090d18';
      ctx.fillRect(0, f * cellH, 512, 4);
    }

    // Vertical dark steel mullions
    ctx.fillStyle = 'rgba(7, 10, 18, 0.72)';
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect(c * cellW - 1.5, 0, 3, 1024);
    }

    // Subtle rooftop neon architectural crown stripe
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 12, 512, 6);

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public static createChevronTexture(dir: -1 | 1): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fdd835';
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 118, 118);

    ctx.fillStyle = '#111';
    ctx.beginPath();
    if (dir > 0) {
      ctx.moveTo(38, 22);
      ctx.lineTo(66, 22);
      ctx.lineTo(96, 64);
      ctx.lineTo(66, 106);
      ctx.lineTo(38, 106);
      ctx.lineTo(68, 64);
    } else {
      ctx.moveTo(90, 22);
      ctx.lineTo(62, 22);
      ctx.lineTo(32, 64);
      ctx.lineTo(62, 106);
      ctx.lineTo(90, 106);
      ctx.lineTo(60, 64);
    }
    ctx.closePath();
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  public static createGarageFloorTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#0f131c';
    ctx.fillRect(0, 0, 512, 512);

    // Sleek polished concrete showroom tiles
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Cinematic multi-ring solar corona & atmospheric lens halo sprite (replaces flat sun orb!)
   */
  public static createSunHaloTexture(isNight: boolean, sunHex: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const cx = 256;
    const cy = 256;
    const col = new THREE.Color(sunHex);
    const r = Math.round(col.r * 255);
    const g = Math.round(col.g * 255);
    const b = Math.round(col.b * 255);

    // Outer wide atmospheric haze
    const outer = ctx.createRadialGradient(cx, cy, 8, cx, cy, 248);
    outer.addColorStop(0, 'rgba(255,255,255,0.98)');
    outer.addColorStop(0.11, `rgba(255,255,245,0.92)`);
    outer.addColorStop(0.22, `rgba(${r},${g},${b},0.55)`);
    outer.addColorStop(0.5, `rgba(${r},${g},${b},0.16)`);
    outer.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle horizontal anamorphic lens streak (classic cinematic racing sunset feel!)
    if (!isNight) {
      const streak = ctx.createLinearGradient(16, cy, 496, cy);
      streak.addColorStop(0, `rgba(${r},${g},${b},0)`);
      streak.addColorStop(0.32, `rgba(${r},${g},${b},0.12)`);
      streak.addColorStop(0.5, 'rgba(255,250,235,0.42)');
      streak.addColorStop(0.68, `rgba(${r},${g},${b},0.12)`);
      streak.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.fillStyle = streak;
      ctx.fillRect(16, cy - 9, 480, 18);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Seamless animated ocean wave & sunlit ripple texture for coastal & midnight bay water
   */
  public static createWaterWaveTexture(baseColorHex: number, isNight: boolean): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;
    const base = new THREE.Color(baseColorHex);
    ctx.fillStyle = `#${base.getHexString()}`;
    ctx.fillRect(0, 0, 512, 512);

    // Soft wave swells & sunlit crests
    let s = 8821;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    for (let i = 0; i < 220; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const w = 36 + rand() * 90;
      const h = 4 + rand() * 9;
      ctx.fillStyle =
        i % 3 === 0
          ? isNight
            ? 'rgba(56, 189, 248, 0.14)'
            : 'rgba(255, 246, 224, 0.22)'
          : 'rgba(0, 20, 42, 0.16)';
      ctx.beginPath();
      ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(36, 90);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
}
