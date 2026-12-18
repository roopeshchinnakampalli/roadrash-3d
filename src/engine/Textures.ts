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

    // 1. Albedo Map (Full highway cross-section: shoulder + curb + 3 lanes + curb + shoulder)
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = w;
    colorCanvas.height = h;
    const ctx = colorCanvas.getContext('2d')!;

    // Paved outer shoulders
    ctx.fillStyle = p.shoulderColor;
    ctx.fillRect(0, 0, w, h);

    // Painted curbs (x: 84..120 and 904..940)
    const curbStripeH = 128;
    for (let y = 0; y < h; y += curbStripeH) {
      const col = (y / curbStripeH) % 2 === 0 ? p.curbPrimary : p.curbSecondary;
      ctx.fillStyle = col;
      ctx.fillRect(84, y, 36, curbStripeH);
      ctx.fillRect(w - 120, y, 36, curbStripeH);
    }

    // Main asphalt roadbed (x: 120..904 -> width 784px across 3 lanes)
    ctx.fillStyle = p.asphaltBase;
    ctx.fillRect(120, 0, w - 240, h);

    // Deterministic asphalt aggregate grain & subtle tire wear tracks
    let seed = stage.seed * 7919;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Subtle darkened tire wear bands down each lane center
    const laneCenters = [250, 512, 774];
    for (const lc of laneCenters) {
      const grad = ctx.createLinearGradient(lc - 65, 0, lc + 65, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.5, 'rgba(0,0,0,0.16)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(lc - 65, 0, 130, h);
    }

    for (let i = 0; i < 12000; i++) {
      const gx = 120 + rand() * (w - 240);
      const gy = rand() * h;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(gx, gy, 2 + rand() * 2, 2 + rand() * 3);
    }

    // Solid white outer edge lines
    ctx.fillStyle = p.isNight ? '#00f0ff' : '#e8ecf0';
    ctx.fillRect(126, 0, 10, h);
    ctx.fillRect(w - 136, 0, 10, h);

    // Double yellow divider separating oncoming left lane from same-direction lanes
    const divX = 381;
    ctx.fillStyle = '#f7c531';
    ctx.fillRect(divX - 10, 0, 8, h);
    ctx.fillRect(divX + 2, 0, 8, h);

    // Dashed white lane divider between middle & right lane
    const dashX = 643;
    ctx.fillStyle = '#edf2f7';
    for (let y = 32; y < h; y += 256) {
      ctx.fillRect(dashX - 5, y, 10, 128);
    }

    // 2. Roughness Map (darker = glossier wet reflections!)
    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = 512;
    roughCanvas.height = 512;
    const rctx = roughCanvas.getContext('2d')!;
    const baseRough = Math.round((1 - p.asphaltWetness * 0.78) * 235);
    rctx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
    rctx.fillRect(0, 0, 512, 512);

    // Wet puddles & glossy tire tracks
    if (p.asphaltWetness > 0.2) {
      for (let i = 0; i < 65; i++) {
        const px = 60 + rand() * 390;
        const py = rand() * 512;
        const rx = 18 + rand() * 54;
        const ry = 28 + rand() * 90;
        const sheen = Math.max(18, Math.round(baseRough * (1 - p.asphaltWetness * 0.65)));
        rctx.fillStyle = `rgba(${sheen},${sheen},${sheen},0.55)`;
        rctx.beginPath();
        rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
        rctx.fill();
      }
    }

    // 3. Bump Map (fine asphalt aggregate)
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 256;
    bumpCanvas.height = 256;
    const bctx = bumpCanvas.getContext('2d')!;
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5500; i++) {
      const v = Math.floor(95 + rand() * 75);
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
    grad.addColorStop(0.46, p.skyHorizon);
    grad.addColorStop(0.54, p.skyBottom);
    grad.addColorStop(1, p.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    if (p.isNight) {
      // Crisp night starfield + distant neon city horizon glow
      let s = 9182;
      const rand = () => {
        s = (s * 16807) % 2147483647;
        return (s - 1) / 2147483646;
      };
      for (let i = 0; i < 420; i++) {
        const x = rand() * 1024;
        const y = rand() * 215;
        const a = 0.35 + rand() * 0.65;
        const sz = rand() > 0.85 ? 2 : 1;
        ctx.fillStyle = `rgba(220,235,255,${a})`;
        ctx.fillRect(x, y, sz, sz);
      }
      // Subtle cyber-magenta horizon haze
      const hGrad = ctx.createLinearGradient(0, 210, 0, 275);
      hGrad.addColorStop(0, 'rgba(255,42,133,0)');
      hGrad.addColorStop(0.6, 'rgba(255,42,133,0.32)');
      hGrad.addColorStop(1, 'rgba(0,240,255,0.18)');
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 210, 1024, 65);
    } else {
      // Stylized layered clouds across upper sky
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      for (let i = 0; i < 16; i++) {
        const cx = (i * 79) % 1024;
        const cy = 60 + ((i * 41) % 115);
        const cw = 90 + ((i * 37) % 130);
        const ch = 12 + ((i * 19) % 18);
        ctx.beginPath();
        ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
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

    // Checkered top & bottom trim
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

  public static createBuildingTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0f1324';
    ctx.fillRect(0, 0, 256, 512);

    let s = 4451;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    const windowColors = ['#00f0ff', '#ff2a85', '#ffd54f', '#80deea', '#ffffff'];
    for (let y = 16; y < 496; y += 20) {
      for (let x = 14; x < 242; x += 22) {
        if (rand() > 0.42) {
          ctx.fillStyle = windowColors[Math.floor(rand() * windowColors.length)];
          ctx.globalAlpha = 0.45 + rand() * 0.55;
          ctx.fillRect(x, y, 12, 10);
        }
      }
    }
    ctx.globalAlpha = 1;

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
    ctx.fillStyle = '#12151e';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(0, 229, 255, 0.16)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += 64) {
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
}
