import { getAvatarColor } from '../../config/assignContent.js';
import { resultsContent } from '../../config/resultsContent.js';
import * as dataSource from '../../data/dataSource.js';
import { clear, el } from '../../ui/dom.js';
import { createIcon } from '../../ui/icons.js';
import {
  applyFilters,
  countsByList,
  getViewCards,
  groupByList,
  totals,
} from '../selectors.js';
import { createAssignDialog } from './assignDialog.js';

/**
 * Mounts the results view into the given container.
 *
 * @param {HTMLElement} container
 * @param {{
 *   t: any,
 *   store: any,
 *   onAuthError: (message: string) => void
 * }} param1
 * @returns {{ destroy: () => void }}
 */
export function mountResultsView(container, { t, store, onAuthError }) {
  let searchDebounceTimer = null;
  let unsubscribeStore = null;

  // Initialize selectedListIds to all list IDs if empty
  const state = store.getState();
  if (state.scanResult?.lists && state.selectedListIds.size === 0) {
    store.setState({
      selectedListIds: new Set(state.scanResult.lists.map((l) => l.id)),
    });
  }

  clear(container);

  // Left Sidebar
  const boardNameText = el('span', { class: 'board-name-text', attrs: { id: 'boardNameText' } });
  const boardSelectBox = el('div', {
    class: 'board-select-box',
    attrs: { id: 'boardSelectBox', role: 'group', 'aria-label': 'Active Trello board' },
  }, [
    el('span', { class: 'board-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('board')]),
    boardNameText,
  ]);

  const countPillUnassigned = el('span', { class: 'filter-count-pill', attrs: { id: 'countPillUnassigned' }, text: '0' });
  const filterRadioUnassigned = el('button', {
    class: 'filter-radio-item is-active',
    attrs: {
      type: 'button',
      id: 'filterRadioUnassigned',
      role: 'radio',
      'aria-checked': 'true',
    },
  }, [
    el('div', { class: 'filter-radio-left' }, [
      el('span', { class: 'filter-radio-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('userUnassigned')]),
      el('span', { class: 'filter-radio-label', text: 'Unassigned Cards' }),
    ]),
    countPillUnassigned,
  ]);

  const countPillAll = el('span', { class: 'filter-count-pill', attrs: { id: 'countPillAll' }, text: '0' });
  const filterRadioAll = el('button', {
    class: 'filter-radio-item',
    attrs: {
      type: 'button',
      id: 'filterRadioAll',
      role: 'radio',
      'aria-checked': 'false',
    },
  }, [
    el('div', { class: 'filter-radio-left' }, [
      el('span', { class: 'filter-radio-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('layers')]),
      el('span', { class: 'filter-radio-label', text: 'All Cards' }),
    ]),
    countPillAll,
  ]);

  const listsChecklist = el('div', { class: 'lists-checklist', attrs: { id: 'listsChecklist' } });

  const btnResetFilters = el('button', {
    class: 'btn-reset-filters',
    attrs: { type: 'button', id: 'btnResetFilters' },
  }, [
    el('span', { attrs: { 'aria-hidden': 'true' } }, [createIcon('refresh')]),
    el('span', { text: resultsContent.copy.resetFilters }),
  ]);

  const sidebar = el('aside', {
    class: 'results-sidebar',
    attrs: { 'aria-label': 'Filters and lists' },
  }, [
    el('div', { class: 'sidebar-section' }, [
      el('span', { class: 'sidebar-heading', text: 'Board' }),
      boardSelectBox,
    ]),
    el('div', { class: 'sidebar-section' }, [
      el('span', { class: 'sidebar-heading', text: 'Filters' }),
      el('div', { class: 'filter-group', attrs: { role: 'radiogroup', 'aria-label': 'Card view filter' } }, [
        filterRadioUnassigned,
        filterRadioAll,
      ]),
    ]),
    el('div', { class: 'sidebar-section' }, [
      el('span', { class: 'sidebar-heading', text: 'Lists' }),
      listsChecklist,
    ]),
    el('div', { class: 'sidebar-footer' }, [btnResetFilters]),
  ]);

  // Main Column Header & Toolbar
  const resultsTitle = el('h1', { class: 'results-title', attrs: { id: 'resultsTitle' } });
  const resultsSubtext = el('p', { class: 'results-subtext', attrs: { id: 'resultsSubtext' } });

  const btnAssignMembers = el('button', {
    class: 'btn-assign-members',
    attrs: {
      type: 'button',
      id: 'btnAssignMembers',
      disabled: 'true',
      title: resultsContent.copy.assignButtonTooltip,
      'aria-label': 'Assign members to selected cards',
    },
  }, [
    el('span', { attrs: { 'aria-hidden': 'true' } }, [createIcon('userPlus')]),
    el('span', { text: resultsContent.copy.assignButtonLabel }),
  ]);

  const searchInput = el('input', {
    class: 'search-input',
    attrs: {
      type: 'text',
      id: 'searchInput',
      placeholder: resultsContent.copy.searchPlaceholder,
      'aria-label': 'Search cards',
    },
  });

  const sortSelect = el('select', {
    class: 'sort-select',
    attrs: { id: 'sortSelect', 'aria-label': 'Sort cards by' },
  }, resultsContent.sortOptions.map((opt) => el('option', { attrs: { value: opt.id }, text: opt.label })));

  const btnRefreshCards = el('button', {
    class: 'btn-refresh-cards',
    attrs: {
      type: 'button',
      id: 'btnRefreshCards',
      title: 'Refresh cards from Trello',
      'aria-label': 'Refresh cards',
    },
  }, [
    el('span', { class: 'refresh-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('refresh')]),
    el('span', { class: 'refresh-text', text: 'Refresh' }),
  ]);

  const headerRegion = el('div', { class: 'results-header-region' }, [
    el('div', { class: 'results-top-row' }, [
      el('div', { class: 'results-heading-box' }, [resultsTitle, resultsSubtext]),
      btnAssignMembers,
    ]),
    el('div', { class: 'results-toolbar' }, [
      el('div', { class: 'search-input-wrapper' }, [
        el('span', { class: 'search-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('search')]),
        searchInput,
      ]),
      el('div', {
        class: 'results-toolbar-right',
        style: 'display: flex; align-items: center; gap: 8px;',
      }, [
        el('div', { class: 'sort-select-wrapper' }, [
          el('label', { class: 'sort-label', attrs: { for: 'sortSelect' }, text: resultsContent.copy.sortLabel }),
          sortSelect,
        ]),
        btnRefreshCards,
      ]),
    ]),
  ]);

  const resultsNoticesArea = el('div', {
    attrs: { id: 'resultsNoticesArea' },
    style: 'display: flex; flex-direction: column;',
  });

  const resultsCardsContainer = el('div', {
    class: 'results-cards-container',
    attrs: {
      id: 'resultsCardsContainer',
      tabindex: '0',
      'aria-label': 'Grouped cards list',
    },
  });

  const main = el('main', { class: 'results-main' }, [
    headerRegion,
    resultsNoticesArea,
    resultsCardsContainer,
  ]);

  const assignDialogHost = el('div', { attrs: { id: 'assignDialogHost' } });

  const resultsView = el('div', { class: 'results-view' }, [
    sidebar,
    main,
    assignDialogHost,
  ]);

  container.appendChild(resultsView);

  // Refresh Cards Handler
  let isRefreshing = false;

  async function refreshCards(options = {}) {
    if (isRefreshing) return;
    isRefreshing = true;
    updateRefreshUI(true);

    try {
      const freshScanResult = await dataSource.startScan(t, () => {});
      if (freshScanResult && Array.isArray(freshScanResult.cards)) {
        const currentState = store.getState();
        const currentSelected = currentState.selectedCardIds || new Set();
        const freshCardMap = new Map(freshScanResult.cards.map((c) => [c.id, c]));

        // Keep selections only for cards that remain truly unassigned
        const validSelected = new Set();
        currentSelected.forEach((id) => {
          const card = freshCardMap.get(id);
          if (card && (!card.idMembers || card.idMembers.length === 0)) {
            validSelected.add(id);
          }
        });

        // Retain or refresh selectedListIds
        const nextListIds = new Set(
          currentState.selectedListIds && currentState.selectedListIds.size > 0
            ? currentState.selectedListIds
            : (freshScanResult.lists || []).map((l) => l.id)
        );

        store.setState({
          scanResult: freshScanResult,
          selectedCardIds: validSelected,
          selectedListIds: nextListIds,
          ...(options.viewMode ? { resultsViewMode: options.viewMode } : {}),
          ...(options.recentlyAssignedIds ? { recentlyAssignedIds: options.recentlyAssignedIds } : {}),
        });
      }
    } catch (err) {
      if (err?.kind === 'auth' && typeof onAuthError === 'function') {
        onAuthError('Authorization expired. Please reconnect to Trello.');
      }
    } finally {
      isRefreshing = false;
      updateRefreshUI(false);
    }
  }

  function updateRefreshUI(spinning) {
    if (!btnRefreshCards) return;
    if (spinning) {
      btnRefreshCards.classList.add('is-refreshing');
      btnRefreshCards.disabled = true;
      btnRefreshCards.setAttribute('aria-busy', 'true');
    } else {
      btnRefreshCards.classList.remove('is-refreshing');
      btnRefreshCards.disabled = false;
      btnRefreshCards.removeAttribute('aria-busy');
    }
  }

  btnRefreshCards.addEventListener('click', () => {
    refreshCards();
  });

  // Member lookup map
  function getMemberMap() {
    const { scanResult } = store.getState();
    const map = new Map();
    (scanResult?.members || []).forEach((m) => map.set(m.id, m));
    return map;
  }

  // Create Assign Dialog Controller
  const assignDialog = createAssignDialog({
    container: assignDialogHost,
    t,
    store,
    triggerButton: btnAssignMembers,
    onSuccess: ({ succeededCardIds = [], member, action }) => {
      // 1. Immediate optimistic update of scanResult in memory
      const currentState = store.getState();
      const memberId = member?.id;
      const nextCards = (currentState.scanResult?.cards || []).map((card) => {
        if (succeededCardIds.includes(card.id)) {
          const nextMembers = memberId
            ? (card.idMembers.includes(memberId) ? card.idMembers : [...card.idMembers, memberId])
            : card.idMembers;
          return { ...card, idMembers: nextMembers };
        }
        return card;
      });

      const nextScanResult = {
        ...currentState.scanResult,
        cards: nextCards,
      };

      // 2. Remove succeeded IDs from selectedCardIds
      const nextSelectedCardIds = new Set(currentState.selectedCardIds);
      succeededCardIds.forEach((id) => nextSelectedCardIds.delete(id));

      const targetViewMode = action === 'view' ? 'all' : 'unassigned';
      const recentIds = action === 'view' ? new Set(succeededCardIds) : new Set();

      store.setState({
        scanResult: nextScanResult,
        selectedCardIds: nextSelectedCardIds,
        resultsViewMode: targetViewMode,
        recentlyAssignedIds: recentIds,
      });

      if (action !== 'view') {
        resultsCardsContainer?.focus();
      }

      // 3. Automatically fetch the live unassigned cards from Trello REST API to guarantee real sync
      refreshCards({
        viewMode: targetViewMode,
        recentlyAssignedIds: recentIds,
      });
    },
    onAuthError,
  });

  /**
   * Updates dismissible notices (Truncated and Recently Updated)
   */
  function updateNotices(currentState) {
    if (!resultsNoticesArea) return;
    clear(resultsNoticesArea);

    const { scanResult, recentlyAssignedIds, dismissedTruncatedNotice } = currentState;

    // Recently Updated Notice
    if (recentlyAssignedIds && recentlyAssignedIds.size > 0) {
      const banner = el('div', { class: 'dismissible-banner banner-recently-assigned' }, [
        el('span', { text: `Showing ${recentlyAssignedIds.size} card${recentlyAssignedIds.size === 1 ? '' : 's'} you just updated.` }),
        el('button', {
          class: 'btn-banner-clear',
          attrs: { type: 'button' },
          text: 'Clear',
          on: {
            click: () => {
              store.setState({ recentlyAssignedIds: new Set() });
            },
          },
        }),
      ]);
      resultsNoticesArea.appendChild(banner);
    }

    // Truncated Board Notice (first 1000 cards)
    if (scanResult?.truncated && !dismissedTruncatedNotice) {
      const banner = el('div', { class: 'dismissible-banner banner-truncated' }, [
        el('span', { text: 'Showing the first 1000 cards on this board.' }),
        el('button', {
          class: 'btn-banner-clear',
          attrs: { type: 'button' },
          text: 'Dismiss',
          on: {
            click: () => {
              store.setState({ dismissedTruncatedNotice: true });
            },
          },
        }),
      ]);
      resultsNoticesArea.appendChild(banner);
    }
  }

  /**
   * Updates sidebar counts and list checkboxes
   */
  function updateSidebar(currentState) {
    const { scanResult, resultsViewMode, selectedListIds } = currentState;
    if (!scanResult) return;

    if (boardNameText) {
      boardNameText.textContent = scanResult.board.name;
    }

    // Totals
    const tCounts = totals(scanResult);
    if (countPillUnassigned) countPillUnassigned.textContent = tCounts.unassigned.toString();
    if (countPillAll) countPillAll.textContent = tCounts.all.toString();

    // Active tab styling
    const isUnassigned = resultsViewMode === 'unassigned';
    if (filterRadioUnassigned) {
      filterRadioUnassigned.classList.toggle('is-active', isUnassigned);
      filterRadioUnassigned.setAttribute('aria-checked', isUnassigned.toString());
    }
    if (filterRadioAll) {
      filterRadioAll.classList.toggle('is-active', !isUnassigned);
      filterRadioAll.setAttribute('aria-checked', (!isUnassigned).toString());
    }

    // List checkboxes
    const listCounts = countsByList(scanResult, resultsViewMode);
    if (listsChecklist) {
      clear(listsChecklist);
      scanResult.lists.forEach((list) => {
        const checkbox = el('input', {
          class: 'custom-checkbox',
          attrs: {
            type: 'checkbox',
            'aria-label': `Show ${list.name} cards`,
          },
          on: {
            change: (e) => {
              const nextSet = new Set(store.getState().selectedListIds);
              if (e.target.checked) {
                nextSet.add(list.id);
              } else {
                nextSet.delete(list.id);
              }
              store.setState({ selectedListIds: nextSet });
            },
          },
        });
        checkbox.checked = selectedListIds.has(list.id);

        const row = el('label', { class: 'list-check-row' }, [
          el('div', { class: 'list-check-left' }, [
            checkbox,
            el('span', { class: 'list-name-label', text: list.name }),
          ]),
          el('span', { class: 'list-count-pill', text: (listCounts[list.id] || 0).toString() }),
        ]);

        listsChecklist.appendChild(row);
      });
    }
  }

  /**
   * Updates main column heading and Assign Members CTA
   */
  function updateMainHeader(currentState) {
    const { scanResult, resultsViewMode, selectedCardIds } = currentState;
    if (!scanResult) return;

    const tCounts = totals(scanResult);
    const count = resultsViewMode === 'unassigned' ? tCounts.unassigned : tCounts.all;

    if (resultsTitle) {
      clear(resultsTitle);
      const numSpan = el('span', { class: 'results-title-number', text: count.toString() });
      resultsTitle.appendChild(numSpan);

      if (resultsViewMode === 'unassigned') {
        const textNode = document.createTextNode(
          ` Unassigned Card${count === 1 ? '' : 's'} Found `
        );
        resultsTitle.appendChild(textNode);

        const sparkSpan = el('span', {
          class: 'results-title-spark',
          attrs: { 'aria-hidden': 'true' },
        }, [createIcon('spark')]);
        resultsTitle.appendChild(sparkSpan);
      } else {
        const textNode = document.createTextNode(` Card${count === 1 ? '' : 's'}`);
        resultsTitle.appendChild(textNode);
      }
    }

    if (resultsSubtext) {
      resultsSubtext.textContent =
        resultsViewMode === 'unassigned'
          ? resultsContent.copy.unassignedSubtext
          : resultsContent.copy.allSubtext;
    }

    // Assign button state
    if (btnAssignMembers) {
      const hasSelection = selectedCardIds.size > 0;
      btnAssignMembers.disabled = !hasSelection;
      if (!hasSelection) {
        btnAssignMembers.setAttribute('title', resultsContent.copy.assignButtonTooltip);
      } else {
        btnAssignMembers.removeAttribute('title');
      }
    }
  }

  /**
   * Updates the scrollable cards area
   */
  function updateCardsList(currentState) {
    const {
      scanResult,
      resultsViewMode,
      selectedListIds,
      searchQuery,
      sortOrder,
      selectedCardIds,
      collapsedListIds,
      recentlyAssignedIds,
    } = currentState;
    if (!resultsCardsContainer || !scanResult) return;

    clear(resultsCardsContainer);

    let viewCards = getViewCards(scanResult, resultsViewMode);

    // If recentlyAssignedIds filter is active, filter cards to those IDs
    if (recentlyAssignedIds && recentlyAssignedIds.size > 0) {
      viewCards = viewCards.filter((c) => recentlyAssignedIds.has(c.id));
    }

    const filteredCards = applyFilters(viewCards, {
      listIds: selectedListIds,
      query: searchQuery,
    });

    // Empty state 1: No cards at all for this mode
    if (viewCards.length === 0) {
      const box = el('div', { class: 'empty-state-box' }, [
        el('h3', { class: 'empty-state-title', text: resultsContent.copy.emptyUnassigned.title }),
        el('p', { class: 'empty-state-subtitle', text: resultsContent.copy.emptyUnassigned.subtitle }),
      ]);
      resultsCardsContainer.appendChild(box);
      return;
    }

    // Empty state 2: Filters match zero cards
    if (filteredCards.length === 0) {
      const box = el('div', { class: 'empty-state-box' }, [
        el('h3', { class: 'empty-state-title', text: resultsContent.copy.emptyFilter.title }),
        el('p', { class: 'empty-state-subtitle', text: resultsContent.copy.emptyFilter.subtitle }),
        el('button', {
          class: 'btn-reset-filters',
          attrs: { type: 'button' },
          style: 'max-width: 160px;',
          text: resultsContent.copy.emptyFilter.button,
          on: { click: handleResetFilters },
        }),
      ]);
      resultsCardsContainer.appendChild(box);
      return;
    }

    // Group cards by list
    const groups = groupByList(filteredCards, scanResult.lists, sortOrder);
    const memberMap = getMemberMap();

    groups.forEach(({ list, cards }) => {
      const isCollapsed = collapsedListIds.has(list.id);

      // Checkbox state for group
      const selectedInGroup = cards.filter((c) => selectedCardIds.has(c.id)).length;
      const allSelectedInGroup = selectedInGroup === cards.length && cards.length > 0;
      const someSelectedInGroup = selectedInGroup > 0 && !allSelectedInGroup;

      // Group Header
      const groupCheckbox = el('input', {
        class: 'custom-checkbox',
        attrs: {
          type: 'checkbox',
          'aria-label': `Select all cards in ${list.name}`,
        },
        on: {
          change: (e) => {
            const nextSet = new Set(store.getState().selectedCardIds);
            if (e.target.checked) {
              cards.forEach((c) => nextSet.add(c.id));
            } else {
              cards.forEach((c) => nextSet.delete(c.id));
            }
            store.setState({ selectedCardIds: nextSet });
          },
        },
      });
      groupCheckbox.checked = allSelectedInGroup;
      groupCheckbox.indeterminate = someSelectedInGroup;

      const title = el('h2', { class: 'group-title', text: list.name });
      const countPill = el('span', { class: 'group-count-pill', text: cards.length.toString() });

      const toggleBtn = el('button', {
        class: 'btn-toggle-group',
        attrs: {
          type: 'button',
          'aria-label': `Toggle ${list.name} group`,
          'aria-expanded': (!isCollapsed).toString(),
        },
        on: {
          click: () => {
            const nextCollapsed = new Set(store.getState().collapsedListIds);
            if (isCollapsed) {
              nextCollapsed.delete(list.id);
            } else {
              nextCollapsed.add(list.id);
            }
            store.setState({ collapsedListIds: nextCollapsed });
          },
        },
      }, [createIcon(isCollapsed ? 'chevronDown' : 'chevronUp')]);

      const header = el('div', { class: 'group-header' }, [
        el('div', { class: 'group-header-left' }, [groupCheckbox, title, countPill]),
        toggleBtn,
      ]);

      const groupCard = el('article', { class: 'card-group' }, [header]);

      // Group Cards (when not collapsed)
      if (!isCollapsed) {
        const cardsList = el('div', { class: 'group-cards-list' });

        cards.forEach((card) => {
          const cardCheckbox = el('input', {
            class: 'custom-checkbox',
            attrs: {
              type: 'checkbox',
              'aria-label': `Select card ${card.name}`,
            },
            on: {
              change: (e) => {
                const nextSet = new Set(store.getState().selectedCardIds);
                if (e.target.checked) {
                  nextSet.add(card.id);
                } else {
                  nextSet.delete(card.id);
                }
                store.setState({ selectedCardIds: nextSet });
              },
            },
          });
          cardCheckbox.checked = selectedCardIds.has(card.id);

          const nameSpan = el('span', { class: 'card-title', text: card.name });

          // Assigned members initials badges (between card name and label chips)
          const membersBadgeWrapper = el('div', { class: 'card-members-badges' });

          if (Array.isArray(card.idMembers) && card.idMembers.length > 0) {
            const assignedMembers = card.idMembers
              .map((id) => memberMap.get(id))
              .filter(Boolean);

            const displayMembers = assignedMembers.slice(0, 2);
            displayMembers.forEach((m) => {
              const color = getAvatarColor(m.id);
              const badge = el('span', {
                class: 'member-initials-badge',
                attrs: { title: m.fullName },
                style: `background-color: ${color.bg}; color: ${color.text};`,
                text: m.initials,
              });
              membersBadgeWrapper.appendChild(badge);
            });

            if (assignedMembers.length > 2) {
              const moreBadge = el('span', {
                class: 'member-badge-more',
                text: `+${assignedMembers.length - 2}`,
              });
              membersBadgeWrapper.appendChild(moreBadge);
            }
          }

          const labelsWrapper = el('div', { class: 'card-labels' });

          if (Array.isArray(card.labels) && card.labels.length > 0) {
            const firstLabel = card.labels[0];
            const colorClass =
              resultsContent.labelColors[firstLabel.color] || 'chip-gray';

            const chip = el('span', { class: `label-chip ${colorClass}` }, [
              el('span', { class: 'label-chip-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('tag')]),
              document.createTextNode(` ${firstLabel.name}`),
            ]);
            labelsWrapper.appendChild(chip);

            if (card.labels.length > 1) {
              const moreChip = el('span', {
                class: 'chip-more',
                text: `+${card.labels.length - 1}`,
              });
              labelsWrapper.appendChild(moreChip);
            }
          }

          const openBtn = el('button', {
            class: 'btn-open-card',
            attrs: {
              type: 'button',
              'aria-label': `Open card ${card.name}`,
            },
            on: {
              click: () => {
                dataSource.openCard(t, card.id);
              },
            },
          }, [createIcon('externalLink')]);

          const rowChildren = [cardCheckbox, nameSpan];
          if (card.idMembers?.length > 0) {
            rowChildren.push(membersBadgeWrapper);
          }
          rowChildren.push(labelsWrapper, openBtn);

          const row = el('div', { class: 'card-row' }, rowChildren);
          cardsList.appendChild(row);
        });

        groupCard.appendChild(cardsList);
      }

      resultsCardsContainer.appendChild(groupCard);
    });
  }

  function handleResetFilters() {
    const currentState = store.getState();
    const allListIds = new Set((currentState.scanResult?.lists || []).map((l) => l.id));
    if (searchInput) searchInput.value = '';
    if (sortSelect) sortSelect.value = 'list-asc';

    store.setState({
      resultsViewMode: 'unassigned',
      selectedListIds: allListIds,
      searchQuery: '',
      sortOrder: 'list-asc',
      recentlyAssignedIds: new Set(),
      // selectedCardIds is deliberately preserved!
    });
  }

  // Event Listeners
  filterRadioUnassigned.addEventListener('click', () => {
    store.setState({ resultsViewMode: 'unassigned', recentlyAssignedIds: new Set() });
  });

  filterRadioAll.addEventListener('click', () => {
    store.setState({ resultsViewMode: 'all', recentlyAssignedIds: new Set() });
  });

  btnResetFilters.addEventListener('click', handleResetFilters);

  // Search input debounced handler (does NOT re-render input to maintain caret & focus)
  searchInput.addEventListener('input', (e) => {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      store.setState({ searchQuery: e.target.value });
    }, 150);
  });

  sortSelect.addEventListener('change', (e) => {
    store.setState({ sortOrder: e.target.value });
  });

  btnAssignMembers.addEventListener('click', () => {
    if (store.getState().selectedCardIds.size > 0) {
      assignDialog.open();
    }
  });

  // Subscribe to store updates
  unsubscribeStore = store.subscribe((currentState) => {
    updateNotices(currentState);
    updateSidebar(currentState);
    updateMainHeader(currentState);
    updateCardsList(currentState);
  });

  // Initial render
  const initial = store.getState();
  if (sortSelect) sortSelect.value = initial.sortOrder;
  if (searchInput) searchInput.value = initial.searchQuery;

  updateNotices(initial);
  updateSidebar(initial);
  updateMainHeader(initial);
  updateCardsList(initial);

  return {
    destroy() {
      clearTimeout(searchDebounceTimer);
      if (typeof unsubscribeStore === 'function') unsubscribeStore();
      assignDialog.close();
    },
  };
}
