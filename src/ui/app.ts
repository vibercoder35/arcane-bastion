import { AudioEngine, type SfxName } from '../game/audio';
import {
  ASCENSION_MAX,
  ASCENSION_PERK_BY_ID,
  ASCENSION_PERK_EVERY,
  ASCENSION_PERKS,
  ascensionCost,
  ascensionPerkOffers,
  ascensionPerkSlots,
  ascensionUnlocked,
  ascensionValueText,
  pendingAscensionPerks,
  type AscensionPerkDef,
} from '../game/ascension';
import {
  BASTION_STYLES,
  BASTION_STYLE_IDS,
  DEFAULT_BASTION_STYLE,
  bastionStyleDef,
  isBastionStyleId,
} from '../game/data/bastion-styles';
import {
  ALL_BOSS_KEYS,
  CODEX_RULE_IDS,
  CODEX_SPELL_IDS,
  FOE_IDS,
  bossKey,
  codexCounts,
  recordBoss,
  recordFoe,
  recordRule,
  recordSpell,
} from '../game/codex';
import { ENEMIES } from '../game/data/enemies';
import { OATHS, OATH_IDS, isOathId, rollOaths } from '../game/data/oaths';
import { STAGE_RULES, THREAT_RULES, ruleStacks, threatRulesFor } from '../game/data/rules';
import {
  MAX_EQUIPPED_SPELLS,
  SPELLS,
  SPELL_IDS,
  isSpellEvolved,
  spellEvolutionName,
} from '../game/data/spells';
import { STAGES } from '../game/data/stages';
import {
  UPGRADE_COST_GROWTH,
  WORKSHOP_UPGRADES,
  maxAffordableLevels,
  workshopCost,
} from '../game/data/workshop';
import { addEndlessBest, runRules } from '../game/endless';
import { draftEvolutionHint } from '../game/draft';
import { affordableUpgrade, nextGoal } from '../game/goals';
import {
  createRun,
  forfeitRun,
  getBoss,
  pickDraft,
  rerollDraft,
  selectPriorityTarget,
  stepGame,
  updateWorldHeight,
} from '../game/engine';
import { meterRows, totalDamage } from '../game/damage-meter';
import type { DefeatReview } from '../game/defeat-review';
import { threatDmgMult, threatHpMult, threatShardMult } from '../game/formulas';
import {
  addHistoryEntry,
  careerShareText,
  careerStats,
  historyEntryFromRun,
  historyEntryTitle,
  historyShareText,
  shareOrCopyText,
  type ShareOutcome,
} from '../game/history';
import { spellInfoFor } from '../game/spell-info';
import {
  clearRunFromStorage,
  loadRunFromStorage,
  saveRunToStorage,
  type RunSnapshot,
} from '../game/run-save';
import {
  exportSave,
  importSaveFromJson,
  isEndlessUnlocked,
  loadSave,
  maxSelectableThreat,
  persistSave,
  threatRoman,
} from '../game/save';
import type {
  AscensionPerkId,
  BastionStyleId,
  DraftCard,
  GameState,
  MetaUpgradeId,
  OathId,
  Rarity,
  RunCardSnapshot,
  RunHistoryEntry,
  SaveData,
  SimEvent,
  SpellId,
  StageConfig,
  StageRuleId,
  WorkshopDef,
} from '../game/types';
import { THREAT_STEPS, WAVES_PER_STAGE } from '../game/types';
import { rgba } from '../render/draw';
import { Renderer } from '../render/renderer';
import { paintCodexArt } from './codex-art';
import { icon } from './icons';
import { renderShareCardPng, shareCardFile, type ShareCardData } from './share-card';

type ScreenName = 'menu' | 'workshop' | 'records' | 'settings' | 'codex' | 'game';
type ModalKind =
  | 'pause'
  | 'draft'
  | 'summary'
  | 'setupOath'
  | 'setupSpell'
  | 'howto'
  | 'installHelp'
  | 'stages'
  | 'ruleSheet'
  | 'threatSheet'
  | 'spellInfo'
  | 'ascensionPerk'
  | 'saveLoad'
  | 'runDetail'
  | null;
type CodexTab = 'foes' | 'rules' | 'bosses' | 'spells';
type ToastTone = 'info' | 'success' | 'warn';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

interface RunSetup {
  oaths: OathId[];
  stage: number;
  threat: number;
  oath: OathId | null;
  endless: boolean;
  /** Where the setup opened from: the menu, or a run summary (Cancel returns there). */
  from: 'menu' | 'summary';
}

const STEP = 1 / 60;
const TIPS_KEY = 'arcane-bastion-tips-v1';
const RARITY_COLOR: Record<Rarity, string> = {
  common: '#c9d6f7',
  rare: '#b9a7ff',
  epic: '#ffd166',
};
const UPGRADE_TINT: Record<MetaUpgradeId, string> = {
  masonry: '#8fb8ff',
  mastery: '#ff9d52',
  quickening: '#b9a7ff',
  greed: '#ffd166',
  attunement: '#8ef7ff',
  focus: '#ffb3e6',
  heirloom: '#ffd166',
  veteran: '#9be7a0',
  foresight: '#c2a8ff',
  thorns: '#ff8a8a',
};
const SPELL_SFX: Record<SpellId, SfxName> = {
  arcaneBolt: 'bolt',
  fireball: 'fireball',
  frostNova: 'nova',
  chainLightning: 'lightning',
  dawnAegis: 'aegis',
  runicSigil: 'sigil',
  voidLance: 'lance',
  runicSentry: 'sentry',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function formatNumber(value: number): string {
  return Math.round(value).toLocaleString('en-US');
}

/** "1 win" / "2 wins": keeps counts readable in every summary line. */
function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function formatMult(value: number): string {
  if (Number.isInteger(value)) return value.toFixed(1);
  return value.toFixed(2).replace(/0$/, '');
}

function formatTime(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Compact number for stat sheets: whole numbers above 100, one or two decimals below. */
function formatStat(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 100) return formatNumber(value);
  if (abs >= 10) return (Math.round(value * 10) / 10).toFixed(1).replace(/\.0$/, '');
  return String(Math.round(value * 100) / 100);
}

function setText(el: HTMLElement | null, text: string): void {
  if (el && el.textContent !== text) el.textContent = text;
}

function detectIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const ios = /iphone|ipad|ipod/i.test(ua);
  const ipadOs = navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1;
  return ios || ipadOs;
}

function detectStandalone(): boolean {
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
  } catch {
    // Ignore matchMedia errors.
  }
  return (navigator as unknown as { standalone?: boolean }).standalone === true;
}

