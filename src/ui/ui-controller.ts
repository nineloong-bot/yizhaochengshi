import { ASSET_CREDITS, CULTURE_CARDS, INTERMISSION_CONTENT, PHASE_CONTENT, SOURCE_LINKS } from '../content/content';
import { phaseConfig } from '../core/phase-config';
import type { GamePhase, GameSnapshot } from '../core/game-state';

export interface UIActions {
  onStart?: () => void;
  onReset?: () => void;
  onChangeAngle?: () => void;
  onMutedChange?: (muted: boolean) => void;
  onVibrationChange?: (enabled: boolean) => void;
  onInteractionModeChange?: (mode: 'carve' | 'rotate') => void;
  onAdvanceIntermission?: () => void;
  onViewWork?: () => void;
}

export interface UIPreferences {
  muted?: boolean;
  vibrationEnabled?: boolean;
}

type UIState = GameSnapshot & { elapsedSeconds?: number };

const PHASE_INDEX: Partial<Record<GamePhase, number>> = {
  tutorial: 0, roughing: 1, shaping: 2, detailing: 3, polishing: 4, finishing: 5,
};

export class UIController {
  private idleTimer?: ReturnType<typeof setTimeout>;
  private current?: UIState;
  private muted = false;
  private vibrationEnabled = true;
  private loadProgress = 0;
  private interactionMode: 'carve' | 'rotate' = 'carve';

  constructor(
    private readonly root: HTMLElement,
    private readonly actions: UIActions,
    preferences: UIPreferences = {},
  ) {
    this.muted = preferences.muted ?? false;
    this.vibrationEnabled = preferences.vibrationEnabled ?? true;
    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('change', this.handleChange);
  }

  render(snapshot: UIState): void {
    this.current = snapshot;
    this.clearIdleTimer();
    if (snapshot.phase === 'intro') this.renderIntro();
    else if (snapshot.phase === 'result') this.renderResult(snapshot);
    else this.renderHud(snapshot);
  }

  renderIntermission(completedPhase: GamePhase): void {
    const content = INTERMISSION_CONTENT[completedPhase as keyof typeof INTERMISSION_CONTENT];
    if (!content) return;
    this.clearIdleTimer();
    this.root.innerHTML = `
      <section class="intermission-screen" aria-live="polite">
        <div class="intermission-card">
          <span class="eyebrow">工序完成</span>
          <h1>${content.title}</h1>
          <p>${content.description}</p>
          <button class="primary-action" type="button" data-action="advance"><span>${content.nextLabel}</span><b aria-hidden="true">↗</b></button>
        </div>
      </section>`;
  }

  showCultureCards(): void {
    document.querySelector('.culture-cards')?.classList.add('is-revealed');
  }

  renderViewWork(): void {
    this.root.innerHTML = `
      <section class="view-work-overlay">
        <button class="primary-action" type="button" data-action="reset">再雕一次</button>
      </section>`;
  }

  setLoading(progress: number): void {
    const value = Math.min(100, Math.max(0, Math.round(progress * 100)));
    this.loadProgress = value;
    const loading = this.root.querySelector<HTMLElement>('[data-loading]');
    if (!loading) return;
    loading.textContent = `正在唤醒石狮·${value}%`;
    loading.style.setProperty('--load-progress', `${value}%`);
  }

  showLoadError(): void {
    this.root.innerHTML = `
      <section class="recovery" role="alert">
        <span class="eyebrow">WORKSHOP INTERRUPTED</span>
        <h1>石狮暂未醒来</h1>
        <p>模型已自动重试一次。可以重新加载，或先阅读曲阳石雕介绍。</p>
        <div class="recovery-actions">
          <button type="button" data-action="reload">重新加载</button>
          <a class="text-link" href="${import.meta.env.BASE_URL}fallback.html">阅读曲阳石雕介绍</a>
        </div>
      </section>`;
  }

  notifyInteraction(): void {
    this.setIdleHint(false);
    this.scheduleIdleHint();
  }

