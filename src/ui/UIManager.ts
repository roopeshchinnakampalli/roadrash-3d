import { User } from 'firebase/auth';
import { BIKE_CATALOG, LIVERY_CATALOG } from '../data/bikes';
import { ACHIEVEMENTS, AVATAR_OPTIONS, sanitizeRacerTag } from '../data/progression';
import { STAGES } from '../data/stages';
import {
  auth,
  fetchGlobalLeaderboard,
  fetchStageLeaderboard,
  getStandaloneUrl,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth
} from '../engine/firebase';
import { RoadRash3DGame } from '../engine/RoadRash3DGame';
import { GameMode, HUDTelemetry } from '../types';
import { hasOnlineServices, isTouchDevice, touchLabel } from '../platform';
import { TouchControls } from './TouchControls';

export class UIManager {
  private game: RoadRash3DGame;
  private resetArmed: boolean = false;
  private currentUser: User | null = null;
  private selectedAvatarDraft: string = 'flame';
  private activeLbTab: 'totalPoints' | 'bestRunScore' | 'stage' = 'totalPoints';
  private activeLbStageId: string = STAGES[0].id;

  // Sections
  private titleScreen = document.getElementById('title-screen')!;
  private garageScreen = document.getElementById('garage-screen')!;
  private raceHud = document.getElementById('race-hud')!;
  private countdownOverlay = document.getElementById('countdown-overlay')!;
  private pauseOverlay = document.getElementById('pause-overlay')!;
  private endOverlay = document.getElementById('end-overlay')!;
  private profileModal = document.getElementById('profile-modal')!;
  private leaderboardModal = document.getElementById('leaderboard-modal')!;
  private calloutLayer = document.getElementById('callout-layer')!;
  private nitroVignette = document.getElementById('nitro-vignette')!;
  private combatFlash = document.getElementById('combat-flash')!;
  private authAlert = document.getElementById('auth-alert')!;
  private speedCanvas = document.getElementById('speed-lines-canvas') as HTMLCanvasElement;
  private speedCtx: CanvasRenderingContext2D;
  private speedPhase = 0;
  private touch: TouchControls | null = null;

  constructor(game: RoadRash3DGame) {
    this.game = game;
    this.speedCtx = this.speedCanvas.getContext('2d')!;
    this.resizeSpeedCanvas();
    window.addEventListener('resize', () => this.resizeSpeedCanvas());
    document.documentElement.classList.toggle('touch', isTouchDevice);
    document.documentElement.classList.toggle('offline', !hasOnlineServices);
    if (isTouchDevice) {
      this.touch = new TouchControls(game.input);
      document.querySelectorAll('.btn').forEach((btn) => {
        btn.textContent = touchLabel(btn.textContent || '').trim();
      });
    }
    this.bindEvents();
    this.bindAuthLifecycle();
    this.renderTitleUI();
  }

  private bindAuthLifecycle() {
    subscribeToAuth(async (user) => {
      this.currentUser = user;
      if (user) {
        this.hideAuthAlert();
        await this.game.career.loadForSignedInUser(user.uid, user.displayName);
        this.renderTitleUI();
        if (!this.profileModal.classList.contains('hidden')) this.renderProfileModal();
        if (!this.leaderboardModal.classList.contains('hidden')) void this.renderLeaderboardModal();
      } else {
        this.game.career.onSignOut();
        this.renderTitleUI();
      }
    });
  }

  private showAuthAlert(message: string, standaloneUrl?: string) {
    this.authAlert.innerHTML = '';
    const span = document.createElement('span');
    span.textContent = message;
    this.authAlert.appendChild(span);
    if (standaloneUrl) {
      const link = document.createElement('a');
      link.href = standaloneUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open in Browser to Sign In';
      this.authAlert.appendChild(link);
    }
    this.authAlert.classList.remove('hidden');
  }

  private hideAuthAlert() {
    this.authAlert.classList.add('hidden');
    this.authAlert.innerHTML = '';
  }