function loadTips(): Set<string> {
  try {
    const raw = localStorage.getItem(TIPS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function persistTips(tips: Set<string>): void {
  try {
    localStorage.setItem(TIPS_KEY, JSON.stringify([...tips]));
  } catch {
    // Ignore storage errors.
  }
}

export class App {
  private root: HTMLElement;
  private device!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private screenRoot!: HTMLElement;
  private hudEl!: HTMLElement;
  private modalRoot!: HTMLElement;
  private toastRoot!: HTMLElement;
  private renderer: Renderer;
  private audio: AudioEngine;

  // HUD element cache.
  private hudTopEl!: HTMLElement;
  private hudStage!: HTMLElement;
  private hudKills!: HTMLElement;
  private hudLevel!: HTMLElement;
  private xpFill!: HTMLElement;
  private xpTrack!: HTMLElement;
  private wallFill!: HTMLElement;
  private wallNumbers!: HTMLElement;
  private wallTrack!: HTMLElement;
  private wallBox!: HTMLElement;
  private bossBar!: HTMLElement;
  private bossName!: HTMLElement;
  private bossValue!: HTMLElement;
  private bossFill!: HTMLElement;
  private spellBar!: HTMLElement;
  private tapHint!: HTMLElement;
  private meterPanel!: HTMLElement;
  private meterToggle!: HTMLButtonElement;
  private spellSlots: Array<{ orb: HTMLElement; levelEl: HTMLElement }> = [];
  private spellSignature = '';

  // Damage meter (per run, collapsed by default).
  private meterOpen = false;
  private meterSummaryKey = '';
  private lastMeterAt = 0;

  // Spell stats sheet target and Ascension perk choice offers.
  private infoSpell: SpellId | null = null;
  private perkOffers: AscensionPerkDef[] = [];
  private lastBatteryFrame = 0;

  private save: SaveData;
  private screen: ScreenName = 'menu';
  private sim: GameState | null = null;
  private modal: ModalKind = null;
  private paused = false;
  private pauseReason: 'manual' | 'auto' = 'manual';
  private speed: 1 | 2 = 1;
  private resultShown = false;
  private unlockNotice: number | null = null;
  private threatUnlockNotice: number | null = null;
  private endlessNewBest = false;
  private hintDismissed = false;
  private infoRule: StageRuleId | null = null;
  private infoStacks = 1;
  private codexTab: CodexTab = 'foes';
  /** History index shown in the run detail modal, or null. */
  private detailIndex: number | null = null;
  /** Element that had focus before the current dialog opened; focus returns there on close. */
  private modalOpener: HTMLElement | null = null;

  private runSnapshot: RunSnapshot | null = null;
  private setup: RunSetup | null = null;
  private seenTips: Set<string>;
  private isIos: boolean;
  private standalone: boolean;

  private updateApply: (() => void) | null = null;

  private deferredPrompt: BeforeInstallPromptEvent | null = null;
  private ambientTime = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.save = loadSave();
    this.audio = new AudioEngine(this.save.muted, this.save.music);
    this.runSnapshot = loadRunFromStorage();
    this.seenTips = loadTips();
    this.isIos = detectIos();
    this.standalone = detectStandalone();

    this.root.innerHTML = this.shellTemplate();
    this.device = this.root.querySelector<HTMLElement>('#device')!;
    this.canvas = this.root.querySelector<HTMLCanvasElement>('#game-canvas')!;
    this.screenRoot = this.root.querySelector<HTMLElement>('#screen-root')!;
    this.hudEl = this.root.querySelector<HTMLElement>('#hud')!;
    this.modalRoot = this.root.querySelector<HTMLElement>('#modal-root')!;
    this.toastRoot = this.root.querySelector<HTMLElement>('#toast-root')!;

    this.cacheHudElements();
    this.renderer = new Renderer(this.canvas, this.save.selectedStage);
    this.renderer.setBastionStyle(this.save.bastionStyle);
    this.applyTheme(this.save.selectedStage);
    this.applyDisplaySettings();
    this.bindEvents();
    this.showScreen('menu');
    this.updateMuteUi();
  }

  start(): void {
    this.lastFrame = performance.now();
    requestAnimationFrame(this.frame);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.device);
    }
    window.addEventListener('resize', this.handleResize, { passive: true });
    // Ask the browser to keep the save and run data unless storage is low.
    try {
      void navigator.storage?.persist?.().catch(() => undefined);
    } catch {
      // Storage API not available.
    }
  }

  /* ------------------------------------------------------------------ */
  /* Shell + cached elements                                             */
  /* ------------------------------------------------------------------ */

  private shellTemplate(): string {
    return `
      <div class="ambient" aria-hidden="true">
        <div class="ambient-glow ambient-glow-a"></div>
        <div class="ambient-glow ambient-glow-b"></div>
        <div class="ambient-rings"></div>
        <div class="ambient-stars"></div>
      </div>
      <main class="device" id="device">
        <canvas id="game-canvas" aria-label="Arcane Bastion battlefield"></canvas>
        <div id="screen-root"></div>
        <div id="hud" class="hud" hidden>
          <div class="hud-top">
            <div class="hud-row">
              <div class="hud-status">
                <div class="hud-stage" id="hud-stage">Stage 1 - Wave 1/10</div>
                <div class="hud-kills" aria-label="Enemies defeated">${icon('skull')}<span id="hud-kills">0</span><span class="hud-kills-label">defeated</span></div>
              </div>
              <div class="hud-controls">
                <button class="hud-btn meter-btn" id="run-meter-toggle" type="button" data-action="toggle-meter" aria-label="Show damage meter" aria-expanded="false" aria-controls="run-meter-panel" aria-pressed="false">${icon('meter')}</button>
                <button class="hud-btn speed-btn" id="btn-speed" type="button" data-action="toggle-speed" aria-label="Toggle game speed" aria-pressed="false"><span id="speed-label">1×</span></button>
                <button class="hud-btn" id="btn-mute" type="button" data-action="toggle-mute" aria-label="Mute sound" aria-pressed="false">${icon('sound')}</button>
                <button class="hud-btn" id="btn-pause" type="button" data-action="pause" aria-label="Pause game">${icon('pause')}</button>
              </div>
            </div>
            <div class="xp-row">
              <span class="xp-level" id="hud-level">Lv 1</span>
              <div class="xp-track" id="xp-track" role="progressbar" aria-label="Experience" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="xp-fill" id="hud-xp-fill"></div></div>
            </div>
            <div class="boss-bar" id="boss-bar" hidden>
              <div class="boss-head"><span class="boss-name" id="boss-name">Boss</span><span class="boss-value" id="boss-value">100%</span></div>
              <div class="boss-track"><div class="boss-fill" id="boss-fill"></div></div>
            </div>
          </div>
          <div class="run-meter" id="run-meter-panel" role="region" aria-label="Damage and DPS meter" hidden></div>
          <div class="bottom-hud">
            <button class="hud-update-btn" id="btn-update" type="button" data-action="apply-update" hidden>${icon('restart')}<span>New version ready</span><strong>Reload</strong></button>
            <div class="wall-hud" id="wall-box">
              <div class="wall-head">
                <span class="wall-label">${icon('shield')} Bastion Wall</span>
                <span class="wall-numbers" id="wall-numbers">100 / 100</span>
              </div>
              <div class="wall-track" id="wall-track" role="progressbar" aria-label="Wall health" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><div class="wall-fill" id="wall-fill"></div></div>
            </div>
            <div class="spell-bar" id="spell-bar" aria-label="Equipped spells"></div>
          </div>
          <div class="tap-hint" id="tap-hint">${icon('info')}<span>Tap an enemy to mark it as your priority target</span></div>
        </div>
        <div id="modal-root"></div>
        <div id="toast-root" class="toast-root" aria-live="polite"></div>
      </main>`;
  }

  private cacheHudElements(): void {
    const q = <T extends HTMLElement>(sel: string): T => this.hudEl.querySelector<T>(sel)!;
    this.hudTopEl = q('.hud-top');
    this.hudStage = q('#hud-stage');
    this.hudKills = q('#hud-kills');
    this.hudLevel = q('#hud-level');
    this.xpFill = q('#hud-xp-fill');
    this.xpTrack = q('#xp-track');
    this.wallFill = q('#wall-fill');
    this.wallNumbers = q('#wall-numbers');
    this.wallTrack = q('#wall-track');
    this.wallBox = q('#wall-box');
    this.bossBar = q('#boss-bar');
    this.bossName = q('#boss-name');
    this.bossValue = q('#boss-value');
    this.bossFill = q('#boss-fill');
    this.spellBar = q('#spell-bar');
    this.tapHint = q('#tap-hint');
    this.meterPanel = q('#run-meter-panel');
    this.meterToggle = q('#run-meter-toggle');
  }

  /* ------------------------------------------------------------------ */
  /* Event wiring                                                        */
  /* ------------------------------------------------------------------ */

  private bindEvents(): void {
    window.addEventListener('pointerdown', () => this.audio.unlock(), { passive: true, capture: true });
    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('visibilitychange', this.handleVisibility);
    window.addEventListener('pagehide', this.handlePageHide);
    window.addEventListener('beforeinstallprompt', this.handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', this.handleAppInstalled);
    this.device.addEventListener('click', this.handleDeviceClick);
    this.canvas.addEventListener('pointerdown', this.handleCanvasTap);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** App update hooks, called from main.ts when the service worker sees a new build. */
  handleUpdateReady(apply: () => void): void {
    if (this.updateApply) return;
    this.updateApply = apply;
    this.syncUpdateUi();
    if (this.screen === 'game' && this.modal === null) {
      this.showToast('A new version is ready. Tap Reload to update.', 'info');
    }
  }

  handleOfflineReady(): void {
    this.showToast('Arcane Bastion is ready to play offline.', 'success');
  }

  /** Show or hide the Reload button on menu screens and in the HUD. */
  private syncUpdateUi(): void {
    const ready = this.updateApply !== null;
    const banner = this.screenRoot.querySelector<HTMLElement>('.update-banner');
    if (banner) banner.hidden = !ready;
    const hudBtn = this.hudEl.querySelector<HTMLElement>('#btn-update');
    if (hudBtn) hudBtn.hidden = !ready;
  }

  private updateBannerTemplate(): string {
    return `<button class="update-banner" type="button" data-action="apply-update" ${this.updateApply ? '' : 'hidden'}>${icon('restart')}<span>New version ready</span><strong>Reload</strong></button>`;
  }

  /** Reload with the new build. A run in progress is saved first. */
  private applyUpdate(): void {
    const apply = this.updateApply;
    if (!apply) return;
    if (
      this.screen === 'game' &&
      this.sim &&
      (this.sim.phase === 'playing' || this.sim.phase === 'levelup')
    ) {
      this.persistRunNow();
    }
    apply();
  }

  /** PWA shortcut: /?action=run opens the Oath picker on a clean menu. */
  handleShortcutRun(): void {
    if (this.screen !== 'menu') return;
    if (this.runSnapshot) {
      this.showToast('A saved run is waiting. Continue it, or start a new run.', 'info');
      return;
    }
    this.beginRunSetup();
  }

  private handleBeforeInstallPrompt = (event: Event): void => {
    event.preventDefault();
    this.deferredPrompt = event as BeforeInstallPromptEvent;
    this.updateInstallButton();
  };

  private handleAppInstalled = (): void => {
    this.deferredPrompt = null;
    this.updateInstallButton();
    this.audio.play('select');
    this.showToast('Arcane Bastion installed. It works offline.', 'success');
  };

  private updateInstallButton(): void {
    const btn = this.screenRoot.querySelector<HTMLElement>('[data-action="install"]');
    if (btn) btn.hidden = !(this.deferredPrompt !== null || (this.isIos && !this.standalone));
  }

  /**
   * World y where the visible field starts below the top HUD, both for normal
   * waves and for the taller boss-bar band. Foes spawn below these lines so
   * the HUD never hides them.
   */
  private fieldTops(worldH: number, canvasH: number): { normal: number; boss: number } {
    if (canvasH <= 0) return { normal: 0, boss: 0 };
    const wasHidden = this.bossBar.hidden;
    this.bossBar.hidden = true;
    const normalPx = this.hudTopEl.getBoundingClientRect().height + 6;
    this.bossBar.hidden = false;
    const bossPx = this.hudTopEl.getBoundingClientRect().height + 4;
    this.bossBar.hidden = wasHidden;
    const unit = worldH / canvasH;
    return { normal: normalPx * unit, boss: Math.max(normalPx, bossPx) * unit };
  }

  /** Applies the current HUD band to a fresh or resized run. */
  private applyFieldTops(worldH: number): void {
    if (!this.sim) return;
    const canvasH = this.canvas.getBoundingClientRect().height;
    const tops = this.fieldTops(worldH, canvasH);
    updateWorldHeight(this.sim, worldH, tops.normal, tops.boss);
  }

  private handleResize = (): void => {
    const h = this.renderer.resize();
    if (this.sim) this.applyFieldTops(h);
    if (this.screen === 'codex') paintCodexArt(this.screenRoot);
  };

  private handlePageHide = (): void => {
    if (this.screen === 'game' && this.sim && this.modal !== 'summary') {
      this.persistRunNow();
    }
  };

  private handleVisibility = (): void => {
    if (document.visibilityState === 'hidden') {
      if (this.screen === 'game' && this.sim && this.modal !== 'summary') {
        this.persistRunNow();
      }
      if (
        this.screen === 'game' &&
        this.sim &&
        this.sim.phase === 'playing' &&
        !this.paused &&
        this.modal === null
      ) {
        this.setPaused('auto');
      }
    } else {
      this.lastFrame = performance.now();
      this.accumulator = 0;
    }
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Tab') {
      const layer = this.modalRoot.querySelector<HTMLElement>('.modal-layer');
      if (layer) {
        this.trapModalTab(event, layer);
        return;
      }
    }
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT')) return;
    this.audio.unlock();
    const key = event.key;

    if (this.modal === 'draft') {
      if (key === '1' || key === '2' || key === '3') {
        event.preventDefault();
        this.pickCard(Number(key) - 1);
      } else if (key === 'r' || key === 'R') {
        event.preventDefault();
        this.useReroll();
      }
      return;
    }
    if (this.modal === 'pause') {
      if (key === 'Escape' || key === 'p' || key === 'P') {
        event.preventDefault();
        this.resumeFromPause();
      }
      return;
    }
    if (this.modal === 'summary') return;
    if (this.modal === 'setupOath') {
      const index = ['1', '2', '3'].indexOf(key);
      if (index >= 0) {
        event.preventDefault();
        this.pickOath(this.setup?.oaths[index]);
      } else if (key === 'Escape') {
        event.preventDefault();
        this.closeSetup();
      }
      return;
    }
    if (this.modal === 'setupSpell') {
      const index = Number(key) - 1;
      const options = this.spellOptions();
      if (Number.isInteger(index) && index >= 0 && index < options.length) {
        event.preventDefault();
        this.pickSecondSpell(options[index]);
      } else if (key === 'Escape') {
        event.preventDefault();
        this.modal = 'setupOath';
        this.renderModal();
      }
      return;
    }
    if (this.modal === 'spellInfo' || this.modal === 'ascensionPerk') {
      if (key === 'Escape') {
        event.preventDefault();
        if (this.modal === 'spellInfo') this.audio.play('click');
        this.closeModal();
      }
      return;
    }
    if (
      this.modal === 'howto' ||
      this.modal === 'installHelp' ||
      this.modal === 'stages' ||
      this.modal === 'ruleSheet' ||
      this.modal === 'threatSheet' ||
      this.modal === 'saveLoad' ||
      this.modal === 'runDetail'
    ) {
      if (key === 'Escape') {
        event.preventDefault();
        this.closeModal();
      }
      return;
    }

    if (key === 'm' || key === 'M') {
      this.toggleMute();
      return;
    }
    if (this.screen === 'game') {
      if (key === 'Escape' || key === 'p' || key === 'P') {
        event.preventDefault();
        this.setPaused('manual');
      } else if (key === 'f' || key === 'F') {
        this.toggleSpeed();
      }
    } else if (key === 'Escape' && this.screen !== 'menu') {
      this.showScreen('menu');
    }
  };

  private handleDeviceClick = (event: Event): void => {
    const target = event.target as Element | null;
    if (!target) return;
    const button = target.closest<HTMLButtonElement>('button');
    if (button?.disabled) return;
    if (button) this.audio.play('click');

    if (target.matches('[data-modal-layer]')) {
      if (this.modal === 'pause') this.resumeFromPause();
      else if (
        this.modal === 'howto' ||
        this.modal === 'installHelp' ||
        this.modal === 'stages' ||
        this.modal === 'ruleSheet' ||
        this.modal === 'threatSheet' ||
        this.modal === 'spellInfo' ||
        this.modal === 'ascensionPerk' ||
        this.modal === 'saveLoad' ||
        this.modal === 'runDetail'
      ) {
        this.closeModal();
      }
      return;
    }

    const actionEl = target.closest<HTMLElement>('[data-action]');
    if (actionEl) {
      event.preventDefault();
      this.handleAction(actionEl.dataset.action ?? '', actionEl);
      return;
    }

    const screenEl = target.closest<HTMLElement>('[data-screen]');
    if (screenEl) {
      event.preventDefault();
      const next = screenEl.dataset.screen;
      if (
        next === 'menu' ||
        next === 'workshop' ||
        next === 'records' ||
        next === 'settings' ||
        next === 'codex'
      ) {
        this.showScreen(next);
      }
    }
  };

  /** Keeps Tab and Shift+Tab inside the open dialog. */
  private trapModalTab(event: KeyboardEvent, layer: HTMLElement): void {
    const focusables = Array.from(
      layer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => {
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    if (focusables.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const inside = active !== null && layer.contains(active);
    if (event.shiftKey) {
      if (!inside || active === first) {
        event.preventDefault();
        last.focus();
      }
    } else if (!inside || active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private handleCanvasTap = (event: PointerEvent): void => {
    if (
      this.screen !== 'game' ||
      !this.sim ||
      this.paused ||
      this.modal !== null ||
      this.sim.phase !== 'playing'
    ) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = this.renderer.worldPoint(event.clientX, event.clientY);
    const changed = selectPriorityTarget(this.sim, point.x, point.y);
    this.hintDismissed = true;
    this.tapHint.classList.remove('is-visible');
    if (changed) this.audio.play('toggle');
  };

  private handleAction(action: string, el: HTMLElement): void {
    switch (action) {
      case 'apply-update':
        this.applyUpdate();
        break;
      case 'install':
        void this.installApp();
        break;
      case 'prev-stage':
        this.changeStage(-1);
        break;
      case 'next-stage':
        this.changeStage(1);
        break;
      case 'open-stages':
        this.openModal('stages');
        break;
      case 'rule-info': {
        const rule = el.dataset.rule as StageRuleId | undefined;
        if (rule && STAGE_RULES[rule]) this.openRuleSheet(rule);
        break;
      }
      case 'threat-info':
        this.openThreatSheet();
        break;
      case 'codex-tab': {
        const tab = el.dataset.tab;
        if (tab === 'foes' || tab === 'rules' || tab === 'bosses' || tab === 'spells') {
          if (this.codexTab !== tab) {
            this.codexTab = tab;
            this.renderScreen(false);
          }
        }
        break;
      }
      case 'buy-ascension':
        this.buyAscension();
        break;
      case 'open-ascension-perks':
        this.openPerkChoice();
        break;
      case 'pick-ascension-perk':
        this.pickAscensionPerk(el.dataset.perk as AscensionPerkId | undefined);
        break;
      case 'toggle-meter':
        this.toggleMeter();
        break;
      case 'spell-info':
        this.openSpellSheet(el.dataset.spell as SpellId | undefined);
        break;
      case 'share-result':
        void this.shareResultImage();
        break;
      case 'share-career':
        void this.shareText(careerShareText(this.save));
        break;
      case 'share-run': {
        const index = Number(el.dataset.index ?? -1);
        const entry = Number.isInteger(index) ? this.save.history[index] : undefined;
        if (entry) void this.shareText(historyShareText(entry));
        break;
      }
      case 'share-run-image': {
        const index = Number(el.dataset.index ?? -1);
        if (Number.isInteger(index)) void this.shareRunImage(index);
        break;
      }
      case 'open-run': {
        const index = Number(el.dataset.index ?? -1);
        if (Number.isInteger(index)) this.openRunDetail(index);
        break;
      }
      case 'toggle-music':
        this.toggleMusic();
        break;
      case 'buy-style':
        this.buyStyle(el.dataset.id);
        break;
      case 'equip-style':
        this.equipStyle(el.dataset.id);
        break;
      case 'set-text-size': {
        const value = el.dataset.value;
        if (value === 'normal' || value === 'large' || value === 'xlarge') this.setDisplayTextSize(value);
        break;
      }
      case 'toggle-display': {
        const key = el.dataset.key;
        if (
          key === 'highContrast' ||
          key === 'reduceEffects' ||
          key === 'batterySaver' ||
          key === 'shapeCues'
        ) {
          this.toggleDisplayOption(key);
        }
        break;
      }
      case 'pick-stage': {
        if (this.modal !== 'stages') break;
        const index = Number(el.dataset.index ?? -1);
        if (Number.isInteger(index) && index >= 0 && index <= this.save.unlockedStage) {
          this.selectStage(index);
          this.modal = null;
          this.renderModal();
          this.screenRoot.querySelector<HTMLElement>('.stage-index-btn')?.focus();
        }
        break;
      }
      case 'prev-threat':
        this.changeThreat(-1);
        break;
      case 'next-threat':
        this.changeThreat(1);
        break;
      case 'start-run':
        this.beginRunSetup();
        break;
      case 'endless-setup':
        this.beginEndlessSetup();
        break;
      case 'continue-run':
        this.continueRun();
        break;
      case 'pick-oath':
        this.pickOath(el.dataset.id as OathId | undefined);
        break;
      case 'pick-second-spell':
        this.pickSecondSpell(el.dataset.id as SpellId | undefined);
        break;
      case 'close-setup':
        this.closeSetup();
        break;
      case 'close-modal':
        this.closeModal();
        break;
      case 'open-howto':
        this.openModal('howto');
        break;
      case 'buy-upgrade': {
        const id = el.dataset.id as MetaUpgradeId | undefined;
        if (id) this.buyUpgrade(id);
        break;
      }
      case 'buy-max-upgrade': {
        const id = el.dataset.id as MetaUpgradeId | undefined;
        if (id) this.buyMaxUpgrade(id);
        break;
      }
      case 'toggle-mute':
        this.toggleMute();
        break;
      case 'toggle-vibration':
        this.toggleVibration();
        break;
      case 'toggle-speed':
        this.toggleSpeed();
        break;
      case 'pause':
        if (this.modal === null) this.setPaused('manual');
        break;
      case 'pause-resume':
        this.resumeFromPause();
        break;
      case 'pause-restart':
        if (this.sim) {
          const stage = this.sim.stageIndex;
          this.startRun(stage, this.sim.oath, null, this.sim.threat, this.sim.endless === true);
        }
        break;
      case 'pause-abandon':
        this.abandonRun();
        break;
      case 'pick-card':
        this.pickCard(Number(el.dataset.index ?? -1));
        break;
      case 'reroll-draft':
        this.useReroll();
        break;
      case 'summary-primary': {
        const stage = Number(el.dataset.stage ?? this.save.selectedStage);
        const endless = el.dataset.endless === 'true';
        // Every new run starts with the Oath picker, including Next Stage,
        // Try Again, and Endless Rift runs started from the summary.
        if (endless) this.beginEndlessSetup('summary');
        else this.beginRunSetup(stage, 'summary');
        break;
      }
      case 'summary-menu':
        this.showScreen('menu');
        break;
      case 'open-save-load':
        this.openModal('saveLoad');
        break;
      case 'copy-save':
        void this.copySave();
        break;
      case 'import-save':
        this.importSave();
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Screen templates                                                    */
  /* ------------------------------------------------------------------ */

  private stageLabelFor(stageIndex: number, threat: number): string {
    return `${STAGES[stageIndex].name} · ${WAVES_PER_STAGE} waves${threat > 0 ? ` · Threat ${threatRoman(threat)}` : ''}`;
  }

  private startLabel(): string {
    const stage = this.save.selectedStage;
    const threat = Math.min(this.save.selectedThreat, maxSelectableThreat(this.save, stage));
    return this.stageLabelFor(stage, threat);
  }

  private stageCardTemplate(): string {
    const selected = this.save.selectedStage;
    const stage: StageConfig = STAGES[selected];
    const best = this.save.bestWave[selected] ?? 0;
    const record = this.save.records[selected];
    const cleared = best >= WAVES_PER_STAGE;
    const maxThreat = maxSelectableThreat(this.save, selected);
    const threat = Math.min(this.save.selectedThreat, maxThreat);
    const hpMult = stage.hpMult * threatHpMult(threat);
    const shardMult = stage.shardMult * threatShardMult(threat);
    const canPrev = selected > 0;
    const canNext = selected < this.save.unlockedStage;
    const pips = STAGES.map((_, i) => {
      const cls = i === selected ? 'is-active' : i <= this.save.unlockedStage ? 'is-unlocked' : 'is-locked';
      return `<span class="stage-pip ${cls}"></span>`;
    }).join('');
    const medal = (earned: boolean, cls: string, iconName: string, label: string, lockedLabel: string) =>
      `<span class="medal-chip ${cls} ${earned ? 'is-earned' : 'is-locked'}">${earned ? `${icon(iconName)}${label}` : lockedLabel}</span>`;
    const threatNote =
      maxThreat > 0
        ? threat >= THREAT_STEPS
          ? 'Top threat'
          : `Up to Threat ${threatRoman(maxThreat)}`
        : 'Clear to unlock';
    const threatRules = threat > 0 ? threatRulesFor(threat) : [];
    const ruleChip = (rule: StageRuleId, stacks: number): string => {
      const def = STAGE_RULES[rule];
      const stackLabel = stacks > 1 ? ` ×${stacks}` : '';
      return `<button class="rule-chip" type="button" data-action="rule-info" data-rule="${rule}" aria-label="${escapeHtml(def.name)}${stackLabel}: ${escapeHtml(def.description)}. Tap for details.">${icon(def.icon)}<span>${def.name}${stackLabel}</span></button>`;
    };
    const stageRuleRow =
      stage.rules.length > 0
        ? `<div class="stage-rules" aria-label="Stage rules"><span class="rules-label">Rule${stage.rules.length === 1 ? '' : 's'}</span>${stage.rules.map((rule) => ruleChip(rule, ruleStacks(stage.rules, threat, rule))).join('')}</div>`
        : '';
    const threatRuleRow =
      threatRules.length > 0
        ? `<div class="stage-rules is-threat" aria-label="Threat rules"><span class="rules-label">Threat rules</span>${threatRules.map((rule) => ruleChip(rule, ruleStacks(stage.rules, threat, rule))).join('')}</div>`
        : '';
    const showEndless = selected === STAGES.length - 1 && isEndlessUnlocked(this.save);
    const endlessBest = this.save.endlessBest ?? 0;
    const endlessTop = (this.save.endlessBests ?? [])
      .slice(0, 3)
      .map((entry) => entry.wave)
      .join(' · ');
    const endlessSub =
      endlessTop.length > 0
        ? `Best runs: ${endlessTop}`
        : endlessBest > 0
          ? `Endless best: wave ${endlessBest}`
          : 'Waves never stop';
    const endlessEntry = showEndless
      ? `<button class="btn-secondary endless-btn" type="button" data-action="endless-setup" aria-label="Enter the Endless Rift">${icon('rune')}<span class="btn-stack"><strong>Enter the Endless Rift</strong><small>${endlessSub}</small></span></button>`
      : '';

    return `
      <div class="stage-card">
        <button class="stage-arrow" type="button" data-action="prev-stage" aria-label="Previous stage" ${canPrev ? '' : 'disabled'}>${icon('chevronLeft')}</button>
        <div class="stage-info">
          <div class="stage-meta-top"><button class="stage-index-btn" type="button" data-action="open-stages" aria-label="Choose stage">${icon('grid')}<span>Stage ${selected + 1} of ${STAGES.length}</span></button><span class="stage-threat">${stage.threatLabel}</span></div>
          <h2 class="stage-name">${stage.name}</h2>
          <p class="stage-tagline">${stage.tagline}</p>
          <div class="stage-stats">
            <span>Enemy HP <b>×${formatMult(hpMult)}</b></span>
            <span>Shards <b>×${formatMult(shardMult)}</b></span>
            <span>Best <b>${best}/${WAVES_PER_STAGE}</b></span>
          </div>
          <div class="stage-medals" aria-label="Stage medals">
            ${medal(cleared, 'medal-clear', 'check', 'Cleared', 'Not cleared')}
            ${medal(record.flawless, 'medal-flawless', 'shield', 'Flawless', 'Not flawless')}
            ${medal(record.bestTime !== null, 'medal-time', 'clock', record.bestTime !== null ? formatTime(record.bestTime) : '', 'No time')}
          </div>
          ${stageRuleRow}
          ${threatRuleRow}
          <div class="stage-threat-row">
            <span class="threat-title">Threat <b>${threatRoman(threat)}</b></span>
            <button class="threat-btn" type="button" data-action="prev-threat" aria-label="Lower Threat level" ${threat > 0 ? '' : 'disabled'}>−</button>
            <button class="threat-btn" type="button" data-action="next-threat" aria-label="Raise Threat level" ${threat < maxThreat ? '' : 'disabled'}>+</button>
            <button class="threat-info-btn" type="button" data-action="threat-info" aria-label="Read the Threat rules and rewards">${icon('info')}</button>
            <span class="threat-note">${threatNote}</span>
          </div>
          <div class="stage-pips" aria-hidden="true">${pips}</div>
          ${endlessEntry}
        </div>
        <button class="stage-arrow" type="button" data-action="next-stage" aria-label="Next stage" ${canNext ? '' : 'disabled'}>${icon('chevronRight')}</button>
      </div>`;
  }

  /** Compact, read-only "what to do next" hint built from the save. */
  private goalCardTemplate(): string {
    const goal = nextGoal(this.save);
    const bar =
      goal.progress === null
        ? ''
        : `<div class="goal-bar" role="progressbar" aria-label="Next goal progress" aria-valuemin="0" aria-valuenow="${goal.now ?? 0}" aria-valuemax="${goal.max ?? 100}" aria-valuetext="${escapeHtml(goal.detail)}"><span class="goal-fill" style="width:${Math.round(goal.progress * 1000) / 10}%"></span></div>`;
    return `
      <section class="goal-card" aria-label="Next goal">
        <span class="goal-icon" aria-hidden="true">${icon(goal.icon)}</span>
        <div class="goal-body">
          <div class="goal-top">
            <span class="goal-kicker">Next goal</span>
            <span class="goal-detail">${escapeHtml(goal.detail)}</span>
          </div>
          <strong class="goal-title">${escapeHtml(goal.title)}</strong>
          ${bar}
        </div>
      </section>`;
  }

  private menuTemplate(animate: boolean): string {
    const threat = Math.min(this.save.selectedThreat, maxSelectableThreat(this.save, this.save.selectedStage));
    const installHidden = this.deferredPrompt === null && !(this.isIos && !this.standalone) ? 'hidden' : '';
    const foot =
      this.save.totalRuns === 0
        ? 'No runs yet. The wall is waiting.'
        : `${plural(this.save.totalRuns, 'run', 'runs')} · ${plural(this.save.victories, 'victory', 'victories')} · ${formatNumber(this.save.lifetimeShards)} ${this.save.lifetimeShards === 1 ? 'shard' : 'shards'} earned`;
    const workshopSub = this.workshopLinkSub();
    const snap = this.runSnapshot;
    const snapLine =
      snap === null
        ? ''
        : snap.state.endless === true
          ? `Endless Rift · Wave ${snap.state.wave} · Lv ${snap.state.level}${snap.state.threat > 0 ? ` · Threat ${threatRoman(snap.state.threat)}` : ''}`
          : `${STAGES[snap.state.stageIndex].name} · Wave ${snap.state.wave}/${WAVES_PER_STAGE}${snap.state.threat > 0 ? ` · Threat ${threatRoman(snap.state.threat)}` : ''} · Lv ${snap.state.level}`;
    const header =
      snap !== null
        ? `<button class="btn-primary btn-continue" type="button" data-action="continue-run">
            ${icon('play')}
            <span class="btn-stack"><strong>Continue Run</strong><small>${snapLine}</small></span>
          </button>
          <button class="btn-secondary btn-start btn-new-run" type="button" data-action="start-run">
            ${icon('sword')}
            <span class="btn-stack"><strong>New Run</strong><small id="start-stage-label">${this.stageLabelFor(this.save.selectedStage, threat)}</small></span>
          </button>`
        : `<button class="btn-primary btn-start" type="button" data-action="start-run">
            ${icon('sword')}
            <span class="btn-stack"><strong>Begin Run</strong><small id="start-stage-label">${this.stageLabelFor(this.save.selectedStage, threat)}</small></span>
          </button>`;

    return `
      <section class="screen menu-screen ${animate ? '' : 'no-enter'}">
        ${this.updateBannerTemplate()}
        <header class="menu-top">
          <div class="shard-pill" aria-label="${this.save.shards} Arcane Shards">${icon('shard')}<span>${formatNumber(this.save.shards)}</span></div>
          <button class="install-btn" type="button" data-action="install" ${installHidden}>${icon('install')}<span>Install app</span></button>
        </header>
        <div class="menu-hero">
          <p class="hero-overline">An idle wall-defense roguelike</p>
          <h1 class="logo" aria-label="Arcane Bastion">
            <span class="logo-arcane">Arcane</span>
            <span class="logo-bastion">Bastion</span>
          </h1>
          <div class="hero-rule" aria-hidden="true"><span></span>${icon('star')}<span></span></div>
          <p class="hero-line">Twenty waves. One wall. An oath that outlasts the night.</p>
        </div>
        <div class="menu-sheet">
          ${header}
          <div id="stage-card-slot">${this.stageCardTemplate()}</div>
          ${this.goalCardTemplate()}
          <div class="menu-links">
            <button class="menu-link" type="button" data-screen="workshop">
              ${icon('workshop')}
              <span><strong>Workshop</strong><small>${workshopSub}</small></span>
            </button>
            <button class="menu-link" type="button" data-screen="codex">
              ${icon('archive')}
              <span><strong>Archive</strong><small>Foes, rules &amp; spells</small></span>
            </button>
            <button class="menu-link" type="button" data-screen="records">
              ${icon('records')}
              <span><strong>Records</strong><small>${this.recordsLinkSub()}</small></span>
            </button>
            <button class="menu-link" type="button" data-action="open-howto">
              ${icon('book')}
              <span><strong>How to play</strong><small>Rules &amp; tips</small></span>
            </button>
            <button class="menu-link" type="button" data-screen="settings">
              ${icon('settings')}
              <span><strong>Settings</strong><small>Display, save &amp; sound</small></span>
            </button>
          </div>
          <p class="menu-foot">${foot}</p>
        </div>
      </section>`;
  }

  private workshopTemplate(animate: boolean): string {
    const cards = WORKSHOP_UPGRADES.map((def) => this.upgradeCardTemplate(def)).join('');
    const hint =
      this.save.shards >= 30
        ? 'Shards come from every run, win or lose.'
        : 'Earn Shards by clearing waves and defeating enemies.';
    const growth = Math.round((UPGRADE_COST_GROWTH - 1) * 100);

    return `
      <section class="screen sub-screen ${animate ? '' : 'no-enter'}">
        ${this.updateBannerTemplate()}
        <header class="sub-header">
          <button class="icon-btn" type="button" data-screen="menu" aria-label="Back to Bastion">${icon('back')}</button>
          <div class="sub-title"><p class="sub-kicker">Between runs</p><h1>Workshop</h1></div>
          <div class="shard-pill" aria-label="${this.save.shards} Arcane Shards">${icon('shard')}<span>${formatNumber(this.save.shards)}</span></div>
        </header>
        <p class="sub-lead">Spend Arcane Shards on permanent upgrades for every run. Each new level costs ${growth}% more than the last. Buy max buys several levels at once.</p>
        <div class="upgrade-list">${cards}</div>
        ${this.ascensionCardTemplate()}
        ${this.stylesCardTemplate()}
        <p class="sub-foot">${hint}</p>
      </section>`;
  }

  /** Cosmetic Bastion styles: shard-priced looks for the wall, banners, and share card frame. */
  private stylesCardTemplate(): string {
    const owned = this.save.ownedStyles ?? [DEFAULT_BASTION_STYLE];
    const equipped = this.save.bastionStyle ?? DEFAULT_BASTION_STYLE;
    const stageTheme = STAGES[this.save.selectedStage]?.theme ?? STAGES[0].theme;
    const cards = BASTION_STYLE_IDS.map((id) => {
      const def = BASTION_STYLES[id];
      const isOwned = owned.includes(id);
      const isEquipped = equipped === id;
      const affordable = this.save.shards >= def.cost;
      const wall = def.wall ?? { light: stageTheme.wallLight, mid: stageTheme.wallMid, dark: stageTheme.wallDark };
      let action: string;
      if (isEquipped) {
        action = `<span class="style-state">${icon('check')}Equipped</span>`;
      } else if (isOwned) {
        action = `<button class="btn-buy style-btn" type="button" data-action="equip-style" data-id="${id}" aria-label="Equip ${escapeHtml(def.name)}">Equip</button>`;
      } else {
        action = `<button class="btn-buy style-btn" type="button" data-action="buy-style" data-id="${id}" ${affordable ? '' : 'disabled'} aria-label="Unlock ${escapeHtml(def.name)} for ${formatNumber(def.cost)} Shards">${icon('shard')}<span>${formatNumber(def.cost)}</span></button>`;
      }
      return `<article class="style-card ${isEquipped ? 'is-equipped' : ''} ${isOwned ? 'is-owned' : 'is-locked'}" data-style="${id}">
        <div class="style-swatch" aria-hidden="true" style="--sw-light:${wall.light};--sw-mid:${wall.mid};--sw-dark:${wall.dark};--sw-banner-top:${def.banner.top};--sw-banner-bottom:${def.banner.bottom};--sw-banner-trim:${def.banner.trim};--sw-frame:${def.frame}"><span class="swatch-wall"></span><span class="swatch-banner"></span><span class="swatch-frame"></span></div>
        <strong class="style-name">${escapeHtml(def.name)}</strong>
        <p class="style-desc">${escapeHtml(def.description)}</p>
        <div class="style-action">${action}</div>
      </article>`;
    }).join('');
    return `<section class="styles-card" aria-label="Bastion styles">
      <div class="styles-head">
        <span class="styles-medallion">${icon('wall')}</span>
        <div class="styles-title">
          <h2>Bastion styles</h2>
          <p>Shard-priced looks for the wall, the banners, and your share card frame. Looks never change the fight.</p>
        </div>
        <span class="upgrade-level">${owned.length}/${BASTION_STYLE_IDS.length}</span>
      </div>
      <div class="style-grid">${cards}</div>
    </section>`;
  }

  /** Buys a Bastion style with shards, then equips it. */
  private buyStyle(raw: string | undefined): void {
    if (!isBastionStyleId(raw)) return;
    const id: BastionStyleId = raw;
    const def = BASTION_STYLES[id];
    const owned = this.save.ownedStyles ?? [DEFAULT_BASTION_STYLE];
    if (owned.includes(id)) {
      this.equipStyle(id);
      return;
    }
    if (def.cost <= 0 || this.save.shards < def.cost) {
      this.audio.play('deny');
      return;
    }
    this.save.shards -= def.cost;
    this.save.ownedStyles = [...owned, id];
    this.save.bastionStyle = id;
    this.renderer.setBastionStyle(id);
    persistSave(this.save);
    this.audio.play('buy');
    this.renderScreen(false, true);
    this.showToast(`${def.name} unlocked and equipped.`, 'success');
  }

  /** Equips an owned Bastion style. */
  private equipStyle(raw: string | undefined): void {
    if (!isBastionStyleId(raw)) return;
    const id: BastionStyleId = raw;
    const owned = this.save.ownedStyles ?? [DEFAULT_BASTION_STYLE];
    if (!owned.includes(id)) {
      this.audio.play('deny');
      return;
    }
    if (this.save.bastionStyle === id) return;
    this.save.bastionStyle = id;
    this.renderer.setBastionStyle(id);
    persistSave(this.save);
    this.audio.play('select');
    this.renderScreen(false, true);
    this.showToast(`${BASTION_STYLES[id].name} equipped.`, 'success');
  }

  private upgradeCardTemplate(def: WorkshopDef): string {
    const level = this.save.upgrades[def.id];
    const cost = workshopCost(def.baseCost, level);
    const maxed = level >= def.maxLevel;
    const reqDef = def.requires ? WORKSHOP_UPGRADES.find((item) => item.id === def.requires) : undefined;
    const locked = reqDef !== undefined && this.save.upgrades[reqDef.id] < 1;
    const affordable = !maxed && !locked && this.save.shards >= cost;
    const bulk = maxed || locked ? { levels: 0, cost: 0 } : maxAffordableLevels(def.baseCost, level, def.maxLevel, this.save.shards);

    return `
      <article class="upgrade-card ${maxed ? 'is-maxed' : ''} ${locked ? 'is-locked' : ''}" data-upgrade="${def.id}">
        <div class="upgrade-top">
          <div class="upgrade-icon" style="--icon-tint:${UPGRADE_TINT[def.id]};--icon-tint-soft:${rgba(UPGRADE_TINT[def.id], 0.16)}">${icon(def.icon)}</div>
          <span class="upgrade-level">Lv ${level}</span>
        </div>
        <div class="upgrade-main">
          <h3 class="upgrade-name">${def.name}</h3>
          <p class="upgrade-desc">${def.description}</p>
          <div class="upgrade-value-row">
            <span class="upgrade-value">${def.valueText(level)}</span>
            ${
              maxed
                ? '<span class="upgrade-next">Maxed</span>'
                : locked
                  ? `<span class="upgrade-next">${icon('lock')}Requires ${reqDef.name}</span>`
                  : `<button class="btn-buy" type="button" data-action="buy-upgrade" data-id="${def.id}" ${affordable ? '' : 'disabled'} aria-label="Upgrade ${def.name} for ${cost} Shards">${icon('shard')}<span>${formatNumber(cost)}</span></button>${
                      bulk.levels >= 2
                        ? `<button class="btn-buy btn-buy-max" type="button" data-action="buy-max-upgrade" data-id="${def.id}" aria-label="Buy ${bulk.levels} levels of ${def.name} for ${bulk.cost} Shards">${icon('shard')}<span>Buy max ×${bulk.levels} · ${formatNumber(bulk.cost)}</span></button>`
                        : ''
                    }`
            }
          </div>
        </div>
      </article>`;
  }

  private settingsTemplate(animate: boolean): string {
    const muted = this.save.muted;
    const music = this.save.music;
    const vibSupported = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    const vibOn = this.save.vibration && vibSupported;
    const display = this.save.display;
    const sizeButtons = (
      [
        { value: 'normal', label: 'Normal' },
        { value: 'large', label: 'Large' },
        { value: 'xlarge', label: 'Extra large' },
      ] as const
    )
      .map(
        (item) =>
          `<button class="seg-btn ${display.textSize === item.value ? 'is-active' : ''}" type="button" data-action="set-text-size" data-value="${item.value}" aria-pressed="${display.textSize === item.value}">${item.label}</button>`,
      )
      .join('');
    const displayRows = (
      [
        { key: 'highContrast', title: 'High contrast', desc: 'Stronger contrast for text, panels, and outlines.' },
        { key: 'reduceEffects', title: 'Reduce effects', desc: 'Less screen shake, flash, and particles.' },
        { key: 'batterySaver', title: 'Battery saver', desc: 'Fewer effects and a 30 fps frame cap.' },
        { key: 'shapeCues', title: 'Shape cues', desc: 'Bold shapes on enemy shots and boss warnings, so color is not the only cue.' },
      ] as const
    )
      .map(
        (item) =>
          `<div class="setting-row"><div><h3>${item.title}</h3><p>${item.desc}</p></div><button class="switch ${display[item.key] ? 'is-on' : ''}" type="button" role="switch" aria-checked="${display[item.key]}" aria-label="${item.title}" data-action="toggle-display" data-key="${item.key}"><span class="switch-knob"></span></button></div>`,
      )
      .join('');
    return `
      <section class="screen sub-screen ${animate ? '' : 'no-enter'}">
        ${this.updateBannerTemplate()}
        <header class="sub-header">
          <button class="icon-btn" type="button" data-screen="menu" aria-label="Back to Bastion">${icon('back')}</button>
          <div class="sub-title"><p class="sub-kicker">Preferences &amp; data</p><h1>Settings</h1></div>
          <div class="shard-pill" aria-label="${this.save.shards} Arcane Shards">${icon('shard')}<span>${formatNumber(this.save.shards)}</span></div>
        </header>
        <div class="settings-list">
          <section class="settings-card">
            <div class="setting-row">
              <div>
                <h3>Sound effects</h3>
                <p>Synth tones generated on your device. No audio files.</p>
              </div>
              <button class="switch ${muted ? '' : 'is-on'}" type="button" role="switch" aria-checked="${!muted}" aria-label="Sound effects" data-action="toggle-mute"><span class="switch-knob"></span></button>
            </div>
            <div class="setting-row">
              <div>
                <h3>Music</h3>
                <p>Quiet synth music for menus and runs. Boss waves add a low pulse layer.</p>
              </div>
              <button class="switch ${music ? 'is-on' : ''}" type="button" role="switch" aria-checked="${music}" aria-label="Music" data-action="toggle-music"><span class="switch-knob"></span></button>
            </div>
            <div class="setting-row">
              <div>
                <h3>Vibration</h3>
                <p>${vibSupported ? 'Short pulses on heavy wall hits and boss wind-ups.' : 'Not supported on this device or browser.'}</p>
              </div>
              <button class="switch ${vibOn ? 'is-on' : ''}" type="button" role="switch" aria-checked="${vibOn}" aria-label="Vibration" data-action="toggle-vibration" ${vibSupported ? '' : 'disabled'}><span class="switch-knob"></span></button>
            </div>
          </section>
          <section class="settings-card display-card" id="display-settings">
            <h3>Display &amp; comfort</h3>
            <p>Make the game easier to read and lighter on your battery.</p>
            <div class="setting-block">
              <div class="setting-row"><div><h3>Text size</h3><p>Scales text across menus, dialogs, and the run HUD.</p></div></div>
              <div class="segmented" role="group" aria-label="Text size">${sizeButtons}</div>
            </div>
            ${displayRows}
          </section>
          <section class="settings-card">
            <h3>Install as an app</h3>
            <p>Arcane Bastion runs full screen and works offline once it has loaded.</p>
            <ul class="how-list install-list">
              <li>${icon('phone')}<span><b>iPhone &amp; iPad:</b> tap Share, scroll down, tap <b>Add to Home Screen</b>, then tap <b>Add</b>.</span></li>
              <li>${icon('install')}<span><b>Android &amp; computers:</b> use your browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</span></li>
            </ul>
          </section>
          <section class="settings-card">
            <h3>Save data</h3>
            <p>Back up your progress, or load a backup on another device.</p>
            <button class="btn-secondary" type="button" data-action="open-save-load">${icon('archive')}<span>Save/Load</span></button>
          </section>
          <section class="settings-card">
            <h3>How to play</h3>
            <p>Rules, stages, foes, bosses, and tips in one short guide.</p>
            <button class="btn-secondary" type="button" data-action="open-howto">${icon('book')}<span>Open the full guide</span></button>
          </section>
        </div>
      </section>`;
  }

  private recordsLinkSub(): string {
    const stats = careerStats(this.save);
    if (stats.historyRuns === 0) return 'Career & recent runs';
    return `${plural(stats.historyWins, 'win', 'wins')} · ${plural(stats.historyRuns, 'recent run', 'recent runs')}`;
  }

  private recordsTemplate(animate: boolean): string {
    const save = this.save;
    const stats = careerStats(save);
    const winPct = Math.round(stats.winRate * 100);
    const rateRow = (
      key: string,
      name: string,
      color: string,
      iconName: string,
      tally: { runs: number; wins: number },
    ): string => {
      const pct = tally.runs > 0 ? Math.round((tally.wins / tally.runs) * 100) : 0;
      return `<div class="rate-row" data-key="${key}"><span class="rate-icon" style="color:${color}">${icon(iconName)}</span><span class="rate-main"><span class="rate-top"><b>${escapeHtml(name)}</b><span>${tally.runs > 0 ? `${plural(tally.wins, 'win', 'wins')} / ${plural(tally.runs, 'run', 'runs')} · ${pct}%` : 'No runs yet'}</span></span><span class="rate-bar"><i style="width:${pct}%;background:${color}"></i></span></span></div>`;
    };
    const oathRows = OATH_IDS.map((id) => {
      const oath = OATHS[id];
      return rateRow(`oath-${id}`, oath.name.replace('Oath of ', ''), oath.color, oath.icon, stats.byOath[id] ?? { runs: 0, wins: 0 });
    }).join('');
    const spellRows = SPELL_IDS.map((id) => {
      const spell = SPELLS[id];
      return rateRow(`spell-${id}`, spell.name, spell.color, spell.icon, stats.bySpell[id] ?? { runs: 0, wins: 0 });
    }).join('');
    const history =
      save.history.length > 0
        ? save.history
            .map((entry, index) => {
              const victory = entry.outcome === 'victory';
              const oath = entry.oath ? OATHS[entry.oath] : null;
              const when =
                entry.date > 0
                  ? new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                  : '';
              const spellIcons = entry.spells
                .map((id) => {
                  const spell = SPELLS[id];
                  if (!spell) return '';
                  return `<span class="history-spell" style="color:${spell.color}" title="${escapeHtml(spell.name)}">${icon(spell.icon)}</span>`;
                })
                .join('');
              const waveText = entry.endless
                ? `Wave ${entry.waveReached}`
                : `Wave ${entry.waveReached}/${WAVES_PER_STAGE}`;
              const title = historyEntryTitle(entry);
              const shardText = entry.shards === 1 ? '1 shard' : `${formatNumber(entry.shards)} shards`;
              return `<article class="history-row ${victory ? 'is-victory' : 'is-defeat'}" data-index="${index}">
                <button class="history-open" type="button" data-action="open-run" data-index="${index}" aria-label="Open details for ${escapeHtml(title)}: ${victory ? 'victory' : 'defeat'}, ${waveText}, ${formatTime(entry.duration)}"></button>
                <div class="history-top"><span class="history-title">${escapeHtml(title)}</span><span class="history-badge ${victory ? 'is-win' : 'is-loss'}">${victory ? 'Victory' : 'Defeat'}</span></div>
                <div class="history-meta"><span>${waveText}</span><span>${plural(entry.kills, 'kill', 'kills')}</span><span>Lv ${entry.level}</span><span>${formatTime(entry.duration)}</span>${oath ? `<span>${escapeHtml(oath.name.replace('Oath of ', ''))}</span>` : ''}<span>${shardText}</span>${when ? `<span>${escapeHtml(when)}</span>` : ''}</div>
                <div class="history-foot"><span class="history-spells">${spellIcons}</span><button class="btn-ghost history-share" type="button" data-action="share-run" data-index="${index}" aria-label="Share this run as text">${icon('share')}<span>Share</span></button></div>
              </article>`;
            })
            .join('')
        : '<p class="records-empty">No completed runs yet. Finish a run to start your history. Each finished run is saved here, newest first (up to 20).</p>';

    return `
      <section class="screen sub-screen records-screen ${animate ? '' : 'no-enter'}">
        ${this.updateBannerTemplate()}
        <header class="sub-header">
          <button class="icon-btn" type="button" data-screen="menu" aria-label="Back to Bastion">${icon('back')}</button>
          <div class="sub-title"><p class="sub-kicker">Career &amp; recent runs</p><h1>Records</h1></div>
          <button class="icon-btn" type="button" data-action="share-career" aria-label="Share career summary">${icon('share')}</button>
        </header>
        <p class="sub-lead">Career totals, win rates by Oath and spell, and your latest runs. Tap a run to reopen its breakdown and share it again. Stored on this device only.</p>
        <section class="records-card" aria-label="Career totals">
          <div class="records-grid">
            <div><span>Runs</span><strong>${formatNumber(stats.totalRuns)}</strong></div>
            <div><span>Victories</span><strong>${formatNumber(stats.victories)}</strong></div>
            <div><span>Win rate</span><strong>${winPct}%</strong></div>
            <div><span>Stages cleared</span><strong>${stats.stagesCleared}/${stats.totalStages}</strong></div>
            <div><span>Flawless</span><strong>${stats.flawlessClears}</strong></div>
            <div><span>Fastest clear</span><strong>${stats.fastestVictory !== null ? formatTime(stats.fastestVictory) : '—'}</strong></div>
            <div><span>Endless best</span><strong>${stats.bestEndless > 0 ? `Wave ${stats.bestEndless}` : '—'}</strong></div>
            <div><span>Ascension</span><strong>Lv ${stats.ascension}</strong></div>
            <div><span>Lifetime shards</span><strong>${formatNumber(stats.lifetimeShards)}</strong></div>
          </div>
          <button class="btn-secondary records-share-btn" type="button" data-action="share-career">${icon('share')}<span>Share career</span></button>
        </section>
        <section class="records-card" aria-label="Win rate by Oath">
          <h2 class="records-card-title">Win rate by Oath</h2>
          <p class="records-card-note">From your recent runs in history.</p>
          <div class="rate-list">${oathRows}</div>
        </section>
        <section class="records-card" aria-label="Win rate by Spell">
          <h2 class="records-card-title">Win rate by Spell</h2>
          <p class="records-card-note">Runs where the spell was equipped at the end.</p>
          <div class="rate-list">${spellRows}</div>
        </section>
        <section class="records-card" aria-label="Recent runs">
          <h2 class="records-card-title">Recent runs</h2>
          <div class="history-list">${history}</div>
        </section>
        <p class="sub-foot">History keeps the last 20 finished runs.</p>
      </section>`;
  }

  private spellSheetTemplate(sim: GameState, spellId: SpellId): string {
    const equipped = sim.spells.find((s) => s.id === spellId);
    if (!equipped) return '';
    const info = spellInfoFor(sim, equipped);
    const statRows = info.stats
      .map((row) => `<div class="sheet-row"><span>${escapeHtml(row.label)}</span><b>${escapeHtml(row.value)}</b></div>`)
      .join('');
    const upgrades =
      info.upgrades.length > 0
        ? info.upgrades.map((name) => `<span class="sheet-upgrade">${icon('check')}${escapeHtml(name)}</span>`).join('')
        : '<span class="sheet-none">No upgrades picked yet.</span>';
    const notes =
      info.notes.length > 0
        ? `<ul class="sheet-notes">${info.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('')}</ul>`
        : '';
    const bonuses = info.bonuses.map((line) => `<li>${escapeHtml(line)}</li>`).join('');
    const shareText =
      info.runDamage > 0 ? `${Math.round(info.damageShare * 100)}% of run damage` : 'no damage recorded yet';
    return `
      <div class="modal spell-sheet" role="dialog" aria-modal="true" aria-labelledby="spell-sheet-title" style="--spell:${info.color};--spell-soft:${rgba(info.color, 0.24)};--spell-line:${rgba(info.color, 0.62)}">
        <div class="spell-sheet-head">
          <span class="spell-sheet-orb">${icon(info.icon)}</span>
          <div class="spell-sheet-title">
            <p class="modal-kicker">${escapeHtml(info.role)} · Lv ${info.level}/${info.maxLevel}</p>
            <h2 id="spell-sheet-title">${escapeHtml(info.name)}</h2>
            <p class="spell-sheet-evo">${info.evolved ? `Evolved: ${escapeHtml(info.evolutionName)}` : `Next evolution: ${escapeHtml(info.evolutionName)}`}</p>
          </div>
        </div>
        <div class="spell-sheet-grid">
          <div data-stat="damage"><span>Damage per hit</span><strong>${formatStat(info.damagePerHit)}</strong></div>
          <div data-stat="cooldown"><span>Cooldown</span><strong>${formatStat(info.cooldown)}s</strong></div>
          <div data-stat="crit"><span>Crit rate</span><strong>${formatStat(info.critChance * 100)}%</strong></div>
          <div data-stat="crit-damage"><span>Crit damage</span><strong>×${formatStat(info.critMult)}</strong></div>
          <div data-stat="cast"><span>Damage per cast</span><strong>${formatStat(info.castDamage)}</strong></div>
          <div data-stat="dps"><span>DPS (single target)</span><strong>${formatStat(info.dps)}</strong></div>
        </div>
        <p class="spell-sheet-desc">${escapeHtml(info.description)}</p>
        ${statRows ? `<div class="spell-sheet-section"><h3>Spell details</h3><div class="sheet-rows">${statRows}</div></div>` : ''}
        <div class="spell-sheet-section"><h3>Picked upgrades</h3><div class="sheet-upgrades">${upgrades}</div></div>
        <div class="spell-sheet-section"><h3>Damage this run</h3><p class="sheet-run"><b>${formatNumber(info.damageDealt)}</b> damage · ${shareText}</p></div>
        ${notes ? `<div class="spell-sheet-section"><h3>Notes</h3>${notes}</div>` : ''}
        <div class="spell-sheet-section"><h3>Run bonuses</h3><ul class="sheet-notes sheet-bonuses">${bonuses}</ul></div>
        <p class="sheet-pause-note">${icon('pause')}<span>The run is paused while this sheet is open.</span></p>
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="close-modal" data-autofocus>${icon('check')}<span>Back to the fight</span></button>
        </div>
      </div>`;
  }

  private ascensionPerkTemplate(): string {
    const level = clamp(Math.round(this.save.ascension ?? 0), 0, ASCENSION_MAX);
    const owned = this.save.ascensionPerks ?? [];
    const pending = pendingAscensionPerks(level, owned);
    const offers = this.perkOffers.length > 0 ? this.perkOffers : ascensionPerkOffers(level, owned, 3);
    const cards = offers
      .map(
        (perk, index) =>
          `<button class="perk-card" type="button" data-action="pick-ascension-perk" data-perk="${perk.id}" ${index === 0 ? 'data-autofocus' : ''} aria-label="${escapeHtml(perk.name)}: ${escapeHtml(perk.description)}"><span class="perk-card-icon">${icon(perk.icon)}</span><span class="perk-card-body"><strong>${escapeHtml(perk.name)}</strong><span>${escapeHtml(perk.description)}</span></span></button>`,
      )
      .join('');
    return `
      <div class="modal perk-modal" role="dialog" aria-modal="true" aria-labelledby="perk-title">
        <div class="modal-emblem">${icon('gift')}</div>
        <p class="modal-kicker">Ascension Lv ${level} · ${pending} ${pending === 1 ? 'choice' : 'choices'} pending</p>
        <h2 id="perk-title">Choose an Ascension perk</h2>
        <p class="summary-sub">Pick one permanent bonus. It applies to every run from now on.</p>
        <div class="perk-cards">${cards}</div>
        <div class="modal-actions">
          <button class="btn-ghost" type="button" data-action="close-modal">${icon('clock')}<span>Choose later</span></button>
        </div>
      </div>`;
  }

  private draftCardTemplate(card: DraftCard, index: number): string {
    const spellEffect = card.effects.find(
      (effect) => effect.type === 'learnSpell' || effect.type === 'upgradeSpell',
    );
    const accent = spellEffect ? SPELLS[spellEffect.spellId].color : RARITY_COLOR[card.rarity];
    const title = escapeHtml(card.title);
    const desc = escapeHtml(card.description);
    const tag = escapeHtml(card.tag);
    // Spell cards that are not evolutions yet name both level-5 evolutions.
    const evoText = draftEvolutionHint(card) ?? '';
    const evoLine = evoText ? `<span class="card-evo">${escapeHtml(evoText)}</span>` : '';
    const levelText = card.levelText ? `${escapeHtml(card.levelText)}. ` : '';
    const evoAria = evoText ? ` ${escapeHtml(evoText)}.` : '';
    const aria = `${tag}: ${title}. ${levelText}${desc}${evoAria}`;
    return `
      <button class="draft-card rarity-${card.rarity} ${card.evolution ? 'is-evolution' : ''}" type="button" data-action="pick-card" data-index="${index}" style="--card-accent:${accent};--card-tint:${rgba(accent, 0.15)};--i:${index}" ${index === 0 ? 'data-autofocus' : ''} aria-label="${aria}">
        <span class="card-medallion">${icon(card.icon)}</span>
        <span class="card-body">
          <span class="card-top">
            <span class="card-tag">${tag}</span>
            ${card.levelText ? `<span class="card-level">${escapeHtml(card.levelText)}</span>` : ''}
          </span>
          <strong class="card-title">${title}</strong>
          <span class="card-desc">${desc}</span>
          ${evoLine}
        </span>
        <span class="card-key" aria-hidden="true">${index + 1}</span>
      </button>`;
  }

  /* ------------------------------------------------------------------ */
  /* Modal templates                                                     */
  /* ------------------------------------------------------------------ */

  private buildPanelTemplate(sim: GameState): string {
    const oath = sim.oath ? OATHS[sim.oath] : null;
    const stats: string[] = [
      `<span><b>Spell DMG</b> ×${formatMult(sim.damageMult)}</span>`,
      `<span><b>Cooldown</b> −${Math.round(sim.cdr * 100)}%</span>`,
    ];
    if (sim.attackSpeed > 1.001) stats.push(`<span><b>Atk speed</b> ×${formatMult(sim.attackSpeed)}</span>`);
    stats.push(`<span><b>Crit</b> ${Math.round(sim.critChance * 100)}% · ×${formatMult(sim.critMult)}</span>`);
    if (sim.wallRegen > 0) stats.push(`<span><b>Regen</b> +${formatMult(sim.wallRegen)}/s</span>`);
    if (sim.mods.thornsFrac > 0) stats.push(`<span><b>Thorns</b> ${Math.round(sim.mods.thornsFrac * 100)}%</span>`);
    stats.push(`<span><b>Rerolls</b> ${sim.mods.rerolls}</span>`);

    const spells = sim.spells
      .map((equipped) => {
        const cfg = SPELLS[equipped.id];
        const evolved = isSpellEvolved(equipped);
        const evoLabel = evolved
          ? ` · ${escapeHtml(spellEvolutionName(equipped.id, equipped.evolution))}`
          : '';
        return `<span class="build-spell" style="--spell:${cfg.color};--spell-tint:${rgba(cfg.color, 0.15)}">${icon(cfg.icon)}<span class="build-spell-name">${cfg.name}</span><b>Lv ${equipped.level}${evoLabel}</b></span>`;
      })
      .join('');
    const boons =
      sim.pickedCards.length > 0
        ? sim.pickedCards
            .map(
              (picked) =>
                `<span class="build-boon">${icon(picked.icon)}<span>${escapeHtml(picked.title)}</span>${picked.count > 1 ? `<b>×${picked.count}</b>` : ''}</span>`,
            )
            .join('')
        : '<span class="build-empty">No boons yet. Level up to draft cards.</span>';

    return `
      <div class="build-panel" aria-label="Current build">
        <div class="build-head">
          <span class="build-title">Current build</span>
          ${oath ? `<span class="oath-pill" style="--oath:${oath.color};--oath-tint:${rgba(oath.color, 0.14)}">${icon(oath.icon)}${oath.name}${sim.threat > 0 ? ` · Threat ${threatRoman(sim.threat)}` : ''}</span>` : sim.threat > 0 ? `<span class="oath-pill">Threat ${threatRoman(sim.threat)}</span>` : ''}
        </div>
        <div class="build-stats">${stats.join('')}</div>
        <div class="build-section-label">Spells</div>
        <div class="build-spells">${spells}</div>
        <p class="build-hint">Tap a spell orb during a run to see its full stats.</p>
        <div class="build-section-label">Boons &amp; drafts</div>
        <div class="build-boons">${boons}</div>
        <div class="build-section-label">Damage this run</div>
        ${this.buildMeterTemplate(sim)}
      </div>`;
  }

  private pauseTemplate(sim: GameState): string {
    const stage = STAGES[sim.stageIndex];
    const kicker =
      this.pauseReason === 'auto'
        ? 'Paused automatically when you left the app'
        : sim.endless
          ? `Endless Rift · Wave ${sim.wave}${sim.threat > 0 ? ` · Threat ${threatRoman(sim.threat)}` : ''}`
          : `${stage.name} · Wave ${sim.wave} of ${WAVES_PER_STAGE}${sim.threat > 0 ? ` · Threat ${threatRoman(sim.threat)}` : ''}`;
    return `
      <div class="modal pause-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <div class="modal-emblem">${icon('pause')}</div>
        <p class="modal-kicker">${kicker}</p>
        <h2 id="pause-title">Paused</h2>
        <div class="stat-grid">
          <div><span>Wave</span><strong>${sim.wave}/${WAVES_PER_STAGE}</strong></div>
          <div><span>Defeated</span><strong>${sim.kills}</strong></div>
          <div><span>Level</span><strong>${sim.level}</strong></div>
          <div><span>Wall</span><strong>${Math.ceil(sim.wallHp)}/${sim.wallMaxHp}</strong></div>
        </div>
        ${this.buildPanelTemplate(sim)}
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="pause-resume" data-autofocus>${icon('play')}<span>Resume</span></button>
          <div class="split-actions">
            <button class="btn-secondary" type="button" data-action="pause-restart">${icon('restart')}<span>Restart</span></button>
            <button class="btn-ghost btn-danger-text" type="button" data-action="pause-abandon">${icon('home')}<span>Abandon run</span></button>
          </div>
        </div>
        <p class="modal-footnote">Restart ends this run now. Abandon also ends the run but still awards Shards for waves cleared. Your run is saved as you play.</p>
      </div>`;
  }

  private draftTemplate(sim: GameState): string {
    const cards = sim.draft ?? [];
    const oath = sim.oath ? OATHS[sim.oath] : null;
    return `
      <div class="modal draft-modal" role="dialog" aria-modal="true" aria-labelledby="draft-title">
        <div class="draft-head">
          <div class="draft-pills">
            <div class="level-pill">${icon('star')}<span>Level ${sim.level}</span></div>
            ${oath ? `<span class="oath-pill" style="--oath:${oath.color};--oath-tint:${rgba(oath.color, 0.14)}">${icon(oath.icon)}${oath.name.replace('Oath of ', '')}</span>` : ''}
          </div>
          <h2 id="draft-title">Choose a boon</h2>
          <p>Combat waits while you decide.</p>
          <div class="draft-stats" aria-label="Current build stats">
            <span><b>DMG</b> ×${formatMult(sim.damageMult)}</span>
            <span><b>CDR</b> ${Math.round(sim.cdr * 100)}%</span>
            <span><b>Crit</b> ${Math.round(sim.critChance * 100)}%</span>
            <span><b>Wall</b> ${Math.ceil(sim.wallHp)}/${sim.wallMaxHp}</span>
          </div>
          <div class="draft-tools">
            <button class="btn-reroll" type="button" data-action="reroll-draft" ${sim.mods.rerolls <= 0 ? 'disabled' : ''} aria-label="Reroll the cards. ${sim.mods.rerolls} left">${icon('reroll')}<span>Reroll</span><b>${sim.mods.rerolls}</b></button>
          </div>
        </div>
        <div class="draft-cards">
          ${cards.map((card, index) => this.draftCardTemplate(card, index)).join('')}
        </div>
        <p class="draft-foot">Tap a card to claim it. <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> also work. <kbd>R</kbd> rerolls.</p>
      </div>`;
  }

  private summaryTemplate(sim: GameState): string {
    const result = sim.result;
    if (!result) return '';
    const stage = STAGES[result.stageIndex];
    const victory = result.outcome === 'victory';
    const endless = result.endless === true;
    const nextIndex = result.stageIndex + 1;
    const hasNext = nextIndex < STAGES.length;
    const lastStageIndex = STAGES.length - 1;
    const showEndlessOffer = !endless && victory && !hasNext && isEndlessUnlocked(this.save);
    const primaryStage = victory && hasNext ? nextIndex : result.stageIndex;
    const primaryInner = endless
      ? `<span>Try Again</span>`
      : victory && hasNext
        ? `<span class="btn-stack"><strong>Next Stage</strong><small>${STAGES[nextIndex].name}</small></span>`
        : `<span>${victory ? 'Play Again' : 'Try Again'}</span>`;
    const threatText = result.threat > 0 ? ` · Threat ${threatRoman(result.threat)}` : '';
    const kicker = endless
      ? `Endless Rift${threatText} · Wave ${result.wavesCleared + 1}`
      : victory
        ? `${stage.name}${threatText}`
        : `${stage.name}${threatText} · Wave ${result.waveReached} of ${WAVES_PER_STAGE}`;
    const combinedMult = result.baseShards > 0 ? result.shardsGained / result.baseShards : 1;
    const multLabel = result.threat > 0 ? 'stage, Threat &amp; Greed' : 'stage &amp; Greed';
    const rewardMath = `${plural(result.kills, 'kill', 'kills')} + ${plural(result.wavesCleared, 'wave', 'waves')}${victory ? ' + victory bonus' : ''} = ${result.baseShards} base · ${multLabel} ×${formatMult(combinedMult)}`;
    const oath = result.oath ? OATHS[result.oath] : null;
    const record = this.save.records[result.stageIndex];
    const newBest = victory && record.bestTime !== null && Math.abs(record.bestTime - result.duration) < 1e-6;
    const badges: string[] = [];
    if (oath) {
      badges.push(
        `<span class="oath-pill" style="--oath:${oath.color};--oath-tint:${rgba(oath.color, 0.14)}">${icon(oath.icon)}${oath.name}</span>`,
      );
    }
    if (victory && result.flawless) {
      badges.push(`<span class="medal-chip medal-flawless is-earned">${icon('shield')}Flawless</span>`);
    }
    if (newBest) {
      badges.push(`<span class="medal-chip medal-time is-earned">${icon('clock')}New best time</span>`);
    }
    if (endless) {
      const bestWave = Math.max(this.save.endlessBest ?? 0, result.wavesCleared);
      badges.push(
        `<span class="medal-chip medal-flawless is-earned">${icon('star')}${this.endlessNewBest ? 'New best' : 'Best'} · wave ${bestWave}</span>`,
      );
    }

    const title = endless ? 'The Rift Closes In' : victory ? `Stage ${result.stageIndex + 1} cleared` : 'The wall is broken';
    const wallReview = !victory ? (result.wallReview ?? null) : null;
    const emblem = endless ? 'storm' : victory ? 'crown' : 'shield';
    const summaryClass = `modal summary-modal ${endless ? 'is-endless' : victory ? 'is-victory' : 'is-defeat'}`;
    const endlessOffer = showEndlessOffer
      ? `<button class="btn-secondary btn-endless" type="button" data-action="summary-primary" data-stage="${lastStageIndex}" data-endless="true">${icon('rune')}<span>Enter the Endless Rift</span></button>`
      : '';
    const footnote = endless
      ? 'Endless Rift runs never end in victory. Your local best runs and Shards are saved on this device.'
      : 'Shards and unlocks are saved on this device. Use Settings to back up your save.';

    return `
      <div class="${summaryClass}" role="dialog" aria-modal="true" aria-labelledby="summary-title">
        <button class="summary-share" type="button" data-action="share-result" aria-label="Share result" title="Share result">${icon('share')}</button>
        <div class="summary-emblem">${icon(emblem)}</div>
        <p class="modal-kicker">${kicker}</p>
        <h2 id="summary-title">${title}</h2>
        ${badges.length > 0 ? `<div class="summary-badges">${badges.join('')}</div>` : ''}
        <div class="stat-grid">
          <div><span>Waves cleared</span><strong>${endless ? result.wavesCleared : `${result.wavesCleared}/${WAVES_PER_STAGE}`}</strong></div>
          <div><span>Enemies slain</span><strong>${result.kills}</strong></div>
          <div><span>Level reached</span><strong>${result.level}</strong></div>
          <div><span>Time</span><strong>${formatTime(result.duration)}</strong></div>
        </div>
        ${this.summaryMeterTemplate(sim)}
        ${wallReview ? this.defeatReviewTemplate(wallReview) : ''}
        ${endless ? this.endlessBestsTemplate(5, true) : ''}
        <div class="reward-box">
          <div class="reward-main">${icon('shard')}<span class="reward-amount">+${formatNumber(result.shardsGained)}</span><span class="reward-label">Arcane Shards</span></div>
          <p class="reward-detail">${rewardMath}</p>
          <p class="reward-balance">New balance: ${formatNumber(this.save.shards)} shards</p>
        </div>
        ${
          this.unlockNotice !== null
            ? `<div class="unlock-banner">${icon('star')}<span>New stage unlocked: <strong>${STAGES[this.unlockNotice].name}</strong></span></div>`
            : ''
        }
        ${
          this.threatUnlockNotice !== null
            ? `<div class="unlock-banner">${icon('skull')}<span>Threat <strong>${threatRoman(this.threatUnlockNotice)}</strong> unlocked for ${stage.name}.</span></div>`
            : ''
        }
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="summary-primary" data-stage="${primaryStage}"${endless ? ' data-endless="true"' : ''} data-autofocus>${icon(endless || !victory ? 'restart' : 'play')}${primaryInner}</button>
          ${endlessOffer}
          <button class="btn-secondary" type="button" data-action="summary-menu">${icon('home')}<span>Return to Bastion</span></button>
        </div>
        <p class="modal-footnote">${footnote}</p>
      </div>`;
  }

  private setupOathTemplate(): string {
    const setup = this.setup;
    if (!setup) return '';
    const cards = setup.oaths
      .map((id, index) => {
        const oath = OATHS[id];
        const spell = SPELLS[oath.spellId];
        return `
          <button class="oath-card" type="button" data-action="pick-oath" data-id="${id}" style="--oath:${oath.color};--oath-tint:${rgba(oath.color, 0.14)};--i:${index}" ${index === 0 ? 'data-autofocus' : ''} aria-label="${escapeHtml(oath.name)}. ${escapeHtml(oath.description)} Passive: ${escapeHtml(oath.passive)}">
            <span class="oath-medallion">${icon(oath.icon)}</span>
            <span class="oath-body">
              <span class="card-top"><span class="card-tag">Oath ${index + 1}</span><span class="card-level">${icon(spell.icon)}${spell.name}</span></span>
              <strong class="oath-name">${escapeHtml(oath.name)}</strong>
              <span class="oath-passive">${escapeHtml(oath.passive)}</span>
              <span class="oath-desc">${escapeHtml(oath.description)}</span>
            </span>
            <span class="card-key" aria-hidden="true">${index + 1}</span>
          </button>`;
      })
      .join('');
    return `
      <div class="modal setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-title">
        <div class="modal-emblem">${icon('sword')}</div>
        <p class="modal-kicker">${setup.endless ? 'Endless Rift' : `${STAGES[setup.stage].name}${setup.threat > 0 ? ` · Threat ${threatRoman(setup.threat)}` : ''}`}</p>
        <h2 id="setup-title">Choose your Oath</h2>
        <p class="setup-sub">Your Oath shapes this run. It grants a signature spell, a passive bonus, and more drafts that match its theme.</p>
        <div class="oath-list">${cards}</div>
        ${setup.endless ? this.endlessBestsTemplate(5, true) : ''}
        <div class="modal-actions">
          <button class="btn-ghost" type="button" data-action="close-setup">${icon('close')}<span>Cancel</span></button>
        </div>
        <p class="setup-foot">Tap an Oath. <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> also work.</p>
      </div>`;
  }

  private spellOptions(): SpellId[] {
    return SPELL_IDS.filter((id) => id !== 'arcaneBolt');
  }

  private setupSpellTemplate(): string {
    const options = this.spellOptions();
    const oathSpell = this.setup?.oath ? OATHS[this.setup.oath].spellId : null;
    const cards = options
      .map((id, index) => {
        const cfg = SPELLS[id];
        // The Oath already grants its spell. Picking it here upgrades it to level 2.
        const upgrade = id === oathSpell;
        const upgradeName = cfg.upgradeNames[0] ?? '';
        const upgradeDesc = cfg.upgradeDescriptions[0] ?? '';
        const tag = upgrade ? 'Oath spell upgrade' : cfg.role;
        const levelText = upgrade ? 'Level 1 → 2' : 'Level 1';
        const desc = upgrade ? `${upgradeName}: ${upgradeDesc}` : cfg.description;
        const aria = upgrade
          ? `${cfg.name}: Oath spell upgrade to Level 2. ${upgradeName}. ${upgradeDesc}`
          : `${cfg.name}: ${cfg.description}`;
        return `
          <button class="spell-choice${upgrade ? ' is-upgrade' : ''}" type="button" data-action="pick-second-spell" data-id="${id}" style="--card-accent:${cfg.color};--card-tint:${rgba(cfg.color, 0.15)};--i:${index}" ${index === 0 ? 'data-autofocus' : ''} aria-label="${escapeHtml(aria)}">
            <span class="card-medallion">${icon(cfg.icon)}</span>
            <span class="card-body">
              <span class="card-top"><span class="card-tag">${escapeHtml(tag)}</span><span class="card-level">${levelText}</span></span>
              <strong class="card-title">${escapeHtml(cfg.name)}</strong>
              <span class="card-desc">${escapeHtml(desc)}</span>
            </span>
            <span class="card-key" aria-hidden="true">${index + 1}</span>
          </button>`;
      })
      .join('');
    return `
      <div class="modal setup-modal" role="dialog" aria-modal="true" aria-labelledby="setup-spell-title">
        <div class="modal-emblem">${icon('crit')}</div>
        <p class="modal-kicker">${this.setup?.endless ? 'Endless Rift · Focused Attunement' : 'Focused Attunement'}</p>
        <h2 id="setup-spell-title">Choose your second spell</h2>
        <p class="setup-sub">You start every run with Arcane Bolt and this spell. Your Oath adds its own spell too. Pick your Oath's spell to upgrade it to Level 2.</p>
        <div class="spell-choices">${cards}</div>
        <div class="modal-actions">
          <button class="btn-ghost" type="button" data-action="close-setup">${icon('close')}<span>Cancel</span></button>
        </div>
        <p class="setup-foot">Tap a spell. <kbd>1</kbd>–<kbd>${options.length}</kbd> also work.</p>
      </div>`;
  }

  private stagesTemplate(): string {
    const selected = this.save.selectedStage;
    const unlockedMax = this.save.unlockedStage;
    const tiles = STAGES.map((stage, i) => {
      const unlocked = i <= unlockedMax;
      const cleared = this.save.bestWave[i] >= WAVES_PER_STAGE;
      const threat = this.save.records[i]?.threatCleared ?? -1;
      const classes = ['stage-tile'];
      if (i === selected) classes.push('is-active');
      if (!unlocked) classes.push('is-locked');
      else if (cleared) classes.push('is-cleared');
      const mark = !unlocked
        ? icon('lock')
        : cleared
          ? `${icon('check')}${threat >= 1 ? `<em>${threatRoman(threat)}</em>` : ''}`
          : '';
      return `<button class="${classes.join(' ')}" type="button" data-action="pick-stage" data-index="${i}" ${unlocked ? '' : 'disabled'} aria-label="Stage ${i + 1}: ${escapeHtml(stage.name)}${unlocked ? '' : ' (locked)'}"${i === selected ? ' aria-current="true"' : ''}>
        <span class="stage-tile-num">${i + 1}</span>
        <span class="stage-tile-mark">${mark}</span>
      </button>`;
    }).join('');
    const stage = STAGES[selected];
    return `
      <div class="modal stages-modal" role="dialog" aria-modal="true" aria-labelledby="stages-title">
        <div class="modal-emblem">${icon('crown')}</div>
        <p class="modal-kicker">${unlockedMax + 1} of ${STAGES.length} stages unlocked</p>
        <h2 id="stages-title">Choose a stage</h2>
        <p class="setup-sub">${escapeHtml(stage.name)} · ${escapeHtml(stage.tagline)}</p>
        <div class="stage-grid">${tiles}</div>
        <p class="stage-grid-legend">${icon('lock')}<span>Locked</span>${icon('check')}<span>Cleared</span><b>I–V</b><span>Threat cleared</span></p>
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="close-modal" data-autofocus>${icon('check')}<span>Got it</span></button>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Rule + Threat sheets, Archive, Ascension, Endless bests             */
  /* ------------------------------------------------------------------ */

  private openRuleSheet(rule: StageRuleId): void {
    if (this.screen === 'game') return;
    const stage = STAGES[this.save.selectedStage];
    const threat = Math.min(
      this.save.selectedThreat,
      maxSelectableThreat(this.save, this.save.selectedStage),
    );
    this.infoRule = rule;
    this.infoStacks = Math.max(1, ruleStacks(stage.rules, threat, rule));
    this.modal = 'ruleSheet';
    this.renderModal();
  }

  private openThreatSheet(): void {
    if (this.screen === 'game') return;
    this.modal = 'threatSheet';
    this.renderModal();
  }

  private ruleSheetTemplate(): string {
    const rule = this.infoRule;
    if (!rule) return '';
    const def = STAGE_RULES[rule];
    const stacks = this.infoStacks;
    const stackNote =
      stacks > 1
        ? `Stacks ×${stacks}: this rule applies once from the stage and once from Threat.`
        : 'Applies once in this run.';
    return `
      <div class="modal info-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-head">
          <span class="sheet-icon">${icon(def.icon)}</span>
          <div class="sheet-title-wrap">
            <p class="modal-kicker">Foe rule</p>
            <h2 id="sheet-title">${escapeHtml(def.name)}${stacks > 1 ? ` ×${stacks}` : ''}</h2>
          </div>
          <button class="sheet-close" type="button" data-action="close-modal" data-autofocus aria-label="Close">${icon('close')}</button>
        </div>
        <p class="sheet-desc">${escapeHtml(def.description)}</p>
        <p class="sheet-note">${stackNote}</p>
        <button class="btn-secondary sheet-ok" type="button" data-action="close-modal">${icon('check')}<span>Got it</span></button>
      </div>`;
  }

  private threatSheetTemplate(): string {
    const selected = this.save.selectedStage;
    const stage = STAGES[selected];
    const maxThreat = maxSelectableThreat(this.save, selected);
    const threat = Math.min(this.save.selectedThreat, maxThreat);
    const activeThreatRules = threat > 0 ? threatRulesFor(threat) : [];
    const rows =
      activeThreatRules.length > 0
        ? activeThreatRules
            .map((rule) => {
              const def = STAGE_RULES[rule];
              const stacks = ruleStacks(stage.rules, threat, rule);
              return `<div class="sheet-rule">${icon(def.icon)}<div><strong>${escapeHtml(def.name)}${stacks > 1 ? ` ×${stacks}` : ''}</strong><span>${escapeHtml(def.description)}</span></div></div>`;
            })
            .join('')
        : THREAT_RULES.map((rule, index) => {
            const def = STAGE_RULES[rule];
            return `<div class="sheet-rule">${icon(def.icon)}<div><strong>${threatRoman(index + 1)} · ${escapeHtml(def.name)}</strong><span>${escapeHtml(def.description)}</span></div></div>`;
          }).join('');
    const hint =
      maxThreat === 0
        ? 'Clear this stage to unlock Threat I.'
        : threat >= THREAT_STEPS
          ? `Threat ${threatRoman(threat)} is the top step for this stage.`
          : `Up to Threat ${threatRoman(maxThreat)} is open. Raise Threat to ${threatRoman(threat + 1)} for harder foes, more shards and extra rules.`;
    return `
      <div class="modal info-sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div class="sheet-handle" aria-hidden="true"></div>
        <div class="sheet-head">
          <span class="sheet-icon">${icon('skull')}</span>
          <div class="sheet-title-wrap">
            <p class="modal-kicker">${escapeHtml(stage.name)}</p>
            <h2 id="sheet-title">Threat ${threatRoman(threat)}</h2>
          </div>
          <button class="sheet-close" type="button" data-action="close-modal" data-autofocus aria-label="Close">${icon('close')}</button>
        </div>
        <div class="sheet-stats">
          <div><span>Enemy HP</span><strong>×${formatMult(threatHpMult(threat))}</strong></div>
          <div><span>Enemy damage</span><strong>×${formatMult(threatDmgMult(threat))}</strong></div>
          <div><span>Shards</span><strong>×${formatMult(threatShardMult(threat))}</strong></div>
        </div>
        <p class="sheet-sub">Each Threat step adds one foe rule. A rule that is already on the stage stacks with it.</p>
        <h3 class="sheet-section">${activeThreatRules.length > 0 ? `Foe rules at Threat ${threatRoman(threat)}` : 'Threat steps and their foe rules'}</h3>
        <div class="sheet-rules">${rows}</div>
        <p class="sheet-note">${hint}</p>
        <button class="btn-secondary sheet-ok" type="button" data-action="close-modal">${icon('check')}<span>Got it</span></button>
      </div>`;
  }

  private endlessBestsTemplate(limit = 5, showEmpty = false): string {
    const bests = (this.save.endlessBests ?? []).slice(0, limit);
    if (bests.length === 0) {
      if (!showEmpty) return '';
      return `<div class="endless-bests"><p class="endless-bests-title">Local bests</p><p class="endless-bests-empty">No Endless Rift runs yet. Set the first record.</p></div>`;
    }
    const items = bests
      .map((entry, index) => {
        const oath = entry.oath ? OATHS[entry.oath].name.replace('Oath of ', '') : 'No Oath';
        const when =
          entry.date > 0
            ? new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
            : '';
        return `<li><b>#${index + 1}</b><span>Wave ${entry.wave}</span><small>${escapeHtml(oath)}${when ? ` · ${escapeHtml(when)}` : ''}</small></li>`;
      })
      .join('');
    return `<div class="endless-bests"><p class="endless-bests-title">Local bests</p><ol>${items}</ol></div>`;
  }

  private codexTemplate(animate: boolean): string {
    const counts = codexCounts(this.save.codex);
    const tab = this.codexTab;
    const tabs: Array<{ id: CodexTab; label: string; iconName: string; seen: number; total: number }> = [
      { id: 'foes', label: 'Foes', iconName: 'skull', seen: counts.foes, total: FOE_IDS.length },
      { id: 'rules', label: 'Rules', iconName: 'rune', seen: counts.rules, total: CODEX_RULE_IDS.length },
      { id: 'bosses', label: 'Bosses', iconName: 'crown', seen: counts.bosses, total: ALL_BOSS_KEYS.length },
      { id: 'spells', label: 'Spells', iconName: 'bolt', seen: counts.spells, total: CODEX_SPELL_IDS.length },
    ];
    const tabBar = tabs
      .map(
        (item) =>
          `<button class="codex-tab ${item.id === tab ? 'is-active' : ''}" type="button" role="tab" data-action="codex-tab" data-tab="${item.id}" aria-selected="${item.id === tab}">${icon(item.iconName)}<span>${item.label}</span><b>${item.seen}/${item.total}</b></button>`,
      )
      .join('');
    const left = counts.total - counts.seen;
    return `
      <section class="screen sub-screen codex-screen ${animate ? '' : 'no-enter'}">
        ${this.updateBannerTemplate()}
        <header class="sub-header">
          <button class="icon-btn" type="button" data-screen="menu" aria-label="Back to Bastion">${icon('back')}</button>
          <div class="sub-title"><p class="sub-kicker">Reference &amp; collection</p><h1>Archive</h1></div>
          <div class="codex-progress" aria-label="${counts.seen} of ${counts.total} discovered"><b>${counts.seen}</b><span>/${counts.total}</span></div>
        </header>
        <p class="sub-lead">Every foe, rule, boss and spell you have met. ${left > 0 ? `${left} left to find.` : 'The Archive is complete.'}</p>
        <div class="codex-tabs" role="tablist" aria-label="Archive sections">${tabBar}</div>
        <div class="codex-list">${this.codexEntriesTemplate(tab)}</div>
      </section>`;
  }

  private codexEntriesTemplate(tab: CodexTab): string {
    const codex = this.save.codex;
    const lockedBlock = (count: number): string => {
      if (count <= 0) return '';
      const tiles = Array.from({ length: count }, () => `<span class="codex-locked-tile">${icon('lock')}</span>`).join('');
      return `<section class="codex-locked" aria-label="${count} not yet found"><p class="codex-locked-note">${count} not yet found</p><div class="codex-locked-grid" aria-hidden="true">${tiles}</div></section>`;
    };
    if (tab === 'foes') {
      const seen = new Set(codex.foeIds);
      const cards: string[] = [];
      let locked = 0;
      for (const id of FOE_IDS) {
        const cfg = ENEMIES[id];
        if (!seen.has(id)) {
          locked += 1;
          continue;
        }
        const tags = [
          cfg.ranged ? '<span>Ranged</span>' : '',
          cfg.support ? `<span>${cfg.allyWardPct ? 'Support · shields allies' : 'Healer'}</span>` : '',
          cfg.suicide ? '<span>Bursts on wall</span>' : '',
          cfg.blinkEvery ? '<span>Blinks</span>' : '',
          cfg.shieldPct ? '<span>Rune shield</span>' : '',
          cfg.birthEvery ? '<span>Summons imps</span>' : '',
        ].join('');
        cards.push(`<article class="codex-entry"><div class="codex-entry-head"><span class="codex-portrait" aria-hidden="true"><canvas class="codex-art" data-codex-art="foe:${id}" width="144" height="144"></canvas><span class="codex-portrait-badge">${icon('skull')}</span></span><div><h3>${escapeHtml(cfg.name)}</h3><p>${escapeHtml(cfg.description)}</p></div></div><div class="codex-stats"><span>HP <b>${cfg.hp}</b></span><span>Damage <b>${cfg.damage}</b></span><span>Speed <b>${cfg.speed}</b></span>${tags}</div></article>`);
      }
      return cards.join('') + lockedBlock(locked);
    }
    if (tab === 'rules') {
      const seen = new Set(codex.ruleIds);
      const cards: string[] = [];
      let locked = 0;
      for (const rule of CODEX_RULE_IDS) {
        const def = STAGE_RULES[rule];
        if (!seen.has(rule)) {
          locked += 1;
          continue;
        }
        cards.push(`<article class="codex-entry codex-rule"><div class="codex-entry-head"><span class="codex-emblem">${icon(def.icon)}</span><div><h3>${escapeHtml(def.name)}</h3><p>${escapeHtml(def.description)}</p></div></div></article>`);
      }
      return cards.join('') + lockedBlock(locked);
    }
    if (tab === 'bosses') {
      const seen = new Set(codex.bossKeys);
      const cards: string[] = [];
      let locked = 0;
      ALL_BOSS_KEYS.forEach((key, index) => {
        if (!seen.has(key)) {
          locked += 1;
          return;
        }
        const stageIndex = Math.floor(index / 2);
        const tier: 'mini' | 'final' = index % 2 === 0 ? 'mini' : 'final';
        const stage = STAGES[stageIndex];
        const kind = tier === 'mini' ? 'Mini-boss' : 'Final boss';
        const name = tier === 'mini' ? stage.miniBossName : stage.bossName;
        const kits = [stage.bossKits[tier], stage.bossKits.phase2, stage.bossKits.phase3];
        const arts: string[] = [];
        for (const kit of kits) {
          for (const ability of kit) {
            if (ability.kind === 'enrage') continue;
            const label = ability.name ?? ability.kind;
            if (!arts.includes(label)) arts.push(label);
          }
        }
        cards.push(`<article class="codex-entry"><div class="codex-entry-head"><span class="codex-portrait is-boss" aria-hidden="true"><canvas class="codex-art" data-codex-art="boss:${stageIndex}:${tier}" width="144" height="144"></canvas><span class="codex-portrait-badge">${icon('crown')}</span></span><div><h3>${escapeHtml(name)}</h3><p>Stage ${stageIndex + 1} · ${escapeHtml(stage.name)} · ${kind}</p></div></div><div class="codex-stats">${arts.map((art) => `<span>${escapeHtml(art)}</span>`).join('')}</div></article>`);
      });
      return cards.join('') + lockedBlock(locked);
    }
    const seen = new Set(codex.spellIds);
    const cards: string[] = [];
    let locked = 0;
    for (const id of CODEX_SPELL_IDS) {
      const cfg = SPELLS[id];
      if (!seen.has(id)) {
        locked += 1;
        continue;
      }
      cards.push(`<article class="codex-entry"><div class="codex-entry-head"><span class="codex-emblem" style="--spell:${cfg.color};background:${rgba(cfg.color, 0.14)};border-color:${rgba(cfg.color, 0.32)};color:${cfg.color}">${icon(cfg.icon)}</span><div><h3>${escapeHtml(cfg.name)}<em class="codex-role">${escapeHtml(cfg.role)}</em></h3><p>${escapeHtml(cfg.description)}</p></div></div><div class="codex-evos"><div><span>Evolution A</span><strong>${escapeHtml(cfg.upgradeNames[3])}</strong><p>${escapeHtml(cfg.upgradeDescriptions[3])}</p></div><div><span>Evolution B</span><strong>${escapeHtml(cfg.altEvolution.name)}</strong><p>${escapeHtml(cfg.altEvolution.description)}</p></div></div></article>`);
    }
    return cards.join('') + lockedBlock(locked);
  }

  private workshopLinkSub(): string {
    const nextUp = affordableUpgrade(this.save);
    if (nextUp) return `Next: ${nextUp.def.name} · ${formatNumber(nextUp.cost)}`;
    if (ascensionUnlocked(this.save.upgrades)) {
      const level = clamp(Math.round(this.save.ascension ?? 0), 0, ASCENSION_MAX);
      const pending = pendingAscensionPerks(level, this.save.ascensionPerks ?? []);
      if (pending > 0) return `Ascension Lv ${level} · ${pending} perk ${pending === 1 ? 'choice' : 'choices'} ready`;
      if (level >= ASCENSION_MAX) return 'Workshop complete';
      return `Ascension Lv ${level} · ${formatNumber(ascensionCost(level))}`;
    }
    return 'Permanent upgrades';
  }

  private ascensionCardTemplate(): string {
    const level = clamp(Math.round(this.save.ascension ?? 0), 0, ASCENSION_MAX);
    const unlocked = ascensionUnlocked(this.save.upgrades);
    const maxed = level >= ASCENSION_MAX;
    const cost = ascensionCost(level);
    const affordable = unlocked && !maxed && this.save.shards >= cost;
    const owned = this.save.ascensionPerks ?? [];
    const pending = pendingAscensionPerks(level, owned);
    const ownedChips = owned
      .filter((id) => ASCENSION_PERK_BY_ID[id])
      .map((id) => {
        const perk = ASCENSION_PERK_BY_ID[id];
        return `<span class="perk-chip" title="${escapeHtml(perk.description)}">${icon(perk.icon)}<span>${escapeHtml(perk.name)}</span></span>`;
      })
      .join('');
    let perkBlock = '';
    if (unlocked) {
      const nextAt = Math.min(ASCENSION_MAX, (owned.length + 1) * ASCENSION_PERK_EVERY);
      const nextText =
        owned.length >= ASCENSION_PERKS.length
          ? 'All perks chosen.'
          : pending > 0
            ? `${pending} perk ${pending === 1 ? 'choice' : 'choices'} ready.`
            : owned.length >= ascensionPerkSlots(level)
              ? `Next perk at Ascension ${nextAt}.`
              : `Perk choices available: ${pending} pending.`;
      const action =
        pending > 0
          ? `<button class="btn-secondary perk-choose-btn" type="button" data-action="open-ascension-perks">${icon('gift')}<span>Choose perk${pending > 1 ? ` (${pending})` : ''}</span></button>`
          : '';
      perkBlock = `
        <div class="ascension-perks">
          <div class="ascension-perks-head"><span>Ascension perks</span><b>${pending > 0 ? `${pending} pending` : `${owned.length} chosen`}</b></div>
          ${ownedChips ? `<div class="perk-chips">${ownedChips}</div>` : '<p class="perk-empty">No perks chosen yet. Every fifth Ascension level offers a choice of three.</p>'}
          <p class="perk-next">${nextText}</p>
          ${action}
        </div>`;
    }
    return `
      <section class="ascension-card ${unlocked ? '' : 'is-locked'} ${maxed ? 'is-maxed' : ''}" aria-label="Ascension">
        <div class="ascension-head">
          <span class="ascension-medallion">${icon('star')}</span>
          <div class="ascension-title">
            <h2>Ascension</h2>
            <p>The second track. Each level grants permanent power for every run.</p>
          </div>
          <span class="upgrade-level">Lv ${level} / ${ASCENSION_MAX}</span>
        </div>
        <p class="ascension-value">${ascensionValueText(level)}</p>
        ${perkBlock}
        ${
          !unlocked
            ? `<div class="ascension-lock">${icon('lock')}<span>Complete every Workshop upgrade to unlock Ascension.</span></div>`
            : maxed
              ? `<div class="ascension-lock is-done">${icon('check')}<span>Ascension complete. The rift has no more to give.</span></div>`
              : `<button class="btn-buy ascension-buy" type="button" data-action="buy-ascension" ${affordable ? '' : 'disabled'} aria-label="Buy Ascension level ${level + 1} for ${formatNumber(cost)} Shards">${icon('shard')}<span>${formatNumber(cost)}</span><small>Ascend · Lv ${level + 1}</small></button>`
        }
      </section>`;
  }

  private buyAscension(): void {
    const level = clamp(Math.round(this.save.ascension ?? 0), 0, ASCENSION_MAX);
    if (!ascensionUnlocked(this.save.upgrades) || level >= ASCENSION_MAX) {
      this.audio.play('deny');
      return;
    }
    const cost = ascensionCost(level);
    if (this.save.shards < cost) {
      this.audio.play('deny');
      return;
    }
    this.save.shards -= cost;
    this.save.ascension = level + 1;
    persistSave(this.save);
    this.audio.play('buy');
    if (pendingAscensionPerks(this.save.ascension, this.save.ascensionPerks ?? []) > 0) {
      this.openPerkChoice();
    } else {
      this.renderScreen(false, true);
    }
  }

  /** Opens the Ascension perk choice modal with three fresh offers. */
  private openPerkChoice(): void {
    if (pendingAscensionPerks(this.save.ascension, this.save.ascensionPerks ?? []) <= 0) {
      this.showToast('No Ascension perk choices are pending.', 'info');
      return;
    }
    this.perkOffers = ascensionPerkOffers(this.save.ascension, this.save.ascensionPerks ?? [], 3);
    if (this.perkOffers.length === 0) return;
    this.modal = 'ascensionPerk';
    if (this.screen === 'workshop') this.renderScreen(false, true);
    this.renderModal();
  }

  /** Claims one offered Ascension perk. Keeps the modal open while choices remain. */
  private pickAscensionPerk(id: AscensionPerkId | undefined): void {
    if (this.modal !== 'ascensionPerk' || !id) return;
    const offer = this.perkOffers.find((perk) => perk.id === id);
    const owned = this.save.ascensionPerks ?? [];
    if (!offer || owned.includes(id) || pendingAscensionPerks(this.save.ascension, owned) <= 0) {
      this.audio.play('deny');
      return;
    }
    this.save.ascensionPerks = [...owned, id];
    persistSave(this.save);
    this.audio.play('buy');
    this.showToast(`Perk chosen: ${offer.name}.`, 'success');
    const remaining = pendingAscensionPerks(this.save.ascension, this.save.ascensionPerks);
    if (remaining > 0) {
      const next = ascensionPerkOffers(this.save.ascension, this.save.ascensionPerks, 3);
      if (next.length > 0) {
        this.perkOffers = next;
        if (this.screen === 'workshop') this.renderScreen(false, true);
        this.modal = 'ascensionPerk';
        this.renderModal();
        return;
      }
    }
    this.perkOffers = [];
    this.modal = null;
    this.renderModal();
    if (this.screen !== 'game') this.renderScreen(false, true);
  }

  private persistCodexChange(changed: boolean): void {
    if (changed) persistSave(this.save);
  }

  private recordCodexForRun(sim: GameState): void {
    let changed = false;
    for (const rule of runRules(sim)) changed = recordRule(this.save.codex, rule) || changed;
    for (const rule of threatRulesFor(sim.threat)) changed = recordRule(this.save.codex, rule) || changed;
    for (const equipped of sim.spells) {
      changed = recordSpell(this.save.codex, equipped.id) || changed;
    }
    if (changed) persistSave(this.save);
  }

  private howtoTemplate(): string {
    return `
      <div class="modal howto-modal" role="dialog" aria-modal="true" aria-labelledby="howto-title">
        <div class="howto-bar">
          <div class="howto-bar-title">
            <p class="modal-kicker">Rules &amp; tips</p>
            <h2 id="howto-title">How to play</h2>
          </div>
          <button class="sheet-close" type="button" data-action="close-modal" data-autofocus aria-label="Close guide">${icon('close')}</button>
        </div>
        <div class="howto-body">
          <section class="howto-group" aria-labelledby="howto-group-run">
            <h3 id="howto-group-run">The run</h3>
            <ul class="how-list how-list-full">
              <li>${icon('bolt')}<span><b>Spells cast on their own.</b> Kills give experience. Each level-up offers three cards: new spells, spell upgrades, or boons. There are eight spells, and you can carry four.</span></li>
              <li>${icon('star')}<span><b>Level 5 spells evolve.</b> Each spell offers two Evolution choices at level 5, such as piercing bolts or a searing flare. Pick one. One-time boons never appear twice in a run.</span></li>
              <li>${icon('sword')}<span><b>Six Oaths.</b> Each new run offers three Oaths, including a new stage started from the run summary. An Oath grants its spell and passive, and matching boons appear more often. With Focused Attunement, pick your Oath's spell as your second spell to start it at Level 2.</span></li>
              <li>${icon('crit')}<span><b>Priority target.</b> Tap an enemy to aim your spells at it. Tap it again to clear the mark.</span></li>
              <li>${icon('crit')}<span><b>Spell stats and damage meter.</b> Tap a spell orb at the bottom of the screen during a run to see its current damage, cooldown, crit rate, upgrades, and damage share. The meter button in the HUD shows damage and DPS by source. Both pause the run while you look.</span></li>
              <li>${icon('reroll')}<span><b>Rerolls.</b> Reroll redraws all three cards. You gain rerolls from Foresight, Second Thoughts boons, and some Oaths' drafts.</span></li>
            </ul>
          </section>
          <section class="howto-group" aria-labelledby="howto-group-stages">
            <h3 id="howto-group-stages">Stages and foes</h3>
            <ul class="how-list how-list-full">
              <li>${icon('crown')}<span><b>Thirty stages.</b> Each stage has twenty waves and three boss fights: a mini-boss at waves 5 and 15, then the stage boss at wave 20. Clear a stage to unlock the next. Stage 30 ends the rift and opens the Endless Rift.</span></li>
              <li>${icon('rune')}<span><b>Stage rules.</b> Some stages add a rule, such as Frenzy, Rift Ward, Rift Step, Twin Volley, Leeching or Drowned. Tap a rule chip on the stage card to read what it does.</span></li>
              <li>${icon('skull')}<span><b>Boss phases.</b> Bosses change at 66% and 33% health. Each change adds a new art, such as a wall curse or a portal. A boss stops and a ring closes under it before an attack lands. Move your mark or hold your wall heal.</span></li>
              <li>${icon('shield')}<span><b>Know your foes.</b> Knights shrug off bolts and frost. Cinder Husks burst on the wall. Tide Acolytes heal nearby foes. Rift Stalkers blink forward. Rift Broods split in two, and Rift Wraiths heal when they strike the wall. Rift Bulwarks carry a rune shield that must be broken. Dread Bannerets stop in the back line and wrap nearby allies in rune shields. Rift Matrons stop in the back and birth Swarm Imps until you kill them.</span></li>
              <li>${icon('medal')}<span><b>Medals and Threats.</b> Clear a stage for the Cleared medal. Lose no Wall HP for Flawless. Each cleared Threat level (I–V) unlocks the next for more shards. Every Threat step adds one foe rule: I Frenzy, II Leeching, III Rift Ward, IV Drowned, V Twin Volley. Tap the info button beside Threat to read them.</span></li>
            </ul>
          </section>
          <section class="howto-group" aria-labelledby="howto-group-further">
            <h3 id="howto-group-further">Going further</h3>
            <ul class="how-list how-list-full">
              <li>${icon('storm')}<span><b>Endless Rift.</b> Clear Stage 30 to open the Endless Rift. Waves never stop. Every five waves brings one change: a new stage rule, a new boss art, or a choice of one boon. Your local best runs are saved.</span></li>
              <li>${icon('wall')}<span><b>Workshop and Ascension.</b> Shards buy permanent upgrades for every run. Once every upgrade is maxed, Ascension levels give shards a new use. Every fifth Ascension level lets you pick one permanent Ascension perk from three choices. Your run is saved between waves.</span></li>
              <li>${icon('skull')}<span><b>Defeat review.</b> After a loss, the summary shows which foes reached the wall, the wave that hurt most, and one tip to try next time.</span></li>
            </ul>
          </section>
          <section class="howto-group" aria-labelledby="howto-group-records">
            <h3 id="howto-group-records">Records &amp; comfort</h3>
            <ul class="how-list how-list-full">
              <li>${icon('medal')}<span><b>Records and sharing.</b> The Records screen keeps career totals, win rates by Oath and spell, and your last 20 runs. Use Share on the results screen to send a picture card, or Share on a run or your career to send a short text summary.</span></li>
              <li>${icon('settings')}<span><b>Display &amp; comfort.</b> Settings has text size, high contrast, reduced effects, a battery saver with a 30 fps cap, and shape cues that add bold shapes to enemy shots and boss warnings.</span></li>
              <li>${icon('archive')}<span><b>Archive.</b> The Archive on the main menu lists the foes, rules, bosses and spells you have met. Fill it to track your collection.</span></li>
            </ul>
          </section>
        </div>
        <div class="howto-foot">
          <button class="btn-primary" type="button" data-action="close-modal">${icon('check')}<span>Got it</span></button>
        </div>
      </div>`;
  }

  private saveLoadTemplate(): string {
    return `
      <div class="modal save-load-modal" role="dialog" aria-modal="true" aria-labelledby="save-load-title">
        <div class="modal-emblem">${icon('archive')}</div>
        <p class="modal-kicker">Backup &amp; restore</p>
        <h2 id="save-load-title">Save/Load</h2>
        <div class="save-load-section">
          <h3>Back up your save</h3>
          <p>Copy this text and keep it safe, or paste it into Arcane Bastion on another device.</p>
          <label class="field-label" for="export-box">Save data (JSON)</label>
          <textarea id="export-box" class="save-box" rows="4" readonly spellcheck="false" aria-label="Exported save data">${escapeHtml(exportSave(this.save))}</textarea>
          <button class="btn-secondary" type="button" data-action="copy-save">${icon('copy')}<span>Copy save</span></button>
        </div>
        <div class="save-load-section">
          <h3>Restore a save</h3>
          <p>Paste a backup and import it. This replaces your current progress.</p>
          <label class="field-label" for="import-box">Backup JSON</label>
          <textarea id="import-box" class="save-box" rows="3" spellcheck="false" placeholder="Paste your backup here" aria-label="Backup JSON to import"></textarea>
          <p class="form-msg" id="import-msg" role="status"></p>
          <button class="btn-secondary btn-import" type="button" data-action="import-save">${icon('install')}<span>Import save</span></button>
        </div>
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="close-modal">${icon('check')}<span>Close</span></button>
        </div>
      </div>`;
  }

  private installHelpTemplate(): string {
    return `
      <div class="modal install-help" role="dialog" aria-modal="true" aria-labelledby="install-title">
        <div class="modal-emblem">${icon('phone')}</div>
        <p class="modal-kicker">Install Arcane Bastion</p>
        <h2 id="install-title">Add to Home Screen</h2>
        <ol class="install-steps">
          <li><b>iPhone &amp; iPad (Safari):</b> tap the Share button, scroll down, tap <b>Add to Home Screen</b>, then tap <b>Add</b>.</li>
          <li><b>Android (Chrome):</b> open the browser menu and tap <b>Install app</b> or <b>Add to Home screen</b>.</li>
        </ol>
        <p class="modal-footnote">The installed app opens full screen and works offline.</p>
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="close-modal" data-autofocus>${icon('check')}<span>Got it</span></button>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering screens + modals                                          */
  /* ------------------------------------------------------------------ */

  private applyTheme(stageIndex: number): void {
    const theme = STAGES[clamp(stageIndex, 0, STAGES.length - 1)].theme;
    this.device.style.setProperty('--accent', theme.accent);
    this.device.style.setProperty('--accent-soft', theme.accentSoft);
    this.device.style.setProperty('--moon', theme.moon);
  }

  private showScreen(name: Exclude<ScreenName, 'game'>): void {
    this.sim = null;
    this.paused = false;
    this.pauseReason = 'manual';
    this.modal = null;
    this.detailIndex = null;
    this.infoRule = null;
    this.setup = null;
    this.resultShown = false;
    this.unlockNotice = null;
    this.threatUnlockNotice = null;
    this.endlessNewBest = false;
    this.modalRoot.innerHTML = '';
    this.modalOpener = null;
    this.screen = name;
    this.hudEl.hidden = true;
    this.device.classList.remove('in-game');
    this.renderer.resetFx();
    this.renderer.setMenuStage(this.save.selectedStage);
    this.applyTheme(this.save.selectedStage);
    this.runSnapshot = loadRunFromStorage();
    this.renderScreen(true);
    this.queueGuidanceTips();
  }

  private renderScreen(animate = true, preserveScroll = false): void {
    if (this.screen === 'game') {
      this.screenRoot.hidden = true;
      this.screenRoot.innerHTML = '';
      return;
    }
    const previousScroll = preserveScroll
      ? (this.screenRoot.querySelector<HTMLElement>('.screen')?.scrollTop ?? 0)
      : 0;
    let html: string;
    if (this.screen === 'menu') html = this.menuTemplate(animate);
    else if (this.screen === 'workshop') html = this.workshopTemplate(animate);
    else if (this.screen === 'records') html = this.recordsTemplate(animate);
    else if (this.screen === 'codex') html = this.codexTemplate(animate);
    else html = this.settingsTemplate(animate);
    this.screenRoot.hidden = false;
    this.screenRoot.innerHTML = html;
    if (preserveScroll) {
      const el = this.screenRoot.querySelector<HTMLElement>('.screen');
      if (el) el.scrollTop = previousScroll;
    }
    this.updateInstallButton();
    this.syncUpdateUi();
    if (this.screen === 'codex') paintCodexArt(this.screenRoot);
  }

  private renderModal(): void {
    const wasOpen = this.modalRoot.firstElementChild !== null;
    if (this.modal === null) {
      this.modalRoot.innerHTML = '';
      this.restoreModalOpener(wasOpen);
      return;
    }
    let content = '';
    if (this.modal === 'pause' && this.sim) content = this.pauseTemplate(this.sim);
    else if (this.modal === 'draft' && this.sim) content = this.draftTemplate(this.sim);
    else if (this.modal === 'summary' && this.sim) content = this.summaryTemplate(this.sim);
    else if (this.modal === 'setupOath') content = this.setupOathTemplate();
    else if (this.modal === 'setupSpell') content = this.setupSpellTemplate();
    else if (this.modal === 'howto') content = this.howtoTemplate();
    else if (this.modal === 'saveLoad') content = this.saveLoadTemplate();
    else if (this.modal === 'runDetail') content = this.runDetailTemplate();
    else if (this.modal === 'installHelp') content = this.installHelpTemplate();
    else if (this.modal === 'stages') content = this.stagesTemplate();
    else if (this.modal === 'ruleSheet') content = this.ruleSheetTemplate();
    else if (this.modal === 'threatSheet') content = this.threatSheetTemplate();
    else if (this.modal === 'spellInfo' && this.sim && this.infoSpell) content = this.spellSheetTemplate(this.sim, this.infoSpell);
    else if (this.modal === 'ascensionPerk') content = this.ascensionPerkTemplate();
    if (content === '') {
      this.modalRoot.innerHTML = '';
      this.restoreModalOpener(wasOpen);
      return;
    }
    if (!wasOpen) {
      const active = document.activeElement;
      this.modalOpener =
        active instanceof HTMLElement && active !== document.body && this.device.contains(active) ? active : null;
    }
    this.modalRoot.innerHTML = `<div class="modal-layer" data-modal-layer>${content}</div>`;
    requestAnimationFrame(() => {
      const target =
        this.modalRoot.querySelector<HTMLElement>('[data-autofocus]') ??
        this.modalRoot.querySelector<HTMLElement>('.modal button');
      target?.focus({ preventScroll: true });
    });
  }

  /** Returns focus to the element that opened the dialog, then forgets it. */
  private restoreModalOpener(wasOpen: boolean): void {
    const opener = this.modalOpener;
    this.modalOpener = null;
    if (!wasOpen || !opener || !opener.isConnected) return;
    if (opener instanceof HTMLButtonElement && opener.disabled) return;
    opener.focus({ preventScroll: true });
  }

  private openModal(kind: 'howto' | 'installHelp' | 'stages' | 'saveLoad'): void {
    if (this.screen === 'game') return;
    this.modal = kind;
    this.renderModal();
  }

  private closeModal(): void {
    if (this.modal === 'runDetail') {
      this.modal = null;
      this.detailIndex = null;
      this.renderModal();
      return;
    }
    if (this.modal === 'spellInfo') {
      this.modal = null;
      this.infoSpell = null;
      this.accumulator = 0;
      this.lastFrame = performance.now();
      this.renderModal();
      this.updateHud(true);
      return;
    }
    if (this.modal === 'ascensionPerk') {
      this.modal = null;
      this.perkOffers = [];
      this.renderModal();
      if (this.screen === 'workshop') this.renderScreen(false, true);
      return;
    }
    if (
      this.modal === 'howto' ||
      this.modal === 'installHelp' ||
      this.modal === 'stages' ||
      this.modal === 'ruleSheet' ||
      this.modal === 'threatSheet' ||
      this.modal === 'saveLoad'
    ) {
      this.modal = null;
      this.infoRule = null;
      this.renderModal();
    }
  }

  private showToast(text: string, tone: ToastTone = 'info', duration = 2600): void {
    const toast = document.createElement('div');
    toast.className = `toast toast-${tone}`;
    toast.textContent = text;
    this.toastRoot.appendChild(toast);
    while (this.toastRoot.children.length > 3) {
      this.toastRoot.firstElementChild?.remove();
    }
    window.setTimeout(() => {
      toast.classList.add('is-leaving');
      window.setTimeout(() => toast.remove(), 280);
    }, duration);
  }

  /** Shows a one-time tip toast. Returns true when the tip was shown now. */
  private showTipOnce(id: string, text: string, duration = 4400): boolean {
    if (this.seenTips.has(id)) return false;
    this.markTipSeen(id);
    this.showToast(text, 'info', duration);
    return true;
  }

  private markTipSeen(id: string): void {
    if (this.seenTips.has(id)) return;
    this.seenTips.add(id);
    persistTips(this.seenTips);
  }

  private hasSeenTip(id: string): boolean {
    return this.seenTips.has(id);
  }

  /** Applies display and comfort settings to the document and the canvas renderer. */
  private applyDisplaySettings(): void {
    const display = this.save.display;
    const root = document.documentElement;
    root.dataset.textSize = display.textSize;
    if (display.highContrast) root.dataset.contrast = 'high';
    else delete root.dataset.contrast;
    if (display.reduceEffects) root.dataset.calm = 'on';
    else delete root.dataset.calm;
    if (display.batterySaver) root.dataset.battery = 'on';
    else delete root.dataset.battery;
    if (display.shapeCues) root.dataset.shapes = 'on';
    else delete root.dataset.shapes;
    this.renderer.setDisplayOptions({
      calm: display.reduceEffects,
      batterySaver: display.batterySaver,
      shapeCues: display.shapeCues,
    });
    if (this.screen === 'game' && this.sim) {
      this.applyFieldTops(this.renderer.worldHeight);
    }
  }

  private setDisplayTextSize(value: 'normal' | 'large' | 'xlarge'): void {
    if (this.save.display.textSize === value) return;
    this.save.display.textSize = value;
    persistSave(this.save);
    this.audio.play('toggle');
    this.applyDisplaySettings();
    if (this.screen === 'settings') this.renderScreen(false, true);
  }

  private toggleDisplayOption(key: 'highContrast' | 'reduceEffects' | 'batterySaver' | 'shapeCues'): void {
    this.save.display[key] = !this.save.display[key];
    persistSave(this.save);
    this.audio.play('toggle');
    this.applyDisplaySettings();
    if (this.screen === 'settings') this.renderScreen(false, true);
  }

  /**
   * Shows one-time guidance tips on menu screens (Threat, Endless, Ascension
   * unlock). Shows at most one per visit so toasts never pile up.
   */
  private queueGuidanceTips(): void {
    if (this.screen === 'game') return;
    window.setTimeout(() => {
      if (this.screen === 'game' || this.modal !== null) return;
      const save = this.save;
      if (
        !this.hasSeenTip('threat-unlocked') &&
        maxSelectableThreat(save, save.selectedStage) > 0
      ) {
        this.showTipOnce(
          'threat-unlocked',
          'Threat levels are unlocked. Raise Threat on the stage card for harder foes and more shards.',
        );
        return;
      }
      if (!this.hasSeenTip('first-endless') && isEndlessUnlocked(save)) {
        this.showTipOnce(
          'first-endless',
          'Endless Rift is open. Hold the wall as long as you can and claim a spot on the best list.',
        );
        return;
      }
      if (
        !this.hasSeenTip('ascension-unlocked') &&
        ascensionUnlocked(save.upgrades) &&
        (save.ascension ?? 0) === 0
      ) {
        this.showTipOnce(
          'ascension-unlocked',
          'Ascension is unlocked. Spend shards in the Workshop on Ascension for permanent bonuses and a perk every 5 levels.',
        );
      }
    }, 500);
  }

  /** Opens the full breakdown of a past run from Records. */
  private openRunDetail(index: number): void {
    const entry = this.save.history[index];
    if (!entry || this.screen === 'game') return;
    this.detailIndex = index;
    this.modal = 'runDetail';
    this.audio.play('select');
    this.renderModal();
  }

  /** Card data for a past run: its stored snapshot, or one built from the basic fields. */
  private cardForEntry(entry: RunHistoryEntry): RunCardSnapshot {
    if (entry.card) return entry.card;
    const stage = STAGES[entry.stageIndex] ?? STAGES[0];
    const victory = entry.outcome === 'victory';
    const oath = entry.oath ? OATHS[entry.oath] : null;
    return {
      outcome: entry.outcome,
      endless: entry.endless,
      title: entry.endless ? 'The Rift Closes In' : victory ? `Stage ${entry.stageIndex + 1} cleared` : 'The wall is broken',
      stageLabel: entry.endless ? 'Endless Rift' : victory ? stage.name : `Stage ${entry.stageIndex + 1} · ${stage.name}`,
      threatLabel: entry.threat > 0 ? `Threat ${threatRoman(entry.threat)}` : '',
      oathName: oath ? oath.name : null,
      oathColor: oath ? oath.color : '#e7c780',
      stats: [
        { label: 'Waves cleared', value: entry.endless ? String(entry.wavesCleared) : `${entry.wavesCleared}/${WAVES_PER_STAGE}` },
        { label: 'Enemies slain', value: String(entry.kills) },
        { label: 'Level reached', value: String(entry.level) },
        { label: 'Time', value: formatTime(entry.duration) },
      ],
      badges: entry.flawless ? ['Flawless'] : [],
      damage: [],
      totalDamage: 0,
      dps: 0,
      shardsGained: entry.shards,
      spells: [],
      footer: 'Face the rift. Hold the wall.',
    };
  }

  /** Full breakdown of a past run, with picture and text share buttons. */
  private runDetailTemplate(): string {
    const index = this.detailIndex;
    const entry = index !== null ? this.save.history[index] : undefined;
    if (!entry || index === null) return '';
    const card = this.cardForEntry(entry);
    const victory = entry.outcome === 'victory';
    const emblem = entry.endless ? 'storm' : victory ? 'crown' : 'shield';
    const cls = `modal summary-modal run-detail ${entry.endless ? 'is-endless' : victory ? 'is-victory' : 'is-defeat'}`;
    const when =
      entry.date > 0
        ? new Date(entry.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
        : '';
    const kicker = [card.stageLabel, card.threatLabel, when].filter((part) => part.length > 0).join(' · ');
    const badges: string[] = [];
    if (card.oathName) {
      const oath = entry.oath ? OATHS[entry.oath] : null;
      badges.push(
        `<span class="oath-pill" style="--oath:${card.oathColor};--oath-tint:${rgba(card.oathColor, 0.14)}">${oath ? icon(oath.icon) : ''}${escapeHtml(card.oathName)}</span>`,
      );
    }
    for (const badge of card.badges) {
      const badgeIcon = badge === 'Flawless' ? 'shield' : badge.toLowerCase().includes('time') ? 'clock' : 'star';
      badges.push(`<span class="medal-chip medal-flawless is-earned">${icon(badgeIcon)}${escapeHtml(badge)}</span>`);
    }
    const stats = card.stats
      .map((stat) => `<div><span>${escapeHtml(stat.label)}</span><strong>${escapeHtml(stat.value)}</strong></div>`)
      .join('');
    const meter =
      card.damage.length > 0
        ? `<section class="summary-meter" aria-label="Damage this run"><div class="meter-head"><span>Damage this run</span><b>${formatNumber(card.dps)} DPS</b></div><div class="meter-rows">${card.damage
            .map(
              (row) =>
                `<div class="meter-row"><span class="meter-icon" style="color:${row.color}">${icon('bolt')}</span><span class="meter-body"><span class="meter-top"><b>${escapeHtml(row.name)}</b><span class="meter-nums">${formatNumber(row.damage)} · ${Math.round(row.share * 100)}%</span></span><span class="meter-bar"><i style="width:${Math.max(2, Math.round(row.share * 100))}%;background:${row.color}"></i></span></span></div>`,
            )
            .join('')}</div><p class="meter-foot"><span>Total <b>${formatNumber(card.totalDamage)}</b></span><span>${formatNumber(card.dps)} / s</span></p></section>`
        : '';
    const spells =
      card.spells.length > 0
        ? `<div class="build-section-label">Build</div><div class="build-spells detail-build">${card.spells
            .map(
              (spell) =>
                `<span class="build-spell" style="--spell:${spell.color};--spell-tint:${rgba(spell.color, 0.15)}"><span class="build-spell-name">${escapeHtml(spell.name)}</span><b>Lv ${spell.level}</b></span>`,
            )
            .join('')}</div>`
        : '';
    return `
      <div class="${cls}" role="dialog" aria-modal="true" aria-labelledby="run-detail-title">
        <button class="summary-share" type="button" data-action="share-run-image" data-index="${index}" data-autofocus aria-label="Share this run as a picture" title="Share as picture">${icon('share')}</button>
        <div class="summary-emblem">${icon(emblem)}</div>
        <p class="modal-kicker">${escapeHtml(kicker)}</p>
        <h2 id="run-detail-title">${escapeHtml(card.title)}</h2>
        ${badges.length > 0 ? `<div class="summary-badges">${badges.join('')}</div>` : ''}
        <div class="stat-grid">${stats}</div>
        ${meter}
        ${spells}
        <div class="reward-box">
          <div class="reward-main">${icon('shard')}<span class="reward-amount">+${formatNumber(card.shardsGained)}</span><span class="reward-label">Arcane Shards</span></div>
        </div>
        <div class="modal-actions">
          <button class="btn-primary" type="button" data-action="share-run-image" data-index="${index}">${icon('share')}<span>Share picture</span></button>
          <button class="btn-secondary" type="button" data-action="share-run" data-index="${index}">${icon('share')}<span>Share text</span></button>
          <button class="btn-ghost" type="button" data-action="close-modal">${icon('back')}<span>Back to Records</span></button>
        </div>
        <p class="modal-footnote">Saved on this device when the run ended.${card.damage.length === 0 ? ' Damage details were not saved for older runs.' : ''}</p>
      </div>`;
  }

  /** Builds the picture data for the current run summary, or null when no run is shown. */
  private shareCardData(): ShareCardData | null {
    const sim = this.sim;
    const result = sim?.result;
    if (!sim || !result) return null;
    const stage = STAGES[result.stageIndex];
    const victory = result.outcome === 'victory';
    const endless = result.endless === true;
    const oath = result.oath ? OATHS[result.oath] : null;
    const title = endless ? 'The Rift Closes In' : victory ? `Stage ${result.stageIndex + 1} cleared` : 'The wall is broken';
    const rows = meterRows(sim);
    const total = totalDamage(sim);
    const dps = total / Math.max(1, sim.time);
    const record = this.save.records[result.stageIndex];
    const newBest = victory && record !== undefined && record.bestTime !== null && Math.abs(record.bestTime - result.duration) < 1e-6;
    const badges: string[] = [];
    if (victory && result.flawless) badges.push('Flawless');
    if (newBest) badges.push('New best time');
    if (endless) {
      const bestWave = Math.max(this.save.endlessBest ?? 0, result.wavesCleared);
      badges.push(`${this.endlessNewBest ? 'New best' : 'Best'} · wave ${bestWave}`);
    }
    return {
      outcome: result.outcome,
      endless,
      title,
      stageLabel: endless ? 'Endless Rift' : victory ? stage.name : `Stage ${result.stageIndex + 1} · ${stage.name}`,
      threatLabel: result.threat > 0 ? `Threat ${threatRoman(result.threat)}` : '',
      oathName: oath ? oath.name : null,
      oathColor: oath ? oath.color : '#e7c780',
      stats: [
        { label: 'Waves cleared', value: endless ? String(result.wavesCleared) : `${result.wavesCleared}/${WAVES_PER_STAGE}` },
        { label: 'Enemies slain', value: String(result.kills) },
        { label: 'Level reached', value: String(result.level) },
        { label: 'Time', value: formatTime(result.duration) },
      ],
      badges,
      damage: rows.slice(0, 4).map((row) => ({
        name: row.label,
        color: row.color,
        damage: row.total,
        share: row.share,
      })),
      totalDamage: total,
      dps,
      shardsGained: result.shardsGained,
      spells: sim.spells.map((equipped) => {
        const cfg = SPELLS[equipped.id];
        const name = isSpellEvolved(equipped) ? spellEvolutionName(equipped.id, equipped.evolution) : cfg.name;
        return { name, level: equipped.level, color: cfg.color };
      }),
      footer: 'Face the rift. Hold the wall.',
    };
  }

  /** Shares the run summary as a picture card; falls back to the text share. */
  private async shareResultImage(): Promise<void> {
    const entry = this.save.history[0];
    const text = entry ? historyShareText(entry) : 'Arcane Bastion';
    await this.shareCardImage(this.shareCardData(), text);
  }

  /** Renders a past run's card again and shares it as a picture. */
  private async shareRunImage(index: number): Promise<void> {
    const entry = this.save.history[index];
    if (!entry) return;
    await this.shareCardImage(this.cardForEntry(entry), historyShareText(entry));
  }

  /** Shares card data as a 1080x1350 PNG with the equipped style frame; falls back to text. */
  private async shareCardImage(data: ShareCardData | null, text: string): Promise<void> {
    let blob: Blob | null = null;
    try {
      blob = data
        ? await renderShareCardPng({ ...data, frameColor: bastionStyleDef(this.save.bastionStyle).frame })
        : null;
    } catch {
      blob = null;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (blob && nav && typeof nav.share === 'function') {
      const file = shareCardFile(blob);
      let canShareFile = true;
      try {
        if (typeof nav.canShare === 'function') canShareFile = nav.canShare({ files: [file] });
      } catch {
        canShareFile = false;
      }
      if (canShareFile) {
        try {
          await nav.share({ title: 'Arcane Bastion', text, files: [file] });
          this.showToast('Shared.', 'success');
          return;
        } catch (error) {
          const name =
            error && typeof error === 'object' && 'name' in error
              ? String((error as { name: unknown }).name)
              : '';
          if (name === 'AbortError') return;
          // Share failed for another reason: fall through to the text share.
        }
      }
    }
    await this.shareText(text);
  }

  private async shareText(text: string): Promise<void> {
    let outcome: ShareOutcome;
    try {
      outcome = await shareOrCopyText(text);
    } catch {
      outcome = 'failed';
    }
    if (outcome === 'shared') this.showToast('Shared.', 'success');
    else if (outcome === 'copied') this.showToast('Copied to clipboard.', 'success');
    else if (outcome === 'failed') this.showToast('Could not share. Try again.', 'warn');
  }

  private vibrate(ms: number): void {
    if (!this.save.vibration) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (document.hidden) return;
    try {
      navigator.vibrate(ms);
    } catch {
      // Vibration can be blocked by the browser.
    }
  }

  /* ------------------------------------------------------------------ */
  /* Menu, Workshop, Settings actions                                    */
  /* ------------------------------------------------------------------ */

  private refreshStageCard(): void {
    if (this.screen !== 'menu') return;
    const slot = this.screenRoot.querySelector<HTMLElement>('#stage-card-slot');
    if (slot) slot.innerHTML = this.stageCardTemplate();
    setText(this.screenRoot.querySelector<HTMLElement>('#start-stage-label'), this.startLabel());
    setText(
      this.screenRoot.querySelector<HTMLElement>('.menu-link[data-screen="workshop"] small'),
      this.workshopLinkSub(),
    );
  }

  private changeStage(delta: number): void {
    this.selectStage(this.save.selectedStage + delta);
  }

  private selectStage(index: number): void {
    const next = clamp(Math.round(index), 0, this.save.unlockedStage);
    if (next === this.save.selectedStage) return;
    this.save.selectedStage = next;
    this.save.selectedThreat = Math.min(this.save.selectedThreat, maxSelectableThreat(this.save, next));
    persistSave(this.save);
    this.renderer.setMenuStage(next);
    this.applyTheme(next);
    if (this.screen === 'menu') {
      this.refreshStageCard();
    } else if (this.screen === 'workshop' || this.screen === 'settings') {
      this.renderScreen(false, true);
    }
  }

  private changeThreat(delta: number): void {
    const stage = this.save.selectedStage;
    const max = maxSelectableThreat(this.save, stage);
    const next = clamp(this.save.selectedThreat + delta, 0, max);
    if (next === this.save.selectedThreat) return;
    this.save.selectedThreat = next;
    persistSave(this.save);
    this.refreshStageCard();
  }

  private buyUpgrade(id: MetaUpgradeId): void {
    const def = WORKSHOP_UPGRADES.find((item) => item.id === id);
    if (!def) return;
    if (def.requires && this.save.upgrades[def.requires] < 1) {
      this.audio.play('deny');
      return;
    }
    const level = this.save.upgrades[id];
    if (level >= def.maxLevel) return;
    const cost = workshopCost(def.baseCost, level);
    if (this.save.shards < cost) {
      this.audio.play('deny');
      return;
    }
    this.save.shards -= cost;
    this.save.upgrades[id] = level + 1;
    persistSave(this.save);
    this.audio.play('buy');
    this.renderScreen(false, true);
  }

  private buyMaxUpgrade(id: MetaUpgradeId): void {
    const def = WORKSHOP_UPGRADES.find((item) => item.id === id);
    if (!def) return;
    if (def.requires && this.save.upgrades[def.requires] < 1) {
      this.audio.play('deny');
      return;
    }
    const level = this.save.upgrades[id];
    const bulk = maxAffordableLevels(def.baseCost, level, def.maxLevel, this.save.shards);
    if (bulk.levels < 1) {
      this.audio.play('deny');
      return;
    }
    this.save.shards -= bulk.cost;
    this.save.upgrades[id] = level + bulk.levels;
    persistSave(this.save);
    this.audio.play('buy');
    this.renderScreen(false, true);
    this.showToast(`${def.name} upgraded to Lv ${level + bulk.levels}.`, 'success');
  }

  private toggleMute(): void {
    this.save.muted = !this.save.muted;
    this.audio.unlock();
    this.audio.setMuted(this.save.muted);
    persistSave(this.save);
    if (!this.save.muted) this.audio.play('toggle');
    this.updateMuteUi();
  }

  /** Turns background music on or off without changing sound effects. */
  private toggleMusic(): void {
    this.save.music = !this.save.music;
    persistSave(this.save);
    this.audio.unlock();
    this.audio.setMusicEnabled(this.save.music);
    if (this.save.music) this.audio.play('toggle');
    const sw = this.screenRoot.querySelector<HTMLButtonElement>('.switch[data-action="toggle-music"]');
    if (sw) {
      sw.classList.toggle('is-on', this.save.music);
      sw.setAttribute('aria-checked', String(this.save.music));
    }
  }

  /** Chooses the menu, run, or boss music track for the current state. */
  private syncMusicMode(): void {
    if (this.screen === 'game' && this.sim) {
      if (this.modal === 'summary') {
        this.audio.setMusicMode('menu');
        return;
      }
      this.audio.setMusicMode(getBoss(this.sim) !== null ? 'boss' : 'run');
      return;
    }
    this.audio.setMusicMode('menu');
  }

  private toggleVibration(): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    this.save.vibration = !this.save.vibration;
    persistSave(this.save);
    if (this.save.vibration) {
      this.audio.play('toggle');
      this.vibrate(18);
    }
    if (this.screen === 'settings') this.renderScreen(false, true);
  }

  private updateMuteUi(): void {
    const muted = this.save.muted;
    const hudBtn = this.hudEl.querySelector<HTMLButtonElement>('#btn-mute');
    if (hudBtn) {
      hudBtn.innerHTML = icon(muted ? 'mute' : 'sound');
      hudBtn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
      hudBtn.setAttribute('aria-pressed', String(muted));
      hudBtn.classList.toggle('is-muted', muted);
    }
    const sw = this.screenRoot.querySelector<HTMLButtonElement>('.switch[data-action="toggle-mute"]');
    if (sw) {
      sw.classList.toggle('is-on', !muted);
      sw.setAttribute('aria-checked', String(!muted));
    }
  }

  private toggleSpeed(): void {
    if (this.screen !== 'game' || !this.sim || this.modal !== null) return;
    this.speed = this.speed === 1 ? 2 : 1;
    this.audio.play('toggle');
    this.updateSpeedUi();
  }

  private updateSpeedUi(): void {
    const label = this.hudEl.querySelector<HTMLElement>('#speed-label');
    const btn = this.hudEl.querySelector<HTMLButtonElement>('#btn-speed');
    if (label) label.textContent = `${this.speed}×`;
    if (btn) {
      btn.setAttribute('aria-pressed', String(this.speed === 2));
      btn.classList.toggle('is-active', this.speed === 2);
    }
  }

  private async copySave(): Promise<void> {
    const textarea = this.modalRoot.querySelector<HTMLTextAreaElement>('#export-box');
    const text = exportSave(this.save);
    if (textarea) textarea.value = text;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        this.audio.play('select');
        this.showToast('Save copied to clipboard.', 'success');
        return;
      }
    } catch {
      // Fall back to selecting the textarea below.
    }
    if (textarea) {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      try {
        if (document.execCommand('copy')) {
          this.audio.play('select');
          this.showToast('Save copied to clipboard.', 'success');
          return;
        }
      } catch {
        // Ignore and show the manual-copy toast.
      }
    }
    this.showToast('Could not copy automatically. Select the text and copy it.', 'warn');
  }

  private importSave(): void {
    const box = this.modalRoot.querySelector<HTMLTextAreaElement>('#import-box');
    const msg = this.modalRoot.querySelector<HTMLElement>('#import-msg');
    const raw = box?.value.trim() ?? '';
    if (!raw) {
      if (msg) {
        msg.textContent = 'Paste a backup first.';
        msg.classList.add('is-error');
      }
      box?.setAttribute('aria-invalid', 'true');
      this.audio.play('deny');
      return;
    }
    let imported: SaveData;
    try {
      imported = importSaveFromJson(raw);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not read that save.';
      if (msg) {
        msg.textContent = message;
        msg.classList.add('is-error');
      }
      box?.setAttribute('aria-invalid', 'true');
      this.audio.play('deny');
      return;
    }
    if (!window.confirm('Replace your current save with this backup?')) return;
    this.save = imported;
    persistSave(this.save);
    this.audio.setMuted(this.save.muted);
    this.audio.setMusicEnabled(this.save.music);
    this.audio.play('import');
    this.renderer.setBastionStyle(this.save.bastionStyle);
    this.renderer.setMenuStage(this.save.selectedStage);
    this.applyTheme(this.save.selectedStage);
    this.applyDisplaySettings();
    this.closeModal();
    this.renderScreen(false, true);
    this.showToast('Save imported. Progress restored.', 'success');
  }

  private async installApp(): Promise<void> {
    const prompt = this.deferredPrompt;
    if (!prompt) {
      if (this.isIos && !this.standalone) this.openModal('installHelp');
      return;
    }
    this.audio.play('install');
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'accepted') {
        this.showToast('Installing Arcane Bastion…', 'success');
      }
    } catch {
      // Prompt was dismissed or unsupported.
    }
    this.deferredPrompt = null;
    this.updateInstallButton();
  }

  /* ------------------------------------------------------------------ */
  /* Run lifecycle                                                       */
  /* ------------------------------------------------------------------ */

  private persistRunNow(): void {
    if (
      this.screen !== 'game' ||
      !this.sim ||
      (this.sim.phase !== 'playing' && this.sim.phase !== 'levelup')
    ) {
      return;
    }
    if (saveRunToStorage(this.sim)) {
      this.runSnapshot = { version: 1, savedAt: Date.now(), state: this.sim };
    }
  }

  private beginRunSetup(stageOverride?: number, from: 'menu' | 'summary' = 'menu'): void {
    this.audio.unlock();
    this.audio.play('select');
    const maxStage = Math.min(this.save.unlockedStage, STAGES.length - 1);
    const requested = stageOverride ?? this.save.selectedStage;
    const stage = clamp(Number.isFinite(requested) ? Math.round(requested) : this.save.selectedStage, 0, maxStage);
    const threat = Math.min(this.save.selectedThreat, maxSelectableThreat(this.save, stage));
    this.setup = { oaths: rollOaths(3), stage, threat, oath: null, endless: false, from };
    this.modal = 'setupOath';
    this.renderModal();
  }

  private beginEndlessSetup(from: 'menu' | 'summary' = 'menu'): void {
    if (!isEndlessUnlocked(this.save)) return;
    this.audio.unlock();
    this.audio.play('select');
    this.setup = {
      oaths: rollOaths(3),
      stage: STAGES.length - 1,
      threat: 0,
      oath: null,
      endless: true,
      from,
    };
    this.modal = 'setupOath';
    this.renderModal();
  }

  private pickOath(id: OathId | undefined): void {
    if (this.modal !== 'setupOath' || !this.setup || !id || !isOathId(id)) return;
    if (!this.setup.oaths.includes(id)) return;
    this.setup.oath = id;
    this.audio.play('select');
    if (this.save.upgrades.attunement > 0 && this.save.upgrades.focus > 0) {
      this.modal = 'setupSpell';
      this.renderModal();
      return;
    }
    this.launchSetupRun(null);
  }

  private pickSecondSpell(id: SpellId | undefined): void {
    if (this.modal !== 'setupSpell' || !this.setup) return;
    if (!id || !this.spellOptions().includes(id)) return;
    this.audio.play('select');
    this.launchSetupRun(id);
  }

  private launchSetupRun(secondSpell: SpellId | null): void {
    const setup = this.setup;
    if (!setup || !setup.oath) {
      this.closeSetup();
      return;
    }
    const { stage, threat, oath, endless } = setup;
    this.setup = null;
    this.modal = null;
    this.modalRoot.innerHTML = '';
    this.modalOpener = null;
    this.startRun(stage, oath, secondSpell, threat, endless);
    this.showToast(`${OATHS[oath].name} sworn.`, 'success');
  }

  private closeSetup(): void {
    const backToSummary =
      this.setup?.from === 'summary' && this.resultShown && this.sim?.result !== null && this.sim?.result !== undefined;
    this.setup = null;
    if (this.modal === 'setupOath' || this.modal === 'setupSpell') {
      this.modal = backToSummary ? 'summary' : null;
      this.renderModal();
    }
  }

  private startRun(
    stageIndex: number,
    oath: OathId | null = null,
    secondSpell: SpellId | null = null,
    threatOverride?: number,
    endless = false,
  ): void {
    const stage = endless ? STAGES.length - 1 : clamp(stageIndex, 0, STAGES.length - 1);
    const maxThreat = maxSelectableThreat(this.save, stage);
    const threat = endless ? 0 : clamp(threatOverride ?? this.save.selectedThreat, 0, maxThreat);
    this.audio.unlock();
    this.audio.play('select');

    this.screen = 'game';
    this.screenRoot.hidden = true;
    this.screenRoot.innerHTML = '';
    this.modalRoot.innerHTML = '';
    this.modalOpener = null;
    this.hudEl.hidden = false;
    this.device.classList.add('in-game');
    this.renderer.setMenuStage(stage);
    this.applyTheme(stage);
    this.renderer.resetFx();

    const worldH = this.renderer.resize();
    const sim = createRun(this.save, stage, worldH, { oath, secondSpell, threat, endless });
    this.sim = sim;
    updateWorldHeight(sim, worldH);
    this.applyFieldTops(worldH);
    this.recordCodexForRun(sim);

    this.paused = false;
    this.pauseReason = 'manual';
    this.modal = null;
    this.speed = 1;
    this.resultShown = false;
    this.unlockNotice = null;
    this.threatUnlockNotice = null;
    this.endlessNewBest = false;
    this.hintDismissed = false;
    this.accumulator = 0;
    this.lastFrame = performance.now();

    this.spellSignature = '';
    this.resetMeter();
    this.buildSpellBar();
    this.updateSpeedUi();
    this.updateMuteUi();
    this.updateHud(true);
    this.persistRunNow();
    this.renderer.render(sim, 0, this.ambientTime);
    if (this.save.totalRuns === 0) {
      window.setTimeout(() => {
        if (this.screen === 'game' && this.sim === sim) {
          this.showTipOnce(
            'first-target',
            'Tap a foe to mark it as your target. Your spells focus the marked foe.',
          );
        }
      }, 1500);
    }
  }

  private continueRun(): void {
    const snapshot = loadRunFromStorage();
    if (!snapshot) {
      this.runSnapshot = null;
      this.showToast('The saved run could not be loaded.', 'warn');
      this.renderScreen(false);
      return;
    }
    const sim = snapshot.state;
    this.audio.unlock();
    this.audio.play('select');

    this.screen = 'game';
    this.screenRoot.hidden = true;
    this.screenRoot.innerHTML = '';
    this.modalRoot.innerHTML = '';
    this.modalOpener = null;
    this.hudEl.hidden = false;
    this.device.classList.add('in-game');
    this.renderer.setMenuStage(sim.stageIndex);
    this.applyTheme(sim.stageIndex);
    this.renderer.resetFx();
    const worldH = this.renderer.resize();
    this.sim = sim;
    updateWorldHeight(sim, worldH);
    this.applyFieldTops(worldH);
    this.recordCodexForRun(sim);

    this.paused = false;
    this.pauseReason = 'manual';
    this.modal = null;
    this.speed = 1;
    this.resultShown = false;
    this.unlockNotice = null;
    this.threatUnlockNotice = null;
    this.hintDismissed = sim.kills >= 8 || sim.wave > 1 || sim.time >= 14;
    this.accumulator = 0;
    this.lastFrame = performance.now();

    this.spellSignature = '';
    this.resetMeter();
    this.buildSpellBar();
    this.updateSpeedUi();
    this.updateMuteUi();
    this.updateHud(true);
    if (sim.phase === 'levelup' && sim.draft) {
      this.openDraft();
    } else {
      this.renderer.render(sim, 0, this.ambientTime);
    }
    this.showToast('Run resumed.', 'info');
  }

  private setPaused(reason: 'manual' | 'auto'): void {
    if (
      this.screen !== 'game' ||
      !this.sim ||
      this.modal !== null ||
      this.sim.phase !== 'playing'
    ) {
      return;
    }
    this.paused = true;
    this.pauseReason = reason;
    this.modal = 'pause';
    this.accumulator = 0;
    this.persistRunNow();
    this.renderModal();
  }

  private resumeFromPause(): void {
    if (this.modal !== 'pause') return;
    this.paused = false;
    this.modal = null;
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.renderModal();
  }

  private abandonRun(): void {
    if (!this.sim) return;
    const sim = this.sim;
    const events = forfeitRun(sim);
    if (events.length > 0) this.processEvents(events);
    this.handleRunEnd(sim);
  }

  private openDraft(): void {
    if (!this.sim || !this.sim.draft) return;
    this.modal = 'draft';
    this.accumulator = 0;
    this.renderModal();
    const showedDraftTip = this.showTipOnce(
      'first-draft',
      'Pick one boon. Each level lets you choose a new boon or upgrade a spell.',
    );
    if (this.sim.mods.rerolls > 0 && !showedDraftTip) {
      this.showTipOnce('reroll', 'None of the three cards fit? Reroll redraws all three.');
    }
  }

  private pickCard(index: number): void {
    if (!this.sim || this.modal !== 'draft' || this.sim.phase !== 'levelup') return;
    const events = pickDraft(this.sim, index);
    if (events.length === 0) return;
    this.processEvents(events);
    if (this.sim.phase === 'levelup') {
      this.modal = 'draft';
      this.renderModal();
    } else {
      this.modal = null;
      this.accumulator = 0;
      this.lastFrame = performance.now();
      this.renderModal();
    }
    this.updateHud(true);
    this.persistRunNow();
  }

  private useReroll(): void {
    if (!this.sim || this.modal !== 'draft' || this.sim.phase !== 'levelup') return;
    if (!rerollDraft(this.sim)) {
      this.audio.play('deny');
      return;
    }
    this.audio.play('select');
    this.renderModal();
    this.persistRunNow();
  }

  private handleRunEnd(sim: GameState): void {
    if (this.resultShown || !sim.result) return;
    this.resultShown = true;
    clearRunFromStorage();
    this.runSnapshot = null;
    const result = sim.result;
    const save = this.save;

    save.shards += result.shardsGained;
    save.lifetimeShards += result.shardsGained;
    save.totalRuns += 1;
    if (result.outcome === 'victory') save.victories += 1;

    let unlocked: number | null = null;
    let threatUnlocked: number | null = null;
    if (result.endless) {
      const prevBest = save.endlessBest ?? 0;
      save.endlessBest = Math.max(prevBest, result.wavesCleared);
      this.endlessNewBest = result.wavesCleared > prevBest;
      save.endlessBests = addEndlessBest(save.endlessBests ?? [], {
        wave: result.wavesCleared,
        oath: result.oath,
        date: Date.now(),
      });
      save.selectedStage = Math.min(save.selectedStage, save.unlockedStage);
    } else {
      this.endlessNewBest = false;
      const idx = result.stageIndex;
      save.bestWave[idx] = Math.max(save.bestWave[idx] ?? 0, result.wavesCleared);
      const record = save.records[idx];
      if (result.outcome === 'victory') {
        const prevMax = maxSelectableThreat(save, idx);
        if (result.flawless) record.flawless = true;
        if (record.bestTime === null || result.duration < record.bestTime) {
          record.bestTime = result.duration;
        }
        record.threatCleared = Math.max(record.threatCleared, result.threat);
        const newMax = maxSelectableThreat(save, idx);
        if (idx === save.unlockedStage && idx + 1 < STAGES.length) {
          save.unlockedStage = idx + 1;
          save.selectedStage = idx + 1;
          save.selectedThreat = 0;
          unlocked = idx + 1;
        } else {
          save.selectedStage = idx;
          save.selectedThreat = Math.min(newMax, Math.max(0, result.threat + 1));
          if (newMax > prevMax) threatUnlocked = newMax;
        }
      } else {
        save.selectedStage = Math.min(save.selectedStage, save.unlockedStage);
      }
    }
    this.unlockNotice = unlocked;
    this.threatUnlockNotice = threatUnlocked;
    const card = this.shareCardData() ?? undefined;
    save.history = addHistoryEntry(
      save.history ?? [],
      historyEntryFromRun(
        result,
        sim.spells.map((s) => s.id),
        Date.now(),
        card,
      ),
    );
    persistSave(save);

    this.modal = 'summary';
    this.paused = false;
    this.accumulator = 0;
    this.updateHud(true);
    this.renderModal();
  }

  /* ------------------------------------------------------------------ */
  /* HUD                                                                 */
  /* ------------------------------------------------------------------ */

  private buildSpellBar(): void {
    const sim = this.sim;
    if (!sim) return;
    const parts: string[] = [];
    for (let i = 0; i < MAX_EQUIPPED_SPELLS; i++) {
      const equipped = sim.spells[i];
      if (!equipped) {
        parts.push(
          '<div class="spell-slot empty" aria-hidden="true"><div class="spell-orb"><span class="spell-plus">+</span></div></div>',
        );
        continue;
      }
      const config = SPELLS[equipped.id];
      const evolved = isSpellEvolved(equipped);
      const evoName = evolved ? spellEvolutionName(equipped.id, equipped.evolution) : '';
      parts.push(`
        <button type="button" class="spell-slot ${evolved ? 'is-evolved' : ''}" data-action="spell-info" data-spell="${equipped.id}" aria-label="${config.name}, level ${equipped.level}${evolved ? `, evolved: ${escapeHtml(evoName)}` : ''}. Tap to see stats." title="${config.name} · Lv ${equipped.level}${evolved ? ` · ${escapeHtml(evoName)}` : ''}" style="--spell:${config.color};--spell-soft:${rgba(config.color, 0.24)};--spell-line:${rgba(config.color, 0.62)}">
          <span class="spell-orb"><span class="spell-glyph">${icon(config.icon)}</span><span class="spell-sweep"></span></span>
          <span class="spell-level">Lv ${equipped.level}</span>
        </button>`);
    }
    this.spellBar.innerHTML = parts.join('');
    this.spellSlots = Array.from(
      this.spellBar.querySelectorAll<HTMLElement>('.spell-slot:not(.empty)'),
    ).map((slot) => ({
      orb: slot.querySelector<HTMLElement>('.spell-orb')!,
      levelEl: slot.querySelector<HTMLElement>('.spell-level')!,
    }));
    this.spellSignature = sim.spells.map((s) => `${s.id}:${s.level}:${s.evolution ?? 'a'}`).join('|');
  }

  private updateHud(force: boolean): void {
    const sim = this.sim;
    if (!sim) return;

    setText(
      this.hudStage,
      sim.endless
        ? `Endless Rift - Wave ${sim.wave}${sim.threat > 0 ? ` - Threat ${threatRoman(sim.threat)}` : ''}`
        : `Stage ${sim.stageIndex + 1} - Wave ${sim.wave}/${WAVES_PER_STAGE}${sim.threat > 0 ? ` - Threat ${threatRoman(sim.threat)}` : ''}`,
    );
    setText(this.hudKills, String(sim.kills));
    setText(this.hudLevel, `Lv ${sim.level}`);

    const xpFrac = clamp(sim.xp / Math.max(1, sim.xpToNext), 0, 1);
    this.xpFill.style.transform = `scaleX(${xpFrac.toFixed(4)})`;
    this.xpTrack.setAttribute('aria-valuenow', String(Math.round(xpFrac * 100)));

    const hpFrac = clamp(sim.wallHp / Math.max(1, sim.wallMaxHp), 0, 1);
    this.wallFill.style.transform = `scaleX(${hpFrac.toFixed(4)})`;
    setText(this.wallNumbers, `${Math.ceil(sim.wallHp)} / ${sim.wallMaxHp}`);
    this.wallBox.classList.toggle('is-low', hpFrac <= 0.3);
    this.wallTrack.setAttribute('aria-valuemax', String(sim.wallMaxHp));
    this.wallTrack.setAttribute('aria-valuenow', String(Math.ceil(sim.wallHp)));

    const boss = getBoss(sim);
    if (boss) {
      if (this.bossBar.hidden) this.bossBar.hidden = false;
      setText(this.bossName, boss.name);
      const bossFrac = clamp(boss.hp / Math.max(1, boss.maxHp), 0, 1);
      this.bossFill.style.transform = `scaleX(${bossFrac.toFixed(4)})`;
      setText(this.bossValue, `${Math.ceil(bossFrac * 100)}%`);
      this.bossBar.classList.toggle('is-mini', boss.bossTier === 'mini');
      this.bossBar.classList.toggle('is-final', boss.bossTier === 'final');
    } else if (!this.bossBar.hidden) {
      this.bossBar.hidden = true;
    }

    const signature = sim.spells.map((s) => `${s.id}:${s.level}:${s.evolution ?? 'a'}`).join('|');
    if (signature !== this.spellSignature) this.buildSpellBar();
    for (let i = 0; i < this.spellSlots.length; i++) {
      const equipped = sim.spells[i];
      const slot = this.spellSlots[i];
      if (!equipped || !slot) continue;
      const ratio = clamp(equipped.cooldown / Math.max(0.001, equipped.cooldownMax), 0, 1);
      slot.orb.style.setProperty('--cd', ratio.toFixed(3));
      slot.orb.classList.toggle('is-ready', ratio <= 0.002);
      setText(slot.levelEl, `Lv ${equipped.level}`);
    }

    const hintVisible =
      !this.hintDismissed &&
      sim.phase === 'playing' &&
      sim.wave === 1 &&
      sim.kills < 8 &&
      sim.time < 14;
    this.tapHint.classList.toggle('is-visible', hintVisible);
    this.updateMeter(force);

    if (force) {
      this.updateSpeedUi();
      this.updateMuteUi();
    }
  }

  /* ------------------------------------------------------------------ */
  /* Damage meter, spell sheet, records, perks (UI helpers)              */
  /* ------------------------------------------------------------------ */

  private resetMeter(): void {
    this.meterOpen = false;
    this.meterSummaryKey = '';
    this.lastMeterAt = 0;
    if (this.meterPanel) {
      this.meterPanel.hidden = true;
      this.meterPanel.innerHTML = '';
    }
    if (this.meterToggle) {
      this.meterToggle.classList.remove('is-active');
      this.meterToggle.setAttribute('aria-expanded', 'false');
      this.meterToggle.setAttribute('aria-pressed', 'false');
      this.meterToggle.setAttribute('aria-label', 'Show damage meter');
    }
  }

  private toggleMeter(): void {
    if (this.screen !== 'game' || !this.sim || this.modal !== null) return;
    this.meterOpen = !this.meterOpen;
    this.audio.play('toggle');
    this.updateMeter(true);
  }

  /** Keeps the damage meter panel and its toggle in sync with the run state. */
  private updateMeter(force: boolean): void {
    const sim = this.sim;
    if (!sim || !this.meterPanel || !this.meterToggle) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!force && now - this.lastMeterAt < 140) return;
    this.lastMeterAt = now;

    const total = totalDamage(sim);
    const dps = total / Math.max(1, sim.time);
    const summaryKey = this.meterOpen
      ? `open:${Math.round(total)}:${Math.round(dps)}`
      : `closed:${Math.round(total)}`;
    const openChanged = this.meterPanel.hidden === this.meterOpen;
    this.meterPanel.hidden = !this.meterOpen;
    this.meterToggle.classList.toggle('is-active', this.meterOpen);
    this.meterToggle.setAttribute('aria-expanded', String(this.meterOpen));
    this.meterToggle.setAttribute('aria-pressed', String(this.meterOpen));
    this.meterToggle.setAttribute(
      'aria-label',
      this.meterOpen
        ? 'Hide damage meter'
        : `Show damage meter. ${formatNumber(total)} total damage, ${formatNumber(dps)} per second.`,
    );
    if (!this.meterOpen) return;
    this.meterPanel.style.top = `${Math.round(this.hudTopEl.getBoundingClientRect().height + 2)}px`;
    if (!openChanged && !force && summaryKey === this.meterSummaryKey) return;
    this.meterSummaryKey = summaryKey;
    this.meterPanel.innerHTML = this.meterPanelTemplate(sim);
  }

  private meterPanelTemplate(sim: GameState): string {
    const rows = meterRows(sim);
    const total = totalDamage(sim);
    const dps = total / Math.max(1, sim.time);
    if (rows.length === 0) {
      return `<div class="meter-head"><span>Damage this run</span></div><p class="meter-empty">No damage yet. Spells record damage as they hit.</p>`;
    }
    const items = rows
      .map(
        (row) =>
          `<div class="meter-row" data-source="${row.source}"><span class="meter-icon" style="color:${row.color}">${icon(row.icon)}</span><span class="meter-body"><span class="meter-top"><b>${escapeHtml(row.label)}</b><span class="meter-nums">${formatNumber(row.total)} · ${Math.round(row.share * 100)}% · ${formatNumber(row.dps)}/s</span></span><span class="meter-bar"><i style="width:${Math.max(2, Math.round(row.share * 100))}%;background:${row.color}"></i></span></span></div>`,
      )
      .join('');
    return `<div class="meter-head"><span>Damage this run</span><b>${formatNumber(dps)} DPS</b></div><div class="meter-rows">${items}</div><p class="meter-foot"><span>Total <b>${formatNumber(total)}</b></span><span>${formatNumber(dps)} / s</span></p>`;
  }

  /** Damage and DPS breakdown shown on the run summary. */
  private summaryMeterTemplate(sim: GameState): string {
    const rows = meterRows(sim);
    const total = totalDamage(sim);
    const dps = total / Math.max(1, sim.time);
    if (rows.length === 0) {
      return `<section class="summary-meter" aria-label="Damage and DPS this run"><div class="meter-head"><span>Damage this run</span></div><p class="meter-empty">No damage recorded this run.</p></section>`;
    }
    const items = rows
      .map(
        (row) =>
          `<div class="meter-row" data-source="${row.source}"><span class="meter-icon" style="color:${row.color}">${icon(row.icon)}</span><span class="meter-body"><span class="meter-top"><b>${escapeHtml(row.label)}</b><span class="meter-nums">${formatNumber(row.total)} · ${Math.round(row.share * 100)}% · ${formatNumber(row.dps)}/s</span></span><span class="meter-bar"><i style="width:${Math.max(2, Math.round(row.share * 100))}%;background:${row.color}"></i></span></span></div>`,
      )
      .join('');
    return `<section class="summary-meter" aria-label="Damage and DPS this run"><div class="meter-head"><span>Damage this run</span><b>${formatNumber(dps)} DPS</b></div><div class="meter-rows">${items}</div><p class="meter-foot"><span>Total <b>${formatNumber(total)}</b></span><span>${formatNumber(dps)} / s</span></p></section>`;
  }

  /** Defeat review: which foes reached the wall, the worst wave, and one tip. */
  private defeatReviewTemplate(review: DefeatReview): string {
    const rows = review.topEnemies
      .map(
        (foe) =>
          `<div class="review-row"><span class="review-name">${escapeHtml(foe.name)}</span><span class="review-stat">×${foe.count} · <b>${formatNumber(foe.damage)}</b> wall dmg</span></div>`,
      )
      .join('');
    const worst = review.worstWave
      ? `<b>Worst wave ${review.worstWave.wave} · −${formatNumber(review.worstWave.damage)} HP</b>`
      : '';
    return `<section class="defeat-review" aria-label="Why the wall fell"><div class="review-head"><span>Why the wall fell</span>${worst}</div>${
      rows ? `<div class="review-rows">${rows}</div>` : ''
    }<p class="review-tip">${icon('star')}<span>${escapeHtml(review.tip)}</span></p></section>`;
  }

  /** Compact damage breakdown shown inside the paused build panel. */
  private buildMeterTemplate(sim: GameState): string {
    const rows = meterRows(sim);
    if (rows.length === 0) return '<span class="build-empty">No damage yet.</span>';
    const total = totalDamage(sim);
    const dps = total / Math.max(1, sim.time);
    const items = rows
      .map(
        (row) =>
          `<div class="meter-row" data-source="${row.source}"><span class="meter-icon" style="color:${row.color}">${icon(row.icon)}</span><span class="meter-body"><span class="meter-top"><b>${escapeHtml(row.label)}</b><span class="meter-nums">${formatNumber(row.total)} · ${Math.round(row.share * 100)}% · ${formatNumber(row.dps)}/s</span></span><span class="meter-bar"><i style="width:${Math.max(2, Math.round(row.share * 100))}%;background:${row.color}"></i></span></span></div>`,
      )
      .join('');
    return `<div class="build-meter">${items}</div><p class="build-meter-foot">Total <b>${formatNumber(total)}</b> · <b>${formatNumber(dps)}</b> DPS</p>`;
  }

  private openSpellSheet(id: SpellId | undefined): void {
    if (this.screen !== 'game' || !this.sim || this.modal !== null || !id) return;
    if (this.sim.phase !== 'playing') return;
    if (!this.sim.spells.some((s) => s.id === id)) return;
    this.infoSpell = id;
    this.modal = 'spellInfo';
    this.accumulator = 0;
    this.audio.play('select');
    this.renderModal();
  }

  /* ------------------------------------------------------------------ */
  /* Events + main loop                                                  */
  /* ------------------------------------------------------------------ */

  private processEvents(events: SimEvent[]): void {
    let persist = false;
    for (const ev of events) {
      this.renderer.handleEvent(ev);
      switch (ev.type) {
        case 'cast':
          this.audio.play(SPELL_SFX[ev.spell]);
          break;
        case 'damage':
          if (ev.crit) this.audio.play('crit');
          break;
        case 'kill':
          this.audio.play(ev.isBoss ? 'bossDeath' : 'kill');
          break;
        case 'explosion':
          this.audio.play('explosion');
          break;
        case 'enemyShot':
          this.audio.play('arrow');
          break;
        case 'wallHit':
          this.audio.play(ev.heavy ? 'wallHeavy' : 'wallHit');
          if (ev.heavy) this.vibrate(24);
          break;
        case 'spawn':
          if (ev.boss) {
            this.audio.play('bossSpawn');
            if (this.sim) {
              const tier = ev.bossTier === 'mini' ? 'mini' : 'final';
              this.persistCodexChange(recordBoss(this.save.codex, bossKey(this.sim.stageIndex, tier)));
            }
          } else {
            this.persistCodexChange(recordFoe(this.save.codex, ev.enemyType));
          }
          if (ev.enemyType === 'healer') {
            this.showTipOnce(
              'healer',
              'Tide Acolytes heal nearby foes. Tap one to mark it as your priority target.',
            );
          } else if (ev.enemyType === 'brood') {
            this.showTipOnce('brood', 'Rift Broods split into two Swarm Imps when slain.');
          } else if (ev.enemyType === 'wraith') {
            this.showTipOnce(
              'wraith',
              'Rift Wraiths heal when they strike the wall. Burst them down fast.',
            );
          }
          break;
        case 'waveClear':
          this.audio.play('waveClear');
          persist = true;
          break;
        case 'waveStart':
          persist = true;
          if (ev.boss) {
            if (!this.hasSeenTip('boss')) {
              this.markTipSeen('boss');
              this.showTipOnce(
                'first-boss',
                'Boss incoming. The ring closes under a boss before its attack lands. At 66% and 33% health it changes tactics.',
              );
            }
          }
          break;
        case 'levelUp':
          this.audio.play('levelUp');
          persist = true;
          break;
        case 'draftPick':
          this.audio.play('draftPick');
          persist = true;
          for (const effect of ev.card.effects) {
            if (effect.type === 'learnSpell') {
              this.persistCodexChange(recordSpell(this.save.codex, effect.spellId));
            }
          }
          break;
        case 'spellLearned':
          this.audio.play('learn');
          this.persistCodexChange(recordSpell(this.save.codex, ev.spellId));
          break;
        case 'runEnd':
          this.audio.play(ev.outcome === 'victory' ? 'victory' : 'defeat');
          if (ev.outcome === 'defeat') this.vibrate(70);
          break;
        case 'bossCast':
          this.audio.play('windup');
          this.vibrate(30);
          break;
        case 'bossRelease':
          if (ev.kind === 'slam') this.audio.play('explosion');
          else if (ev.kind === 'ward') this.audio.play('ward');
          else if (ev.kind === 'siphon') this.audio.play('siphon');
          else if (ev.kind === 'curse') this.audio.play('curse');
          else if (ev.kind === 'portal') this.audio.play('portal');
          break;
        case 'bossPhase':
          // Phase 3 also emits the enrage event, which plays the enrage sound.
          if (ev.phase === 3) {
            this.vibrate(50);
          } else {
            this.audio.play('windup');
            this.vibrate(30);
          }
          break;
        case 'endlessMilestone':
          this.audio.play('waveClear');
          this.vibrate(24);
          this.showToast(`${ev.title} — ${ev.detail}`, 'info');
          persist = true;
          break;
        case 'enrage':
          this.audio.play('enrage');
          this.vibrate(50);
          break;
        case 'wardBreak':
          this.audio.play('crit');
          break;
        case 'heal':
          this.audio.play('heal');
          break;
        case 'healWall':
          this.audio.play('heal');
          break;
        case 'blink':
          this.audio.play('blink');
          break;
        case 'burnSpread':
          this.audio.play('fireball');
          break;
        case 'sigilPlaced':
          this.audio.play('sigil');
          break;
        case 'sigilBlast':
          this.audio.play('sigilBlast');
          break;
        default:
          break;
      }
    }
    if (persist) this.persistRunNow();
  }

  private frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    // Battery saver: draw and step at about 30 fps instead of every frame.
    if (this.save.display.batterySaver) {
      if (now - this.lastBatteryFrame < 30) return;
      this.lastBatteryFrame = now;
    }
    let dt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.05);
    this.ambientTime += dt;

    const sim = this.sim;
    if (this.screen === 'game' && sim) {
      const running = !this.paused && this.modal === null && sim.phase === 'playing';
      let fxDt = 0;

      if (running) {
        this.accumulator += dt * this.speed;
        const events: SimEvent[] = [];
        let steps = 0;
        while (this.accumulator >= STEP && steps < 12) {
          stepGame(sim, STEP, events);
          this.accumulator -= STEP;
          steps++;
          if (sim.phase !== 'playing') break;
        }
        if (sim.phase !== 'playing') this.accumulator = 0;
        if (events.length > 0) this.processEvents(events);

        if (sim.phase === 'victory' || sim.phase === 'defeat') {
          if (!this.resultShown) this.handleRunEnd(sim);
        } else if (sim.phase === 'levelup' && this.modal === null) {
          this.openDraft();
        }

        if (this.modal === 'summary') fxDt = dt;
        else if (this.modal === 'draft' || this.modal === 'pause' || this.modal === 'spellInfo') fxDt = 0;
        else fxDt = dt * this.speed;

        this.updateHud(false);
      } else {
        fxDt = this.modal === 'pause' || this.modal === 'draft' || this.modal === 'spellInfo' ? 0 : dt;
      }

      this.renderer.render(sim, fxDt, this.ambientTime);
    } else {
      this.renderer.render(null, dt, this.ambientTime);
    }
    this.syncMusicMode();
  };
}
