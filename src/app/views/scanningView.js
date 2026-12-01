import { scanContent } from '../../config/scanContent.js';
import { clear, createBottomWave, el } from '../../ui/dom.js';
import { createIcon } from '../../ui/icons.js';

/**
 * Mounts the scanning/progress screen view into the given container.
 *
 * @param {HTMLElement} container
 * @param {{
 *   t: any,
 *   dataSource: any,
 *   onComplete: (scanResult: any) => void,
 *   onBack: () => void,
 *   onAuthError: (message: string) => void
 * }} params
 * @returns {{ destroy: () => void }}
 */
export function mountScanningView(container, { t, dataSource, onComplete, onBack, onAuthError }) {
  let isCancelled = false;

  clear(container);

  // Centered Scanning Illustration
  const imgEl = el('img', {
    class: 'scanning-illustration',
    attrs: {
      id: 'scanningIllustration',
      src: './assets/scanning-illustration.png',
      alt: 'Illustration of scanning cards',
    },
  });

  const fallbackEl = el(
    'div',
    {
      class: 'illustration-fallback',
      attrs: {
        id: 'scanningFallback',
        role: 'img',
        'aria-label': 'Scanning illustration placeholder',
      },
      style: 'display: none;',
    },
    [
      el('span', { class: 'fallback-title', text: 'Scanning Illustration' }),
      el('span', { class: 'fallback-desc', text: 'public/assets/scanning-illustration.png' }),
    ]
  );

  const illustrationWrapper = el('div', { class: 'scanning-illustration-wrapper' }, [imgEl, fallbackEl]);

  // Heading & Subtext
  const headingEl = el('h1', { class: 'scanning-heading', attrs: { id: 'scanningHeading' }, text: scanContent.title });
  const subtextEl = el('p', { class: 'scanning-subtext', attrs: { id: 'scanningSubtext' }, text: scanContent.subtitle });

  // Progress Bar
  const fillEl = el('div', { class: 'progress-fill', attrs: { id: 'progressFill' }, style: { width: '0%' } });
  const trackEl = el(
    'div',
    {
      class: 'progress-track',
      attrs: {
        role: 'progressbar',
        'aria-valuenow': '0',
        'aria-valuemin': '0',
        'aria-valuemax': '100',
        id: 'progressBarTrack',
      },
    },
    [fillEl]
  );
  const percentEl = el('span', { class: 'progress-percent', attrs: { id: 'progressPercent', 'aria-hidden': 'true' }, text: '0%' });

  const progressContainer = el('div', { class: 'progress-container' }, [trackEl, percentEl]);

  // 3-Step rounded row container
  const stepsCard = el('div', { class: 'scan-steps-card', attrs: { id: 'scanStepsCard', role: 'list' } });

  // Polite aria-live status for screen readers
  const liveEl = el('div', {
    class: 'sr-only',
    attrs: {
      id: 'scanLiveRegion',
      role: 'status',
      'aria-live': 'polite',
    },
    style: 'position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0,0,0,0);',
    text: 'Connecting to board... 0%',
  });

  const mainContentEl = el(
    'div',
    {
      attrs: { id: 'scanningMainContent' },
      style: 'width: 100%; display: flex; flex-direction: column; align-items: center;',
    },
    [progressContainer, stepsCard, liveEl]
  );

  // Error State Container (hidden by default)
  const errorContainerEl = el('div', { attrs: { id: 'scanningErrorContainer' }, style: 'display: none;' });

  const scanningView = el('div', { class: 'scanning-view' }, [
    illustrationWrapper,
    headingEl,
    subtextEl,
    mainContentEl,
    errorContainerEl,
  ]);

  const waveContainer = createBottomWave();

  container.appendChild(scanningView);
  container.appendChild(waveContainer);

  // Illustration fallback handling
  const showFallback = () => {
    imgEl.style.display = 'none';
    fallbackEl.style.display = 'flex';
  };
  imgEl.addEventListener('error', showFallback);
  if (imgEl.complete && imgEl.naturalWidth === 0) {
    showFallback();
  }

  // Render 3-step row
  function renderSteps(currentStage, isFinished) {
    clear(stepsCard);

    const stages = ['connect', 'scan', 'analyze'];
    const currentIdx = isFinished ? 3 : stages.indexOf(currentStage);

    scanContent.steps.forEach((step, idx) => {
      if (idx > 0) {
        const divider = el('div', { class: 'step-divider', attrs: { 'aria-hidden': 'true' } });
        stepsCard.appendChild(divider);
      }

      let stateClass = 'is-pending';
      if (idx < currentIdx) {
        stateClass = 'is-done';
      } else if (idx === currentIdx) {
        stateClass = 'is-active';
      }

      const badge = el('div', { class: 'step-badge', attrs: { 'aria-hidden': 'true' } });
      if (stateClass === 'is-done') {
        badge.appendChild(createIcon('check'));
      }

      const label = el('span', { class: 'step-label', text: step.label });

      const item = el('div', { class: ['step-item', stateClass], attrs: { role: 'listitem' } }, [badge, label]);
      stepsCard.appendChild(item);
    });
  }

  function updateProgress({ stage, percent }) {
    if (isCancelled) return;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));

    trackEl.setAttribute('aria-valuenow', clamped.toString());
    fillEl.style.width = `${clamped}%`;
    percentEl.textContent = `${clamped}%`;

    const isComplete = clamped >= 100;
    renderSteps(stage, isComplete);

    liveEl.textContent = `${stage}: ${clamped}%`;
  }

  function showError(err) {
    if (isCancelled) return;

    // Check if error is an auth failure
    if (err?.kind === 'auth' || err?.status === 401) {
      if (typeof onAuthError === 'function') {
        onAuthError('Authorization expired. Please reconnect to Trello.');
      }
      return;
    }

    mainContentEl.style.display = 'none';

    const friendlyMsg =
      err?.message && err.message !== 'Network error occurred' && err.message !== 'Failed to fetch'
        ? err.message
        : scanContent.error.errorMessages?.[err?.kind] || scanContent.error.defaultMessage;

    clear(errorContainerEl);

    const retryBtn = el(
      'button',
      {
        class: 'btn-retry',
        attrs: { type: 'button', id: 'btnRetryScan' },
        text: scanContent.error.retryLabel,
        on: {
          click: () => {
            errorContainerEl.style.display = 'none';
            mainContentEl.style.display = 'flex';
            executeScan();
          },
        },
      }
    );

    const backBtn = el(
      'button',
      {
        class: 'btn-back-landing',
        attrs: { type: 'button', id: 'btnBackScan' },
        text: scanContent.error.backLabel,
        on: {
          click: () => {
            if (typeof onBack === 'function') onBack();
          },
        },
      }
    );

    const errorCard = el(
      'div',
      { class: 'scan-error-card', attrs: { role: 'alert' } },
      [
        el('p', { class: 'scan-error-text', attrs: { id: 'scanErrorMessage' }, text: friendlyMsg }),
        el('div', { class: 'scan-error-actions' }, [retryBtn, backBtn]),
      ]
    );

    errorContainerEl.appendChild(errorCard);
    errorContainerEl.style.display = 'block';
  }

  async function executeScan() {
    updateProgress({ stage: 'connect', percent: 0 });

    try {
      const result = await dataSource.startScan(t, updateProgress);
      if (isCancelled) return;

      // Hold at 100% for completionHoldMs (~300ms) as required
      updateProgress({ stage: 'analyze', percent: 100 });
      await new Promise((r) => setTimeout(r, scanContent.timing.completionHoldMs));

      if (!isCancelled && typeof onComplete === 'function') {
        onComplete(result);
      }
    } catch (err) {
      showError(err);
    }
  }

  // Start initial steps and scan
  renderSteps('connect', false);
  executeScan();

  return {
    destroy() {
      isCancelled = true;
      imgEl.removeEventListener('error', showFallback);
    },
  };
}