  setIdleHint(visible: boolean): void {
    const hint = this.root.querySelector<HTMLElement>('#idle-hint');
    if (hint) hint.hidden = !visible;
  }

  destroy(): void {
    this.clearIdleTimer();
    this.root.removeEventListener('click', this.handleClick);
    this.root.removeEventListener('change', this.handleChange);
    this.root.replaceChildren();
  }

  private renderIntro(): void {
    this.root.innerHTML = `
      <section class="intro-screen" aria-labelledby="intro-title">
        <div class="intro-copy">
          <span class="eyebrow">曲阳·汉白玉雕刻体验</span>
          <p class="edition">EXHIBIT 01 / 由石成艺</p>
          <h1 id="intro-title">石中藏形<br><em>等你唤醒</em></h1>
          <p class="intro-note">2–3 分钟·无需登录·每次都是一次新雕刻</p>
        </div>
        <div class="intro-guide">
          <p class="intro-guide__heading">操作方式</p>
          <dl class="intro-guide__gestures">
            <div><dt>单指滑动</dt><dd>雕刻 / 旋转石狮</dd></div>
            <div><dt>双指捏合</dt><dd>缩放视角</dd></div>
            <div><dt>双指拖动</dt><dd>平移视角</dd></div>
            <div><dt>双击屏幕</dt><dd>换个角度</dd></div>
          </dl>
          <p class="intro-guide__heading">六道工序</p>
          <ol class="intro-guide__phases">
            <li><span>试凿</span>熟悉錾子</li>
            <li><span>剥荒</span>去大块余料</li>
            <li><span>定型</span>雕头部与胸部</li>
            <li><span>雕琢</span>刻鬃毛五官</li>
            <li><span>磨光</span>圆周擦拭表面</li>
            <li><span>打亮</span>轻扫完成作品</li>
          </ol>
        </div>
        <div class="intro-action">
          <p data-loading style="--load-progress:${this.loadProgress}%">正在唤醒石狮·${this.loadProgress}%</p>
          <button class="primary-action" type="button" data-action="start"><span>开始雕刻</span><b aria-hidden="true">↗</b></button>
        </div>
      </section>`;
  }

  private renderHud(snapshot: UIState): void {
    const content = PHASE_CONTENT[snapshot.phase as keyof typeof PHASE_CONTENT];
    const phaseIndex = PHASE_INDEX[snapshot.phase] ?? 0;
    const progress = Math.round(snapshot.phaseProgress * 100);
    const total = Math.round(((phaseIndex + snapshot.phaseProgress) / 6) * 100);
    const isCarve = this.interactionMode === 'carve';
    this.root.innerHTML = `
      <section class="game-hud" aria-live="polite">
        <header class="phase-header">
          <span class="phase-count">0${phaseIndex + 1}<i>/06</i></span>
          <div><span class="eyebrow">当前工序</span><h1>${content.title}</h1><p>${content.instruction}</p></div>
          <div id="progress" class="progress-ring" role="progressbar" aria-label="当前工序进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}" style="--progress:${progress * 3.6}deg"><span>${progress}<small>%</small></span></div>
        </header>
        <div id="idle-hint" class="idle-hint" hidden><span aria-hidden="true">↗</span>沿发光区域缓慢滑动</div>
        <footer class="workbench-controls">
          <div class="tool-readout"><span class="eyebrow">当前工具</span><strong>${phaseConfig(snapshot.phase)?.toolLabel ?? '錾子'}</strong></div>
          <button class="mode-toggle ${isCarve ? 'mode-toggle--carve' : 'mode-toggle--rotate'}" type="button" data-action="toggle-mode" aria-label="${isCarve ? '雕刻模式' : '旋转模式'}">
            <span class="mode-toggle__icon">${isCarve ? '錾' : '↻'}</span>
            <span class="mode-toggle__label">${isCarve ? '雕刻' : '旋转'}</span>
          </button>
          <div class="toggle-pair">
            <label><input type="checkbox" data-control="sound" ${this.muted ? '' : 'checked'}><span>声音</span></label>
            <label><input type="checkbox" data-control="vibration" ${this.vibrationEnabled ? 'checked' : ''}><span>震动</span></label>
          </div>
          <button class="angle-action" type="button" data-action="angle">换个角度 <span aria-hidden="true">↻</span></button>
          <span class="overall-progress" aria-label="总进度 ${total}%"><i style="width:${total}%"></i></span>
        </footer>
      </section>`;
    this.scheduleIdleHint();
  }

