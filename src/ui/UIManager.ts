import { BIKE_CATALOG, LIVERY_CATALOG } from '../data/bikes';
import { STAGES } from '../data/stages';
import { RoadRash3DGame } from '../engine/RoadRash3DGame';
import { GameMode, HUDTelemetry } from '../types';

export class UIManager {
  private game: RoadRash3DGame;
  private resetArmed: boolean = false;

  // Sections
  private titleScreen = document.getElementById('title-screen')!;
  private garageScreen = document.getElementById('garage-screen')!;
  private raceHud = document.getElementById('race-hud')!;
  private countdownOverlay = document.getElementById('countdown-overlay')!;
  private pauseOverlay = document.getElementById('pause-overlay')!;
  private endOverlay = document.getElementById('end-overlay')!;
  private calloutLayer = document.getElementById('callout-layer')!;
  private nitroVignette = document.getElementById('nitro-vignette')!;
  private combatFlash = document.getElementById('combat-flash')!;
  private speedCanvas = document.getElementById('speed-lines-canvas') as HTMLCanvasElement;
  private speedCtx: CanvasRenderingContext2D;
  private speedPhase = 0;

  constructor(game: RoadRash3DGame) {
    this.game = game;
    this.speedCtx = this.speedCanvas.getContext('2d')!;
    this.resizeSpeedCanvas();
    window.addEventListener('resize', () => this.resizeSpeedCanvas());
    this.bindEvents();
    this.renderTitleUI();
  }

  private resizeSpeedCanvas() {
    this.speedCanvas.width = Math.max(1, window.innerWidth);
    this.speedCanvas.height = Math.max(1, window.innerHeight);
  }

