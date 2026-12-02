import { appConfig } from '../../config/appConfig.js';
import { landingContent } from '../../config/landingContent.js';
import * as dataSource from '../../data/dataSource.js';
import { clear, createBottomWave, el } from '../../ui/dom.js';
import { createIcon } from '../../ui/icons.js';

/**
 * Mounts the landing screen view into the given container.
 *
 * @param {HTMLElement} container - The container element to mount into
 * @param {{
 *   t: any,
 *   store: any,
 *   onStartScan: () => void
 * }} handlers
 * @returns {{ destroy: () => void }}
 */
export function mountLandingView(container, { t, store, onStartScan }) {
  const currentState = store.getState();

  clear(container);

  // Left Column: Illustration
  const imgEl = el('img', {
    class: 'landing-illustration',
    attrs: {
      id: 'landingIllustration',
      src: './assets/landing-illustration.png',
      alt: 'Illustration of Trello board cards and unassigned member card search',
    },
  });

  const fallbackEl = el(
    'div',
    {
      class: 'illustration-fallback',
      attrs: {
        id: 'illustrationFallback',
        role: 'img',
        'aria-label': 'Illustration placeholder',
      },
      style: 'display: none;',
    },
    [
      el('span', { class: 'fallback-title', text: 'Illustration Area' }),
      el('span', { class: 'fallback-desc', text: 'public/assets/landing-illustration.png' }),
    ]
  );

  const leftCol = el('section', { class: 'landing-illustration-col', attrs: { 'aria-label': 'Visual illustration' } }, [
    el('div', { class: 'landing-illustration-wrapper' }, [imgEl, fallbackEl]),
  ]);

  // Right Column: Overview & CTA
  const titleEl = el('h1', { class: 'landing-title', attrs: { id: 'landingTitle' }, text: landingContent.title });
  const subtitleEl = el('p', { class: 'landing-subtitle', attrs: { id: 'landingSubtitle' }, text: landingContent.subtitle });

  const inlineMsgEl = el('div', {
    class: 'landing-inline-message',
    attrs: {
      id: 'landingInlineMessage',
      role: 'alert',
    },
    style: currentState.landingMessage ? 'display: block;' : 'display: none;',
    text: currentState.landingMessage || '',
  });

  function showInlineMessage(msg) {
    inlineMsgEl.textContent = msg;
    inlineMsgEl.style.display = 'block';
  }

  // Feature rows
  const featureListEl = el('ul', { class: 'feature-list', attrs: { id: 'featureList', role: 'list' } });
  if (Array.isArray(landingContent.features)) {
    landingContent.features.forEach((feature) => {
      const iconTile = el('div', { class: 'feature-icon-tile', attrs: { 'aria-hidden': 'true' } }, [
        createIcon(feature.icon),
      ]);

      const info = el('div', { class: 'feature-info' }, [
        el('div', { class: 'feature-title', text: feature.title }),
        el('p', { class: 'feature-description', text: feature.description }),
      ]);

      const li = el('li', { class: 'feature-item' }, [iconTile, info]);
      featureListEl.appendChild(li);
    });
  }

  // CTA button
  const btnIconStart = el('span', { class: 'btn-icon', attrs: { id: 'btnIconStart', 'aria-hidden': 'true' } }, [
    createIcon('search'),
  ]);
  const btnLabel = el('span', { class: 'btn-label', attrs: { id: 'btnLabel' }, text: landingContent.cta.label });
  const btnIconEnd = el('span', { class: 'btn-icon', attrs: { id: 'btnIconEnd', 'aria-hidden': 'true' } }, [
    createIcon('arrowRight'),
  ]);

  /**
   * Scan Board click handler.
   * MUST stay synchronous up to the authorize call (NO await before it)
   * to preserve the user gesture and prevent browser popup blocking.
   */
  const handleScanClick = () => {
    const stubsEnabled = import.meta.env.VITE_ENABLE_STUBS === 'true';
    const isStub =
      stubsEnabled &&
      (!t ||
        (typeof window !== 'undefined' &&
          window.location &&
          window.location.search.includes('stub=')));

    if (!isStub && (!appConfig.appKey || appConfig.appKey === 'your_key_here')) {
      showInlineMessage(
        'Trello App Key is missing or not configured. Please ensure TRELLO_APP_KEY is set in your environment and redeploy.'
      );
      return;
    }

    const isAuth = store.getState().isAuthorized;

    if (isAuth) {
      store.setState({ landingMessage: '' });
      onStartScan();
    } else {
      // Synchronous authorize invocation directly inside click event
      dataSource
        .authorize(t)
        .then(() => {
          store.setState({ isAuthorized: true, landingMessage: '' });
          onStartScan();
        })
        .catch(() => {
          showInlineMessage('Authorization is needed to scan your board. Try again.');
        });
    }
  };

  const btnScan = el(
    'button',
    {
      class: 'btn-scan',
      attrs: {
        type: 'button',
        id: 'btnScan',
        'aria-label': 'Scan Board for unassigned cards',
      },
      on: {
        click: handleScanClick,
      },
    },
    [btnIconStart, btnLabel, btnIconEnd]
  );

  const rightCol = el('section', { class: 'landing-content-col', attrs: { 'aria-label': 'Power-Up overview' } }, [
    titleEl,
    subtitleEl,
    inlineMsgEl,
    featureListEl,
    el('div', { class: 'landing-cta-wrapper' }, [btnScan]),
  ]);

  const landingView = el('div', { class: 'landing-view' }, [leftCol, rightCol]);

  // Decorative bottom wave
  const waveContainer = createBottomWave();

  container.appendChild(landingView);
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

  return {
    destroy() {
      btnScan.removeEventListener('click', handleScanClick);
      imgEl.removeEventListener('error', showFallback);
    },
  };
}