  private async triggerGoogleSignIn(onSuccess?: () => Promise<void> | void) {
    const res = await signInWithGoogle();
    if (res.user) {
      this.hideAuthAlert();
      await this.game.career.loadForSignedInUser(res.user.uid, res.user.displayName);
      this.renderTitleUI();
      if (onSuccess) await onSuccess();
    } else if (res.error) {
      this.showAuthAlert(
        res.needsStandaloneBrowser
          ? 'Pop-up sign-in was blocked or opened in an embedded preview.'
          : res.error,
        res.needsStandaloneBrowser ? res.standaloneUrl || getStandaloneUrl() : undefined
      );
    }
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
      Math.min(
        1,
        (t.speedMph - 108) / 72 +
          (t.nitroActive ? 0.55 : 0) +
          (t.starFrenzyActive ? 0.45 : 0) +
          (t.drafting ? 0.25 : 0)
      )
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
      const angle = seed % (Math.PI * 2);
      const jitter = (Math.sin(seed * 7.13) + 1) * 0.5;
      const innerR = maxR * (0.56 + jitter * 0.18 - (t.nitroActive ? 0.06 : 0));
      const len = maxR * (0.14 + intensity * 0.22 + jitter * 0.08);
      const outerR = innerR + len;

      const x0 = cx + Math.cos(angle) * innerR;
      const y0 = cy + Math.sin(angle) * innerR * 0.72;
      const x1 = cx + Math.cos(angle) * outerR;
      const y1 = cy + Math.sin(angle) * outerR * 0.72;

      const alpha = (0.1 + intensity * 0.34) * (0.45 + jitter * 0.55);
      ctx.strokeStyle = t.starFrenzyActive
        ? `rgba(253, 224, 71, ${alpha})`
        : t.nitroActive
          ? i % 3 === 0
            ? `rgba(0, 229, 255, ${alpha})`
            : `rgba(255, 255, 255, ${alpha * 0.9})`
          : t.drafting
            ? `rgba(255, 213, 79, ${alpha})`
            : `rgba(255, 255, 255, ${alpha * 0.75})`;
      ctx.lineWidth = t.nitroActive || t.starFrenzyActive ? 1.8 + jitter * 1.6 : 1.1 + jitter * 1.1;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  private isModalOpen(): boolean {
    return (
      !this.profileModal.classList.contains('hidden') ||
      !this.leaderboardModal.classList.contains('hidden')
    );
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
        this.setGarageToast(isTouchDevice ? 'TAP RESET SAVE AGAIN TO CONFIRM' : 'CLICK RESET SAVE AGAIN TO CONFIRM');
      } else {
        this.resetArmed = false;
        this.game.resetCareer();
        this.setGarageToast('CAREER RESET TO $600');
        this.renderGarageUI();
      }
    });

    // Google Sign-In / Profile / Leaderboard triggers
    document.getElementById('btn-google-auth')?.addEventListener('click', () => {
      if (this.currentUser) {
        this.openProfileModal();
      } else {
        void this.triggerGoogleSignIn();
      }
    });
    document.getElementById('btn-open-profile')?.addEventListener('click', () => this.openProfileModal());
    document.getElementById('btn-close-profile')?.addEventListener('click', () => {
      this.profileModal.classList.add('hidden');
    });
    document.getElementById('btn-save-profile')?.addEventListener('click', async () => {
      const input = document.getElementById('input-racer-tag') as HTMLInputElement;
      const msg = document.getElementById('profile-status-msg')!;
      const tag = sanitizeRacerTag(input.value);
      input.value = tag;

      // Deferred sign-in on save: prompt Google Sign-In first when unauthenticated!
      if (hasOnlineServices && !auth.currentUser) {
        msg.textContent = 'Signing in with Google to save profile...';
        await this.triggerGoogleSignIn(async () => {
          const ok = await this.game.career.updateProfileIdentity(tag, this.selectedAvatarDraft);
          msg.textContent = ok ? '✓ Profile saved & synced!' : 'Save failed — check connection.';
          this.renderTitleUI();
          this.renderProfileModal();
        });
        return;
      }

      msg.textContent = 'Saving...';
      const ok = await this.game.career.updateProfileIdentity(tag, this.selectedAvatarDraft);
      msg.textContent = ok ? '✓ Profile saved!' : `Error: ${this.game.career.lastSyncError || 'Could not save'}`;
      this.renderTitleUI();
      this.renderProfileModal();
    });
    document.getElementById('btn-profile-signout')?.addEventListener('click', async () => {
      await signOutUser();
      this.profileModal.classList.add('hidden');
      this.renderTitleUI();
    });

    document.getElementById('btn-open-leaderboard')?.addEventListener('click', () => {
      void this.openLeaderboardModal();
    });
    document.getElementById('btn-end-leaderboard')?.addEventListener('click', () => {
      void this.openLeaderboardModal();
    });
    document.getElementById('btn-close-leaderboard')?.addEventListener('click', () => {
      this.leaderboardModal.classList.add('hidden');
    });
    document.querySelectorAll('.lb-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = (btn as HTMLElement).dataset.tab as 'totalPoints' | 'bestRunScore' | 'stage';
        this.activeLbTab = tab;
        document.querySelectorAll('.lb-tab').forEach((b) => b.classList.toggle('active', b === btn));
        void this.renderLeaderboardModal();
      });
    });

    document.getElementById('btn-end-signin')?.addEventListener('click', () => {
      void this.triggerGoogleSignIn(async () => {
        const stageId = STAGES[this.game.selectedStageIndex]?.id;
        await this.game.career.syncToCloud(stageId);
        document.getElementById('end-auth-cta')?.classList.add('hidden');
        this.showCallout('PROFILE & SCORE SAVED!', 'green');
      });
    });

    document.getElementById('btn-mute')?.addEventListener('click', () => {
      const muted = this.game.toggleMute();
      const btn = document.getElementById('btn-mute')!;
      btn.textContent = muted ? 'MUTE' : 'SFX';
      btn.classList.toggle('muted', muted);
    });

    document.getElementById('btn-touch-pause')?.addEventListener('click', () => this.game.pauseRace());
    document.getElementById('btn-touch-camera')?.addEventListener('click', () => this.game.cycleCamera());
    document.getElementById('btn-resume')?.addEventListener('click', () => this.game.resumeRace());
    document.getElementById('btn-restart-pause')?.addEventListener('click', () => this.game.startRace());
    document.getElementById('btn-title-pause')?.addEventListener('click', () => this.game.returnToTitle());
    document.getElementById('btn-race-again')?.addEventListener('click', () => this.game.startRace());
    document.getElementById('btn-end-garage')?.addEventListener('click', () => {
      this.game.openGarage();
      this.renderGarageUI();
    });
    document.getElementById('btn-end-stages')?.addEventListener('click', () => this.game.returnToTitle());

    // Keyboard shortcuts for Title & 3D Garage menus (paused when a text input or modal is open!)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isModalOpen()) {
        this.profileModal.classList.add('hidden');
        this.leaderboardModal.classList.add('hidden');
        return;
      }
      if (this.isModalOpen()) return;
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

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
        } else if (e.key.toLowerCase() === 'l') {
          void this.openLeaderboardModal();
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

  private openProfileModal() {
    this.selectedAvatarDraft = this.game.career.data.avatarId || 'flame';
    this.profileModal.classList.remove('hidden');
    this.renderProfileModal();
  }

  private renderProfileModal() {
    const c = this.game.career.data;
    const lvl = this.game.career.getLevelInfo();
    const av = AVATAR_OPTIONS.find((a) => a.id === this.selectedAvatarDraft) || AVATAR_OPTIONS[0];

    const bigAv = document.getElementById('profile-big-avatar')!;
    bigAv.textContent = av.icon;
    bigAv.style.background = av.bg;

    document.getElementById('profile-title-text')!.textContent = lvl.title;
    document.getElementById('profile-lvl-badge')!.textContent = `LEVEL ${lvl.level}`;
    document.getElementById('profile-xp-text')!.textContent = `${c.xp.toLocaleString()} XP`;
    (document.getElementById('profile-xp-bar') as HTMLElement).style.width = `${lvl.progressPct}%`;

    const input = document.getElementById('input-racer-tag') as HTMLInputElement;
    if (document.activeElement !== input) input.value = c.racerTag;

    const avGrid = document.getElementById('profile-avatar-grid')!;
    avGrid.innerHTML = '';
    AVATAR_OPTIONS.forEach((opt) => {
      const btn = document.createElement('button');
      btn.className = `avatar-choice ${opt.id === this.selectedAvatarDraft ? 'active' : ''}`;
      btn.style.background = opt.bg;
      btn.title = opt.label;
      btn.textContent = opt.icon;
      btn.addEventListener('click', () => {
        this.selectedAvatarDraft = opt.id;
        this.renderProfileModal();
      });
      avGrid.appendChild(btn);
    });

    const statsEl = document.getElementById('profile-career-stats')!;
    statsEl.innerHTML = `
      <div class="mini-stat-card"><span>ALL-TIME POINTS</span><strong>${c.totalPoints.toLocaleString()}</strong></div>
      <div class="mini-stat-card"><span>BEST SINGLE RUN</span><strong>${c.bestRunScore.toLocaleString()}</strong></div>
      <div class="mini-stat-card"><span>TOTAL STARS</span><strong>★ ${this.game.career.getTotalStars()} / ${STAGES.length * 3}</strong></div>
      <div class="mini-stat-card"><span>1ST PLACE WINS</span><strong>${c.totalWins}</strong></div>
      <div class="mini-stat-card"><span>NEAR MISSES</span><strong>${c.totalNearMisses}</strong></div>
      <div class="mini-stat-card"><span>TOP SPEED</span><strong>${c.topSpeedMph} MPH</strong></div>
    `;

    const saveBtn = document.getElementById('btn-save-profile')!;
    saveBtn.textContent = this.currentUser || !hasOnlineServices ? 'SAVE PROFILE' : 'SIGN IN WITH GOOGLE & SAVE';
    document.getElementById('btn-profile-signout')!.classList.toggle('hidden', !this.currentUser);

    // Achievements grid (12 badges!)
    const unlockedCount = c.unlockedAchievements.length;
    document.getElementById('achievements-count')!.textContent = `${unlockedCount} / ${ACHIEVEMENTS.length} UNLOCKED`;
    const listEl = document.getElementById('achievements-list')!;
    listEl.innerHTML = '';
    ACHIEVEMENTS.forEach((a) => {
      const unlocked = c.unlockedAchievements.includes(a.id);
      const card = document.createElement('div');
      card.className = `ach-card ${unlocked ? 'unlocked' : ''}`;
      card.innerHTML = `
        <div class="ach-icon">${a.icon}</div>
        <div class="ach-meta">
          <strong>${unlocked ? '✓ ' : ''}${a.name}</strong>
          <p>${a.description}</p>
          <span class="ach-reward">+$${a.rewardCash} • +${a.rewardXp} XP</span>
        </div>
      `;
      listEl.appendChild(card);
    });
  }

  private async openLeaderboardModal() {
    this.leaderboardModal.classList.remove('hidden');
    await this.renderLeaderboardModal();
  }

  private async renderLeaderboardModal() {
    const picker = document.getElementById('lb-stage-picker')!;
    const body = document.getElementById('lb-body')!;

    if (this.activeLbTab === 'stage') {
      picker.classList.remove('hidden');
      picker.innerHTML = '';
      STAGES.forEach((st) => {
        const pill = document.createElement('button');
        pill.className = `lb-stage-pill ${st.id === this.activeLbStageId ? 'active' : ''}`;
        pill.textContent = st.name;
        pill.addEventListener('click', () => {
          this.activeLbStageId = st.id;
          void this.renderLeaderboardModal();
        });
        picker.appendChild(pill);
      });
    } else {
      picker.classList.add('hidden');
    }

    // Never fire unauthenticated Firestore reads on public load!
    if (!auth.currentUser) {
      body.innerHTML = `
        <div class="lb-empty">
          <p>Sign in with your Google account to view worldwide rankings and post your personal bests to the Global Leaderboard.</p>
          <button id="btn-lb-signin" class="btn btn-google">SIGN IN WITH GOOGLE</button>
        </div>
      `;
      document.getElementById('btn-lb-signin')?.addEventListener('click', () => {
        void this.triggerGoogleSignIn(() => this.renderLeaderboardModal());
      });
      return;
    }

    body.innerHTML = `<div class="lb-empty"><p>Loading worldwide rankings...</p></div>`;

    try {
      const myUid = auth.currentUser.uid;
      if (this.activeLbTab === 'stage') {
        const rows = await fetchStageLeaderboard(this.activeLbStageId);
        if (rows.length === 0) {
          body.innerHTML = `<div class="lb-empty"><p>No records posted on this stage yet — finish a race to claim #1!</p></div>`;
          return;
        }
        body.innerHTML = `
          <table class="lb-table">
            <thead>
              <tr><th>#</th><th>RACER</th><th>BIKE</th><th>STARS</th><th>BEST SCORE</th><th>TIME</th></tr>
            </thead>
            <tbody>
              ${rows
                .map((r, i) => {
                  const av = AVATAR_OPTIONS.find((a) => a.id === r.avatarId) || AVATAR_OPTIONS[0];
                  const starsStr = '★'.repeat(r.stars) + '☆'.repeat(Math.max(0, 3 - r.stars));
                  return `
                    <tr class="${r.ownerId === myUid ? 'me' : ''}">
                      <td><strong>#${i + 1}</strong></td>
                      <td>
                        <div class="lb-racer">
                          <span class="avatar-dot" style="background:${av.bg}">${av.icon}</span>
                          <div><strong>${this.escapeHtml(r.racerTag)}</strong><small>GRADE ${r.grade}</small></div>
                        </div>
                      </td>
                      <td>${this.escapeHtml(r.bikeName)}</td>
                      <td class="stage-stars">${starsStr}</td>
                      <td><strong>${r.bestScore.toLocaleString()}</strong></td>
                      <td>${this.formatTime(r.bestTime)}</td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `;
      } else {
        const rows = await fetchGlobalLeaderboard(this.activeLbTab);
        if (rows.length === 0) {
          body.innerHTML = `<div class="lb-empty"><p>No racers on the leaderboard yet — complete a race to take #1!</p></div>`;
          return;
        }
        body.innerHTML = `
          <table class="lb-table">
            <thead>
              <tr><th>#</th><th>RACER</th><th>BIKE</th><th>STARS</th><th>BADGES</th><th>${
                this.activeLbTab === 'totalPoints' ? 'ALL-TIME PTS' : 'BEST RUN'
              }</th></tr>
            </thead>
            <tbody>
              ${rows
                .map((r, i) => {
                  const av = AVATAR_OPTIONS.find((a) => a.id === r.avatarId) || AVATAR_OPTIONS[0];
                  const metric = this.activeLbTab === 'totalPoints' ? r.totalPoints : r.bestRunScore;
                  return `
                    <tr class="${r.ownerId === myUid ? 'me' : ''}">
                      <td><strong>#${i + 1}</strong></td>
                      <td>
                        <div class="lb-racer">
                          <span class="avatar-dot" style="background:${av.bg}">${av.icon}</span>
                          <div><strong>${this.escapeHtml(r.racerTag)}</strong><small>LVL ${r.level} • ${this.escapeHtml(r.title)}</small></div>
                        </div>
                      </td>
                      <td>${this.escapeHtml(r.bikeName)}</td>
                      <td class="stage-stars">★ ${r.totalStars}</td>
                      <td>🏅 ${r.achievementCount}/${ACHIEVEMENTS.length}</td>
                      <td><strong>${metric.toLocaleString()}</strong></td>
                    </tr>
                  `;
                })
                .join('')}
            </tbody>
          </table>
        `;
      }
    } catch (err) {
      body.innerHTML = `<div class="lb-empty"><p>Could not load rankings right now. Please try again in a moment.</p></div>`;
      console.error(err);
    }
  }

  private escapeHtml(str: string): string {
    return str.replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m] || m));
  }

  public onModeChanged(mode: GameMode) {
    this.titleScreen.classList.toggle('hidden', mode !== 'TITLE');
    this.garageScreen.classList.toggle('hidden', mode !== 'GARAGE');
    const inRace =
      mode === 'COUNTDOWN' ||
      mode === 'RACING' ||
      mode === 'PAUSED' ||
      mode === 'FINISHED' ||
      mode === 'BUSTED' ||
      mode === 'WRECKED';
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
    while (this.calloutLayer.children.length >= 3) {
      this.calloutLayer.firstElementChild?.remove();
    }
    this.calloutLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 1180);
  }

  private setGarageToast(msg: string) {
    const el = document.getElementById('garage-toast');
    if (el) el.textContent = msg;
  }

  public renderTitleUI() {
    const career = this.game.career.data;
    const equipped = this.game.career.getEquippedBike();
    const lvl = this.game.career.getLevelInfo();
    const av = AVATAR_OPTIONS.find((a) => a.id === career.avatarId) || AVATAR_OPTIONS[0];
    const totalStars = this.game.career.getTotalStars();

    const avEl = document.getElementById('title-avatar')!;
    avEl.textContent = av.icon;
    avEl.style.background = av.bg;
    document.getElementById('title-racer-tag')!.textContent = career.racerTag;
    document.getElementById('title-level-label')!.textContent = `LVL ${lvl.level} • ${lvl.title}`;
    document.getElementById('title-cash')!.textContent = `$${career.cash.toLocaleString()}`;
    document.getElementById('title-stars')!.textContent = `★ ${totalStars}/${STAGES.length * 3}`;
    document.getElementById('title-bike')!.textContent = equipped.name;

    const authBtn = document.getElementById('btn-google-auth')!;
    if (this.currentUser) {
      authBtn.textContent = `✓ ${career.racerTag}`;
      authBtn.classList.add('signed-in');
    } else {
      authBtn.textContent = 'SIGN IN WITH GOOGLE';
      authBtn.classList.remove('signed-in');
    }

    const cardsEl = document.getElementById('stage-cards')!;
    cardsEl.innerHTML = '';
    STAGES.forEach((stage, idx) => {
      const rec = career.records[stage.id];
      const stars = rec?.stars || 0;
      const starStr = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : stage.timeOfDay;
      const card = document.createElement('button');
      card.className = `stage-card ${idx === this.game.selectedStageIndex ? 'active' : ''}`;
      card.innerHTML = `
        <div class="stage-swatch" style="background:linear-gradient(90deg, ${stage.palette.skyTop}, ${stage.palette.skyHorizon}, ${stage.palette.curbPrimary})"></div>
        <div class="lvl"><span>LVL ${stage.level}</span><span>$${stage.firstPlacePrize.toLocaleString()}</span></div>
        <div class="sname">${stage.name}</div>
        <div class="smeta ${stars > 0 ? 'stage-stars' : ''}">${starStr}</div>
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
          rec
            ? `BEST: #${rec.bestRank} • ${(rec.bestScore || 0).toLocaleString()} PTS (${rec.grade || 'B'})`
            : 'FINISH TOP 3 & CHAIN COMBOS FOR 3 STARS'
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

    document.getElementById('garage-nitro-val')!.textContent = touchLabel(`${'●'.repeat(spec.nitroCharges)} (${spec.nitroCharges}x SHIFT)`);
    document.getElementById('garage-fines')!.textContent = `REPAIR: $${spec.repairCost} • BAIL: $${spec.bailCost}`;

    const actionBtn = document.getElementById('btn-garage-action') as HTMLButtonElement;
    if (equipped) {
      actionBtn.textContent = '★ CURRENTLY EQUIPPED';
      actionBtn.className = 'btn btn-secondary btn-block';
    } else if (owned) {
      actionBtn.textContent = touchLabel('EQUIP SUPERBIKE (ENTER)');
      actionBtn.className = 'btn btn-accent btn-block';
    } else if (canAfford) {
      actionBtn.textContent = touchLabel(`BUY & EQUIP FOR $${spec.price.toLocaleString()} (ENTER)`);
      actionBtn.className = 'btn btn-primary btn-block';
    } else {
      actionBtn.textContent = `NEED $${(spec.price - career.cash).toLocaleString()} MORE CASH`;
      actionBtn.className = 'btn btn-ghost btn-block';
    }
  }

  public updateHUD(t: HUDTelemetry) {
    // High-Speed Radial Motion Streaks & Combat Hit/KO Screen Vignette
    this.renderSpeedLines(t);
    this.touch?.update(t);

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

    // Live Arcade Score, Combo Multiplier & Counters
    document.getElementById('hud-score')!.textContent = t.score.toLocaleString();
    document.getElementById('hud-combo-mult')!.textContent = `x${t.combo}`;
    document.getElementById('hud-combo-label')!.textContent = t.comboLabel || (t.combo > 1 ? 'COMBO!' : 'CHAIN');
    (document.getElementById('hud-combo-fill') as HTMLElement).style.width = `${Math.round(t.comboTimerPct * 100)}%`;
    document.getElementById('hud-combo-box')!.classList.toggle('hot', t.combo >= 3);
    document.getElementById('hud-coins')!.textContent = `${t.coinsCollected}`;
    document.getElementById('hud-nearmiss')!.textContent = `${t.nearMisses}`;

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
    document.getElementById('hud-nitro-pips')!.textContent = `NOS ${nosDots} ${Math.round(t.boostPct * 100)}%`;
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
    document.getElementById('star-badge')?.classList.toggle('hidden', !t.starFrenzyActive);
    document.getElementById('shield-badge')?.classList.toggle('hidden', !t.shieldActive || t.starFrenzyActive);
    document.getElementById('draft-badge')!.classList.toggle('hidden', !t.drafting || t.policeChasing || t.starFrenzyActive);
    document
      .getElementById('wheelie-badge')
      ?.classList.toggle('hidden', !t.wheelieActive || t.policeChasing || t.drafting || t.starFrenzyActive);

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
    const starsBox = document.getElementById('end-stars-grade')!;

    if (t.payout) {
      const starsStr = '★'.repeat(t.payout.stars) + '☆'.repeat(3 - t.payout.stars);
      starsBox.innerHTML = `<span class="end-stars">${starsStr}</span><span class="end-grade">${t.payout.grade}</span>`;
    } else {
      starsBox.innerHTML = '';
    }

    if (t.mode === 'BUSTED') {
      heading.textContent = 'BUSTED!';
      heading.style.color = '#ff4d4f';
      sub.textContent = "The highway patrol arrested you after a wipeout!";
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

    // Newly Unlocked Achievements banner!
    const achBox = document.getElementById('end-achievements')!;
    if (t.payout && t.payout.newlyUnlockedAchievements.length > 0) {
      achBox.classList.remove('hidden');
      achBox.innerHTML = t.payout.newlyUnlockedAchievements
        .map((id) => {
          const def = ACHIEVEMENTS.find((a) => a.id === id);
          return def ? `<div>🏅 ACHIEVEMENT UNLOCKED: ${def.icon} ${def.name} (+$${def.rewardCash} • +${def.rewardXp} XP)</div>` : '';
        })
        .join('');
    } else {
      achBox.classList.add('hidden');
      achBox.innerHTML = '';
    }

    document.getElementById('end-stats')!.innerHTML = `
      <div class="ledger-row"><span>STAGE</span><strong>${t.stage.name}</strong></div>
      <div class="ledger-row"><span>POSITION</span><strong class="${t.rank <= 3 ? 'gold' : ''}">${t.rank} / ${t.totalRacers}</strong></div>
      <div class="ledger-row"><span>ARCADE SCORE</span><strong class="gold">${(t.payout?.runScore ?? t.score).toLocaleString()} PTS</strong></div>
      <div class="ledger-row"><span>COMBO / COINS / NEAR MISS</span><strong>x${t.payout?.maxCombo ?? 1} • 🪙${t.payout?.coinsCollected ?? 0} • 💨${t.payout?.nearMisses ?? 0}</strong></div>
      <div class="ledger-row"><span>TIME / TOP SPEED</span><strong>${this.formatTime(t.raceTime)} • ${t.topSpeedMph} MPH</strong></div>
    `;

    const payEl = document.getElementById('end-payout')!;
    if (t.payout) {
      const p = t.payout;
      const lines: string[] = [];
      if (p.racePrize > 0) {
        lines.push(`<div class="ledger-row"><span>RACE PRIZE PURSE</span><strong class="pos">+$${p.racePrize.toLocaleString()}</strong></div>`);
      }
      if (p.scoreBonusCash > 0) {
        lines.push(`<div class="ledger-row"><span>ARCADE SCORE BONUS</span><strong class="pos">+$${p.scoreBonusCash.toLocaleString()}</strong></div>`);
      }
      if (p.knockdownBonus > 0) {
        lines.push(`<div class="ledger-row"><span>KNOCKDOWN BONUS</span><strong class="pos">+$${p.knockdownBonus.toLocaleString()}</strong></div>`);
      }
      if (p.achievementCash > 0) {
        lines.push(`<div class="ledger-row"><span>ACHIEVEMENT REWARDS</span><strong class="pos">+$${p.achievementCash.toLocaleString()}</strong></div>`);
      }
      if (p.fineLabel) {
        lines.push(`<div class="ledger-row"><span>${p.fineLabel}</span><strong class="neg">${p.fineAmount > 0 ? `-$${p.fineAmount.toLocaleString()}` : '$0'}</strong></div>`);
      }
      lines.push(`<div class="ledger-row"><span>XP EARNED</span><strong class="pos">+${p.xpEarned.toLocaleString()} XP</strong></div>`);
      lines.push(`<div class="ledger-row"><span>TOTAL CAREER CASH</span><strong class="gold">$${p.newCash.toLocaleString()}</strong></div>`);
      payEl.innerHTML = lines.join('');
    } else {
      payEl.innerHTML = '';
    }

    document.getElementById('end-auth-cta')?.classList.toggle('hidden', Boolean(auth.currentUser) || !hasOnlineServices);
  }

  private formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const d = Math.floor((sec * 10) % 10);
    return `${m}:${s < 10 ? '0' : ''}${s}.${d}`;
  }
}
