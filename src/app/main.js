import { appConfig } from '../config/appConfig.js';
import * as dataSource from '../data/dataSource.js';
import { createIcon } from '../ui/icons.js';
import { createStore } from './state.js';
import { mountLandingView } from './views/landingView.js';
import { mountResultsView } from './views/resultsView.js';
import { mountScanningView } from './views/scanningView.js';

/* global TrelloPowerUp */

// Initialize Power-Up iframe interface if running inside Trello environment
let t = null;
if (typeof window !== 'undefined' && typeof window.TrelloPowerUp !== 'undefined') {
  try {
    t = window.TrelloPowerUp.iframe({
      appKey: appConfig.appKey,
      appName: appConfig.appName,
      appAuthor: appConfig.appAuthor,
    });
  } catch {
    // Standalone fallback
  }
}

// Global UI State Store
const store = createStore({
  view: 'landing', // 'landing' | 'scanning' | 'results'
  isAuthorized: false,
  landingMessage: '',
  scanResult: null,
  // Results view state
  resultsViewMode: 'unassigned', // 'unassigned' | 'all'
  selectedListIds: new Set(),
  searchQuery: '',
  sortOrder: 'list-asc', // 'list-asc' | 'list-desc' | 'name-asc' | 'name-desc'
  selectedCardIds: new Set(),
  collapsedListIds: new Set(),
  recentlyAssignedIds: new Set(),
  dialogOpen: false,
  dismissedTruncatedNotice: false,
});

// Check initial authorization state
if (t) {
  dataSource
    .isAuthorized(t)
    .then((authorized) => {
      store.setState({ isAuthorized: !!authorized });
    })
    .catch(() => {
      store.setState({ isAuthorized: false });
    });
} else {
  // Preview / dev mode without t
  dataSource.isAuthorized(null).then((authorized) => {
    store.setState({ isAuthorized: !!authorized });
  });
}

// Handles authorization revocation / expiration
async function handleAuthError(message = 'Please reconnect to Trello.') {
  await dataSource.clearAuthorization(t);
  store.setState({
    isAuthorized: false,
    view: 'landing',
    landingMessage: message,
  });
}

// App coordinator
function initApp() {
  const headerIcon = document.getElementById('headerIcon');
  if (headerIcon) {
    headerIcon.replaceChildren(createIcon('people'));
  }

  const viewContainer = document.getElementById('viewContainer');
  if (!viewContainer) {
    return;
  }

  let currentViewInstance = null;
  let activeViewName = null;

  function renderView(state) {
    if (state.view === activeViewName) {
      return;
    }

    // Teardown previous view instance if active
    if (currentViewInstance && typeof currentViewInstance.destroy === 'function') {
      currentViewInstance.destroy();
      currentViewInstance = null;
    }

    activeViewName = state.view;
    viewContainer.textContent = '';

    if (state.view === 'landing') {
      currentViewInstance = mountLandingView(viewContainer, {
        t,
        store,
        onStartScan: () => {
          store.setState({ view: 'scanning' });
        },
      });
    } else if (state.view === 'scanning') {
      currentViewInstance = mountScanningView(viewContainer, {
        t,
        dataSource,
        onComplete: (scanResult) => {
          const allListIds = new Set((scanResult.lists || []).map((l) => l.id));
          store.setState({
            scanResult,
            view: 'results',
            selectedListIds: allListIds,
            resultsViewMode: 'unassigned',
            searchQuery: '',
            sortOrder: 'list-asc',
            selectedCardIds: new Set(),
            collapsedListIds: new Set(),
            recentlyAssignedIds: new Set(),
            dialogOpen: false,
            dismissedTruncatedNotice: false,
          });
        },
        onBack: () => {
          store.setState({ view: 'landing' });
        },
        onAuthError: handleAuthError,
      });
    } else if (state.view === 'results') {
      currentViewInstance = mountResultsView(viewContainer, {
        t,
        store,
        onAuthError: handleAuthError,
      });
    }
  }

  // Subscribe to state changes for view switching
  store.subscribe(renderView);

  // Initial render
  renderView(store.getState());
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initApp);
} else {
  initApp();
}