  private renderResult(snapshot: UIState): void {
    const seconds = snapshot.elapsedSeconds ?? 0;
    const minutes = Math.floor(seconds / 60);
    const remainder = String(seconds % 60).padStart(2, '0');
    const score = Math.round(Math.max(0, Math.min(100, snapshot.score)));
    const facts = CULTURE_CARDS.map((fact, index) => `<li class="culture-card"><span>0${index + 1}</span><p>${fact}</p></li>`).join('');
    const sources = SOURCE_LINKS.map(({ label, url }) => `<li><a href="${url}" target="_blank" rel="noreferrer">${label}</a></li>`).join('');
    const credits = ASSET_CREDITS.map(({ title, creator, sourceUrl, licenseLabel, licenseUrl }) =>
      `<li><a href="${sourceUrl}" target="_blank" rel="noreferrer">${title}</a> · ${creator} · <a href="${licenseUrl}" target="_blank" rel="noreferrer">${licenseLabel}</a></li>`
    ).join('');
    this.root.innerHTML = `
      <section class="result-screen">
        <article class="result-card" aria-label="可截图保存的雕刻成果卡">
          <span class="eyebrow">曲阳石雕·数字工坊</span>
          <div class="seal" aria-label="曲阳小石匠">曲阳<br>小石匠</div>
          <div class="result-title"><p>CARVED IN STONE</p><h1>一凿成狮</h1><small>汉白玉小石狮·网页体验作品</small></div>
          <dl><div><dt>完成时间</dt><dd>${minutes}:${remainder}</dd></div><div><dt>匠心值</dt><dd>${score}</dd></div></dl>
          <p class="screenshot-note">可使用手机原生截图保存此卡片</p>
        </article>
        <ol class="culture-cards is-revealed">${facts}</ol>
        <nav class="result-actions" aria-label="完成后操作">
          <button class="primary-action" type="button" data-action="view-work">查看作品</button>
          <button class="secondary-action" type="button" data-action="reset">再雕一次</button>
          <a href="https://www.ihchina.cn/project_details/14011.html" target="_blank" rel="noreferrer">了解曲阳石雕</a>
          <details><summary>资料来源与素材署名</summary><ul>${sources}${credits}</ul></details>
        </nav>
      </section>`;
  }

  private scheduleIdleHint(): void {
    this.clearIdleTimer();
    if (!this.current || this.current.phase === 'intro' || this.current.phase === 'result') return;
    this.idleTimer = setTimeout(() => this.setIdleHint(true), 3000);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = undefined;
  }

  private handleClick = (event: Event): void => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const action = target.dataset.action;
    if (action === 'start') this.actions.onStart?.();
    if (action === 'reset') this.actions.onReset?.();
    if (action === 'angle') this.actions.onChangeAngle?.();
    if (action === 'reload') location.reload();
    if (action === 'toggle-mode') {
      this.interactionMode = this.interactionMode === 'carve' ? 'rotate' : 'carve';
      this.actions.onInteractionModeChange?.(this.interactionMode);
      if (this.current) this.renderHud(this.current);
    }
    if (action === 'advance') this.actions.onAdvanceIntermission?.();
    if (action === 'view-work') this.actions.onViewWork?.();
  };

  private handleChange = (event: Event): void => {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (event.target.dataset.control === 'sound') {
      this.muted = !event.target.checked;
      this.actions.onMutedChange?.(this.muted);
    }
    if (event.target.dataset.control === 'vibration') {
      this.vibrationEnabled = event.target.checked;
      this.actions.onVibrationChange?.(this.vibrationEnabled);
    }
  };
}