  private renderSpeedLines(t: HUDTelemetry) {
    const w = this.speedCanvas.width;
    const h = this.speedCanvas.height;
    const ctx = this.speedCtx;
    ctx.clearRect(0, 0, w, h);

    if (t.mode !== 'RACING') return;
    const intensity = Math.max(
      0,
      Math.min(1, (t.speedMph - 108) / 72 + (t.nitroActive ? 0.55 : 0) + (t.drafting ? 0.25 : 0))
    );
    if (intensity <= 0.02) return;

    this.speedPhase += 0.35 + intensity * 0.4;
    const cx = w * 0.5;
    const cy = h * 0.46;
    const maxR = Math.hypot(cx, cy) * 1.05;
    const lineCount = Math.floor(18 + intensity * 34);

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < lineCount; i++) {
      const seed = i * 2.39996 + Math.floor(this.speedPhase * 0.65) * 0.41;
      const angle = (seed % (Math.PI * 2));
      const jitter = ((Math.sin(seed * 7.13) + 1) * 0.5);
      const innerR = maxR * (0.56 + jitter * 0.18 - (t.nitroActive ? 0.06 : 0));
      const len = maxR * (0.14 + intensity * 0.22 + jitter * 0.08);
      const outerR = innerR + len;

      const x0 = cx + Math.cos(angle) * innerR;
      const y0 = cy + Math.sin(angle) * innerR * 0.72;
      const x1 = cx + Math.cos(angle) * outerR;
      const y1 = cy + Math.sin(angle) * outerR * 0.72;

      const alpha = (0.1 + intensity * 0.34) * (0.45 + jitter * 0.55);
      ctx.strokeStyle = t.nitroActive
        ? i % 3 === 0
          ? `rgba(0, 229, 255, ${alpha})`
          : `rgba(255, 255, 255, ${alpha * 0.9})`
        : t.drafting
          ? `rgba(255, 213, 79, ${alpha})`
          : `rgba(255, 255, 255, ${alpha * 0.75})`;
      ctx.lineWidth = t.nitroActive ? 1.8 + jitter * 1.6 : 1.1 + jitter * 1.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private bindEvents() {
    document.getElementById('btn-start-race')?.addEventListener('click', () => this.game.startRace());
    document.getElementById('btn-open-garage')?.addEventListener('click', () => {
      this.game.openGarage();
      this.renderGarageUI();
    });
    document.getElementById('btn-close-garage')?.addEventListener('click', () => this.game.closeGarage());
    document.getElementById('btn-garage-action')?.addEventListener('click', () => {
      const res = this.game.buyOrEquipSelectedGarageBike();
      this.setGarageToast(res.message);
      this.renderGarageUI();
    });
    document.getElementById('btn-reset-career')?.addEventListener('click', () => {
      if (!this.resetArmed) {
        this.resetArmed = true;
        this.setGarageToast('CLICK RESET SAVE AGAIN TO CONFIRM');
      } else {
        this.resetArmed = false;
        this.game.resetCareer();
        this.setGarageToast('CAREER RESET TO $600');
        this.renderGarageUI();
      }
    });

    document.getElementById('btn-mute')?.addEventListener('click', () => {
      const muted = this.game.toggleMute();
      const btn = document.getElementById('btn-mute')!;
      btn.textContent = muted ? 'MUTE' : 'SFX';
      btn.classList.toggle('muted', muted);
    });

    document.getElementById('btn-resume')?.addEventListener('click', () => this.game.resumeRace());
    document.getElementById('btn-restart-pause')?.addEventListener('click', () => this.game.startRace());
    document.getElementById('btn-title-pause')?.addEventListener('click', () => this.game.returnToTitle());
    document.getElementById('btn-race-again')?.addEventListener('click', () => this.game.startRace());
    document.getElementById('btn-end-garage')?.addEventListener('click', () => {
      this.game.openGarage();
      this.renderGarageUI();
    });
    document.getElementById('btn-end-stages')?.addEventListener('click', () => this.game.returnToTitle());

    // Keyboard shortcuts for Title & 3D Garage menus
    window.addEventListener('keydown', (e) => {
      if (this.game.mode === 'TITLE') {
        if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
          this.game.selectStage(this.game.selectedStageIndex - 1);
          this.renderTitleUI();
        } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
          this.game.selectStage(this.game.selectedStageIndex + 1);
          this.renderTitleUI();
        } else if (e.key.toLowerCase() === 'b') {
          this.game.openGarage();
          this.renderGarageUI();
        } else if (e.key === 'Enter' || e.key === ' ') {
          this.game.startRace();
        }
      } else if (this.game.mode === 'GARAGE') {
        if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
          this.resetArmed = false;
          this.game.selectGarageBike(this.game.selectedGarageBikeIndex - 1);
          this.renderGarageUI();
        } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
          this.resetArmed = false;
          this.game.selectGarageBike(this.game.selectedGarageBikeIndex + 1);
          this.renderGarageUI();
        } else if (e.key === 'Enter' || e.key === ' ') {
          const res = this.game.buyOrEquipSelectedGarageBike();
          this.setGarageToast(res.message);
          this.renderGarageUI();
        } else if (e.key === 'Escape' || e.key.toLowerCase() === 'b') {
          this.game.closeGarage();
        }
      }
    });
  }

  public onModeChanged(mode: GameMode) {
    this.titleScreen.classList.toggle('hidden', mode !== 'TITLE');
    this.garageScreen.classList.toggle('hidden', mode !== 'GARAGE');
    const inRace = mode === 'COUNTDOWN' || mode === 'RACING' || mode === 'PAUSED' || mode === 'FINISHED' || mode === 'BUSTED' || mode === 'WRECKED';
    this.raceHud.classList.toggle('hidden', !inRace);
    this.countdownOverlay.classList.toggle('hidden', mode !== 'COUNTDOWN');
    this.pauseOverlay.classList.toggle('hidden', mode !== 'PAUSED');
    this.endOverlay.classList.toggle('hidden', !(mode === 'FINISHED' || mode === 'BUSTED' || mode === 'WRECKED'));
    this.nitroVignette.classList.remove('active');
    this.combatFlash.style.opacity = '0';
    if (mode !== 'RACING') {
      this.speedCtx.clearRect(0, 0, this.speedCanvas.width, this.speedCanvas.height);
    }

    if (mode === 'TITLE') this.renderTitleUI();
    if (mode === 'GARAGE') this.renderGarageUI();
  }

  public showCallout(text: string, tone: 'gold' | 'cyan' | 'green' | 'red') {
    const el = document.createElement('div');
    el.className = `callout ${tone}`;
    el.textContent = text;
    this.calloutLayer.innerHTML = '';
    this.calloutLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  private setGarageToast(msg: string) {
    const el = document.getElementById('garage-toast');
    if (el) el.textContent = msg;
  }

  public renderTitleUI() {
    const career = this.game.career.data;
    const equipped = this.game.career.getEquippedBike();
    const qualCount = STAGES.filter((s) => career.records[s.id]?.qualified).length;

    document.getElementById('title-cash')!.textContent = `$${career.cash.toLocaleString()}`;
    document.getElementById('title-bike')!.textContent = equipped.name;
    document.getElementById('title-qual')!.textContent =
      qualCount === STAGES.length ? `★ ${qualCount}/${STAGES.length} CHAMP` : `${qualCount}/${STAGES.length}`;

    const cardsEl = document.getElementById('stage-cards')!;
    cardsEl.innerHTML = '';
    STAGES.forEach((stage, idx) => {
      const rec = career.records[stage.id];
      const card = document.createElement('button');
      card.className = `stage-card ${idx === this.game.selectedStageIndex ? 'active' : ''}`;
      card.innerHTML = `
        <div class="stage-swatch" style="background:linear-gradient(90deg, ${stage.palette.skyTop}, ${stage.palette.skyHorizon}, ${stage.palette.curbPrimary})"></div>
        <div class="lvl"><span>LVL ${stage.level}</span><span>$${stage.firstPlacePrize.toLocaleString()}</span></div>
        <div class="sname">${stage.name}</div>
        <div class="smeta ${rec?.qualified ? 'qualified' : ''}">
          ${rec?.qualified ? `★ BEST #${rec.bestRank}` : `${stage.timeOfDay}`}
        </div>
      `;
      card.addEventListener('click', () => {
        this.game.selectStage(idx);
        this.renderTitleUI();
      });
      cardsEl.appendChild(card);
    });

    const sel = STAGES[this.game.selectedStageIndex];
    const rec = career.records[sel.id];
    const miles = (sel.lengthMeters / 1609).toFixed(1);
    const detail = document.getElementById('stage-detail')!;
    detail.innerHTML = `
      <div>
        <h3>▶ ${sel.name}</h3>
        <div class="sub">${sel.location} • ${sel.difficulty} • ${sel.timeOfDay} • ${miles} MI</div>
        <p class="desc">${sel.description}</p>
      </div>
      <div class="stage-detail-right">
        <div class="prize-val">1ST PRIZE: $${sel.firstPlacePrize.toLocaleString()}</div>
        <div class="small">TRAFFIC: ${sel.trafficCount} • POLICE: ${sel.policeCount}</div>
        <div class="small">${
          rec ? `PERSONAL BEST: #${rec.bestRank} (${this.formatTime(rec.bestTime)})` : 'FINISH TOP 3 TO QUALIFY'
        }</div>
      </div>
    `;
  }

  public renderGarageUI() {
    const career = this.game.career.data;
    const spec = BIKE_CATALOG[this.game.selectedGarageBikeIndex] || BIKE_CATALOG[0];
    const owned = career.ownedBikeIds.includes(spec.id);
    const equipped = career.equippedBikeId === spec.id;
    const canAfford = career.cash >= spec.price;

    document.getElementById('garage-cash')!.textContent = `$${career.cash.toLocaleString()}`;

    const tabs = document.getElementById('garage-bike-tabs')!;
    tabs.innerHTML = '';
    BIKE_CATALOG.forEach((b, idx) => {
      const isOwned = career.ownedBikeIds.includes(b.id);
      const btn = document.createElement('button');
      btn.className = `garage-tab ${idx === this.game.selectedGarageBikeIndex ? 'active' : ''} ${isOwned ? 'owned' : ''}`;
      btn.textContent = b.name.split(' ')[0];
      btn.addEventListener('click', () => {
        this.resetArmed = false;
        this.setGarageToast('');
        this.game.selectGarageBike(idx);
        this.renderGarageUI();
      });
      tabs.appendChild(btn);
    });

    // Live 6-Finish PBR Paint & Livery Customizer
    const activeLiveryId = this.game.career.getBikeLiveryId(spec.id);
    const activeLivery = LIVERY_CATALOG.find((l) => l.id === activeLiveryId) || LIVERY_CATALOG[0];
    const liveryNameEl = document.getElementById('garage-livery-name');
    if (liveryNameEl) liveryNameEl.textContent = activeLivery.name;

    const liveryWrap = document.getElementById('garage-liveries');
    if (liveryWrap) {
      liveryWrap.innerHTML = '';
      LIVERY_CATALOG.forEach((liv) => {
        const sw = document.createElement('button');
        sw.className = `livery-swatch ${liv.id === activeLiveryId ? 'active' : ''}`;
        sw.title = liv.name;
        sw.style.background =
          liv.id === 'factory'
            ? `linear-gradient(135deg, #${spec.bodyColor.toString(16).padStart(6, '0')}, #${spec.rimColor.toString(16).padStart(6, '0')})`
            : liv.swatch;
        sw.addEventListener('click', () => {
          this.game.selectGarageLivery(liv.id);
          this.setGarageToast(`PAINT APPLIED: ${liv.name}`);
          this.renderGarageUI();
        });
        liveryWrap.appendChild(sw);
      });
    }

    document.getElementById('garage-bike-class')!.textContent = spec.classLabel;
    document.getElementById('garage-bike-name')!.textContent = spec.name;
    document.getElementById('garage-bike-tagline')!.textContent = spec.tagline;
    const priceEl = document.getElementById('garage-bike-price')!;
    priceEl.textContent = equipped ? '★ EQUIPPED' : owned ? 'OWNED' : `$${spec.price.toLocaleString()}`;
    priceEl.style.color = equipped ? '#4ade80' : owned ? '#00e5ff' : canAfford ? '#ffd54f' : '#ff4d4f';

    document.getElementById('stat-speed-val')!.textContent = `${spec.topSpeedMph} MPH`;
    (document.getElementById('stat-speed-bar') as HTMLElement).style.width = `${Math.min(100, ((spec.topSpeedMph - 120) / 90) * 100)}%`;

    document.getElementById('stat-accel-val')!.textContent = `${Math.round(spec.accelMult * 100)}%`;
    (document.getElementById('stat-accel-bar') as HTMLElement).style.width = `${Math.min(100, ((spec.accelMult - 0.75) / 0.75) * 100)}%`;

    document.getElementById('stat-hand-val')!.textContent = `${Math.round(spec.handlingMult * 100)}%`;
    (document.getElementById('stat-hand-bar') as HTMLElement).style.width = `${Math.min(100, ((spec.handlingMult - 0.85) / 0.45) * 100)}%`;

    document.getElementById('stat-armor-val')!.textContent = `${spec.maxArmor} HP`;
    (document.getElementById('stat-armor-bar') as HTMLElement).style.width = `${Math.min(100, (spec.maxArmor / 185) * 100)}%`;

    document.getElementById('garage-nitro-val')!.textContent = `${'●'.repeat(spec.nitroCharges)} (${spec.nitroCharges}x SHIFT)`;
    document.getElementById('garage-fines')!.textContent = `REPAIR: $${spec.repairCost} • BAIL: $${spec.bailCost}`;

    const actionBtn = document.getElementById('btn-garage-action') as HTMLButtonElement;
    if (equipped) {
      actionBtn.textContent = '★ CURRENTLY EQUIPPED';
      actionBtn.className = 'btn btn-secondary btn-block';
    } else if (owned) {
      actionBtn.textContent = 'EQUIP SUPERBIKE (ENTER)';
      actionBtn.className = 'btn btn-accent btn-block';
    } else if (canAfford) {
      actionBtn.textContent = `BUY & EQUIP FOR $${spec.price.toLocaleString()} (ENTER)`;
      actionBtn.className = 'btn btn-primary btn-block';
    } else {
      actionBtn.textContent = `NEED $${(spec.price - career.cash).toLocaleString()} MORE CASH`;
      actionBtn.className = 'btn btn-ghost btn-block';
    }
  }

  public updateHUD(t: HUDTelemetry) {
    // High-Speed Radial Motion Streaks & Combat Hit/KO Screen Vignette
    this.renderSpeedLines(t);

    if (t.hitFlash > 0.02) {
      this.combatFlash.style.background =
        'radial-gradient(ellipse at center, transparent 48%, rgba(239, 68, 68, 0.72) 100%)';
      this.combatFlash.style.opacity = `${Math.min(1, t.hitFlash).toFixed(2)}`;
    } else if (t.koFlash > 0.02) {
      this.combatFlash.style.background =
        'radial-gradient(ellipse at center, transparent 52%, rgba(255, 213, 79, 0.58) 100%)';
      this.combatFlash.style.opacity = `${Math.min(1, t.koFlash).toFixed(2)}`;
    } else {
      this.combatFlash.style.opacity = '0';
    }

    // Countdown lights
    if (t.mode === 'COUNTDOWN') {
      const l1 = document.getElementById('light-1')!;
      const l2 = document.getElementById('light-2')!;
      const l3 = document.getElementById('light-3')!;
      const num = document.getElementById('countdown-num')!;
      l1.className = `light ${t.countdown === 0 ? 'green' : t.countdown <= 3 ? 'red' : ''}`;
      l2.className = `light ${t.countdown === 0 ? 'green' : t.countdown <= 2 ? 'red' : ''}`;
      l3.className = `light ${t.countdown === 0 ? 'green' : t.countdown <= 1 ? 'red' : ''}`;
      num.textContent = t.countdown > 0 ? `${t.countdown}` : 'GO!';
    }

    // End Screen Ledger
    if (t.mode === 'FINISHED' || t.mode === 'BUSTED' || t.mode === 'WRECKED') {
      this.renderEndScreen(t);
    }

    // Rank & Stage Progress
    const suf = t.rank === 1 ? 'ST' : t.rank === 2 ? 'ND' : t.rank === 3 ? 'RD' : 'TH';
    document.getElementById('hud-rank')!.textContent = `${t.rank}${suf}`;
    document.getElementById('hud-total')!.textContent = `/ ${t.totalRacers}`;
    document.getElementById('hud-stage-name')!.textContent = t.stage.name;
    document.getElementById('hud-remaining')!.textContent = `${t.remainingMiles.toFixed(2)} MI`;
    (document.getElementById('hud-progress') as HTMLElement).style.width = `${(t.progress * 100).toFixed(1)}%`;

    document.getElementById('hud-weapon')!.textContent = t.weapon === 'none' ? 'FIST' : t.weapon.toUpperCase();
    document.getElementById('hud-time')!.textContent = this.formatTime(t.raceTime);
    document.getElementById('hud-cam')!.textContent = t.cameraMode;
    const muteBtn = document.getElementById('btn-mute')!;
    muteBtn.textContent = t.muted ? 'MUTE' : 'SFX';
    muteBtn.classList.toggle('muted', t.muted);

    // Speed, Gear, RPM, Nitro
    document.getElementById('hud-speed')!.textContent = `${t.speedMph}`;
    document.getElementById('hud-gear')!.textContent = `G${t.gear}`;
    (document.getElementById('hud-rpm-fill') as HTMLElement).style.width = `${Math.round(t.rpm * 100)}%`;
    const nosDots = '●'.repeat(t.nitroCharges) + '○'.repeat(Math.max(0, t.maxNitroCharges - t.nitroCharges));
    document.getElementById('hud-nitro-pips')!.textContent = `NOS ${nosDots}`;
    this.nitroVignette.classList.toggle('active', t.nitroActive);

    // Rider / Bike / Rival Bars
    const stamPct = Math.round((t.stamina / t.maxStamina) * 100);
    const bikePct = Math.round((t.bikeHealth / t.maxBikeHealth) * 100);
    document.getElementById('hud-stamina-pct')!.textContent = `${stamPct}%`;
    (document.getElementById('hud-stamina-bar') as HTMLElement).style.width = `${stamPct}%`;
    document.getElementById('hud-bike-pct')!.textContent = `${bikePct}%`;
    (document.getElementById('hud-bike-bar') as HTMLElement).style.width = `${bikePct}%`;

    const rivalWrap = document.getElementById('rival-meter-wrap')!;
    const hintEl = document.getElementById('hud-controls-hint')!;
    if (t.activeTarget) {
      rivalWrap.classList.remove('hidden');
      hintEl.classList.add('hidden');
      const rPct = Math.round((t.activeTarget.stamina / t.activeTarget.maxStamina) * 100);
      document.getElementById('hud-rival-name')!.textContent = t.activeTarget.isPolice
        ? `★ COP: ${t.activeTarget.name}`
        : `RIVAL: ${t.activeTarget.name}`;
      document.getElementById('hud-rival-pct')!.textContent = `${rPct}%`;
      (document.getElementById('hud-rival-bar') as HTMLElement).style.width = `${rPct}%`;
    } else {
      rivalWrap.classList.add('hidden');
      hintEl.classList.remove('hidden');
    }

    document.getElementById('police-banner')!.classList.toggle('hidden', !t.policeChasing);
    document.getElementById('draft-badge')!.classList.toggle('hidden', !t.drafting || t.policeChasing);
    document
      .getElementById('wheelie-badge')
      ?.classList.toggle('hidden', !t.wheelieActive || t.policeChasing || t.drafting);

    // Live Rearview Mirrors (dynamically tinted to match active biome sky & ground + sculpted silhouettes!)
    const leftBox = document.getElementById('mirror-left-blips')!;
    const rightBox = document.getElementById('mirror-right-blips')!;
    const p = t.stage.palette;
    const terrainHex = `#${p.terrainColor.toString(16).padStart(6, '0')}`;
    const mirrorBg = `linear-gradient(180deg, ${p.skyTop} 0%, ${p.skyHorizon} 44%, ${terrainHex} 45%, #12151f 100%)`;
    if (leftBox.parentElement) leftBox.parentElement.style.background = mirrorBg;
    if (rightBox.parentElement) rightBox.parentElement.style.background = mirrorBg;

    leftBox.innerHTML = '';
    rightBox.innerHTML = '';
    for (const blip of t.mirrorBlips) {
      const dot = document.createElement('div');
      dot.className = `m-blip ${blip.isCar ? 'car' : 'bike'} ${blip.isPolice ? 'police' : ''}`;
      const size = 8 + blip.closeness * 14;
      dot.style.width = `${blip.isCar ? size * 1.55 : size * 0.85}px`;
      dot.style.height = `${blip.isCar ? size * 0.85 : size * 1.1}px`;
      dot.style.left = `${50 + blip.xNorm * 38}%`;
      dot.style.top = `${48 + blip.closeness * 44}%`;
      dot.style.background = blip.color;
      (blip.side < 0 ? leftBox : rightBox).appendChild(dot);
    }
  }

  private renderEndScreen(t: HUDTelemetry) {
    const heading = document.getElementById('end-heading')!;
    const sub = document.getElementById('end-subtitle')!;
    if (t.mode === 'BUSTED') {
      heading.textContent = 'BUSTED!';
      heading.style.color = '#ff4d4f';
      sub.textContent = "Officer O'Leary arrested you after a wipeout!";
    } else if (t.mode === 'WRECKED') {
      heading.textContent = 'BIKE WRECKED!';
      heading.style.color = '#ff8a3d';
      sub.textContent = 'Your superbike sustained critical damage!';
    } else {
      heading.textContent = t.rank === 1 ? '1ST PLACE VICTORY!' : 'RACE FINISHED!';
      heading.style.color = t.rank <= 3 ? '#ffd54f' : '#00e5ff';
      sub.textContent =
        t.rank <= 3 ? '★ QUALIFIED! PODIUM FINISH! ★' : 'Finish in the Top 3 to qualify on this stage.';
    }

    document.getElementById('end-stats')!.innerHTML = `
      <div class="ledger-row"><span>STAGE</span><strong>${t.stage.name}</strong></div>
      <div class="ledger-row"><span>POSITION</span><strong class="${t.rank <= 3 ? 'gold' : ''}">${t.rank} / ${t.totalRacers}</strong></div>
      <div class="ledger-row"><span>RACE TIME</span><strong>${this.formatTime(t.raceTime)}</strong></div>
      <div class="ledger-row"><span>TOP SPEED</span><strong>${t.topSpeedMph} MPH</strong></div>
      <div class="ledger-row"><span>RIVAL KNOCKDOWNS</span><strong>${t.knockdowns}</strong></div>
    `;

    const payEl = document.getElementById('end-payout')!;
    if (t.payout) {
      const p = t.payout;
      const lines: string[] = [];
      if (p.racePrize > 0) {
        lines.push(`<div class="ledger-row"><span>RACE PRIZE PURSE</span><strong class="pos">+$${p.racePrize.toLocaleString()}</strong></div>`);
      }
      if (p.knockdownBonus > 0) {
        lines.push(`<div class="ledger-row"><span>KNOCKDOWN BONUS</span><strong class="pos">+$${p.knockdownBonus.toLocaleString()}</strong></div>`);
      }
      if (p.fineLabel) {
        lines.push(`<div class="ledger-row"><span>${p.fineLabel}</span><strong class="neg">${p.fineAmount > 0 ? `-$${p.fineAmount.toLocaleString()}` : '$0'}</strong></div>`);
      }
      lines.push(`<div class="ledger-row"><span>TOTAL CAREER CASH</span><strong class="gold">$${p.newCash.toLocaleString()}</strong></div>`);
      payEl.innerHTML = lines.join('');
    } else {
      payEl.innerHTML = '';
    }
  }

  private formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const d = Math.floor((sec * 10) % 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${d}`;
  }
}
