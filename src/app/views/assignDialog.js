import { assignContent, getAvatarColor } from '../../config/assignContent.js';
import * as dataSource from '../../data/dataSource.js';
import { clear, el } from '../../ui/dom.js';
import { createIcon } from '../../ui/icons.js';

/**
 * Creates and manages the Assign Members Dialog state machine:
 * 'pick' | 'assigning' | 'success' | 'partial' | 'error'
 *
 * @param {{
 *   container: HTMLElement,
 *   t: any,
 *   store: any,
 *   triggerButton: HTMLElement,
 *   onSuccess: (params: { succeededCardIds: string[], member: any, action: 'more' | 'view' }) => void,
 *   onAuthError: (message: string) => void
 * }} params
 */
export function createAssignDialog({
  container,
  t,
  store,
  triggerButton,
  onSuccess,
  onAuthError,
}) {
  let dialogState = 'pick'; // 'pick' | 'assigning' | 'success' | 'partial' | 'error'
  let selectedMember = null;
  let memberSearchQuery = '';
  let isComboboxOpen = false;
  let activeOptionIndex = -1;
  let assignmentResults = null;
  let assigningProgress = { done: 0, total: 0 };
  let lastErrorMessage = '';
  let failedCardIds = [];

  // Dialog Overlay & Panel
  const overlay = el('div', {
    class: 'assign-dialog-overlay',
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'assignDialogTitle',
    },
    style: 'display: none;',
  });

  const panel = el('div', { class: 'assign-dialog-panel' });
  overlay.appendChild(panel);
  container.appendChild(overlay);

  function getSelectedCards() {
    const { scanResult, selectedCardIds } = store.getState();
    if (!scanResult || !selectedCardIds) return [];
    return scanResult.cards.filter((c) => selectedCardIds.has(c.id));
  }

  function getAssignableMembers() {
    const { scanResult } = store.getState();
    return scanResult?.members || [];
  }

  function getFilteredMembers() {
    const members = getAssignableMembers();
    const query = memberSearchQuery.trim().toLowerCase();
    if (!query) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(query) ||
        (m.username && m.username.toLowerCase().includes(query))
    );
  }

  /**
   * Computes list breakdown summary text:
   * e.g. "Cards from: To Do (2), In Progress (2)"
   */
  function computeListBreakdown(cards) {
    const { scanResult } = store.getState();
    if (!scanResult || !cards.length) return '';

    const listMap = new Map();
    scanResult.lists.forEach((l) => listMap.set(l.id, { name: l.name, count: 0 }));

    cards.forEach((c) => {
      if (listMap.has(c.listId)) {
        listMap.get(c.listId).count++;
      }
    });

    const nonZeroLists = [];
    scanResult.lists.forEach((l) => {
      const item = listMap.get(l.id);
      if (item && item.count > 0) {
        nonZeroLists.push(`${item.name} (${item.count})`);
      }
    });

    if (nonZeroLists.length <= 3) {
      return nonZeroLists.join(', ');
    }

    const first3 = nonZeroLists.slice(0, 3).join(', ');
    const remaining = nonZeroLists.length - 3;
    return `${first3}, +${remaining} more`;
  }

  function closeDialog() {
    overlay.style.display = 'none';
    dialogState = 'pick';
    selectedMember = null;
    memberSearchQuery = '';
    isComboboxOpen = false;
    activeOptionIndex = -1;
    assignmentResults = null;
    failedCardIds = [];
    store.setState({ dialogOpen: false });

    // Return focus to trigger button
    if (triggerButton && typeof triggerButton.focus === 'function') {
      triggerButton.focus();
    }
  }

  /**
   * Executes member assignment across selected cards
   *
   * @param {string[]} cardIdsToAssign
   */
  async function runAssignment(cardIdsToAssign) {
    if (!selectedMember || !cardIdsToAssign.length) return;

    dialogState = 'assigning';
    assigningProgress = { done: 0, total: cardIdsToAssign.length };
    render();

    try {
      const response = await dataSource.assignMembers(
        t,
        { cardIds: cardIdsToAssign, memberId: selectedMember.id },
        ({ done, total }) => {
          assigningProgress = { done, total };
          const progressEl = panel.querySelector('#assignProgressLabel');
          if (progressEl) {
            progressEl.textContent = assignContent.copy.assigning.label
              .replace('{done}', done.toString())
              .replace('{total}', total.toString());
          }
        }
      );

      assignmentResults = response.results || [];
      const succeeded = assignmentResults.filter((r) => r.ok).map((r) => r.cardId);
      const failed = assignmentResults.filter((r) => !r.ok);
      failedCardIds = failed.map((r) => r.cardId);

      // Check if auth error occurred
      const authErr = failed.find((r) => r.errorKind === 'auth');
      if (authErr) {
        closeDialog();
        if (typeof onAuthError === 'function') {
          onAuthError('Authorization expired. Please reconnect to Trello.');
        }
        return;
      }

      if (failed.length === 0) {
        dialogState = 'success';
      } else if (succeeded.length > 0) {
        dialogState = 'partial';
      } else {
        dialogState = 'error';
        lastErrorMessage = failed[0]?.message || assignContent.copy.error.defaultMessage;
      }

      render();
    } catch (err) {
      if (err.kind === 'auth') {
        closeDialog();
        if (typeof onAuthError === 'function') {
          onAuthError('Authorization expired. Please reconnect to Trello.');
        }
        return;
      }

      dialogState = 'error';
      lastErrorMessage = err.message || assignContent.copy.error.defaultMessage;
      render();
    }
  }

  function renderPickState() {
    const selectedCards = getSelectedCards();
    const count = selectedCards.length;
    const filteredMembers = getFilteredMembers();
    const listBreakdown = computeListBreakdown(selectedCards);

    clear(panel);

    // Header
    const btnX = el('button', {
      class: 'btn-dialog-x',
      attrs: { type: 'button', id: 'btnDialogX', 'aria-label': 'Close dialog' },
    }, [createIcon('close')]);

    const header = el('div', { class: 'assign-dialog-header' }, [
      el('div', { class: 'assign-dialog-title-row' }, [
        el('span', { class: 'assign-dialog-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('userPlus')]),
        el('h2', { class: 'assign-dialog-title', attrs: { id: 'assignDialogTitle' }, text: assignContent.copy.pick.title }),
      ]),
      btnX,
    ]);

    // Subtext
    const subtext = el('p', {
      class: 'assign-dialog-subtext',
      text: assignContent.copy.pick.subtext
        .replace('{count}', count.toString())
        .replace('{s}', count === 1 ? '' : 's'),
    });

    // Combobox elements
    const selectedAvatar = el('span', { class: 'member-avatar-circle', attrs: { id: 'selectedMemberAvatar' } });
    const selectedName = el('span', { class: 'selected-member-name', attrs: { id: 'selectedMemberName' } });
    const btnClearMember = el('button', {
      class: 'btn-clear-member',
      attrs: { type: 'button', id: 'btnClearMember', 'aria-label': 'Clear selected member' },
      text: '×',
    });

    const selectedView = el('div', {
      class: 'combobox-selected-view',
      attrs: { id: 'comboboxSelectedView' },
      style: selectedMember ? 'display: flex;' : 'display: none;',
    }, [selectedAvatar, selectedName, btnClearMember]);

    const comboboxInput = el('input', {
      class: 'combobox-search-input',
      attrs: {
        type: 'text',
        id: 'memberComboboxInput',
        placeholder: assignContent.copy.pick.searchPlaceholder,
        value: memberSearchQuery,
        autocomplete: 'off',
        'aria-autocomplete': 'list',
      },
      style: selectedMember ? 'display: none;' : 'display: block;',
    });

    const comboboxInputBox = el('div', {
      class: 'combobox-input-box',
      attrs: {
        id: 'comboboxInputBox',
        tabindex: '0',
        role: 'combobox',
        'aria-expanded': isComboboxOpen.toString(),
        'aria-haspopup': 'listbox',
        'aria-controls': 'memberListbox',
      },
    }, [
      el('span', { class: 'combobox-left-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('user')]),
      selectedView,
      comboboxInput,
      el('span', { class: 'combobox-chevron', attrs: { 'aria-hidden': 'true' } }, [createIcon('chevronDown')]),
    ]);

    const dropdown = el('div', {
      class: 'combobox-dropdown',
      attrs: {
        id: 'memberListbox',
        role: 'listbox',
        'aria-label': 'Assignable board members',
      },
      style: isComboboxOpen ? 'display: block;' : 'display: none;',
    });

    const comboboxSection = el('div', { class: 'assign-combobox-section' }, [
      el('label', {
        class: 'assign-combobox-label',
        attrs: { for: 'memberComboboxInput' },
        text: assignContent.copy.pick.labelAssignTo,
      }),
      el('div', { class: 'assign-combobox-wrapper', attrs: { id: 'comboboxWrapper' } }, [
        comboboxInputBox,
        dropdown,
      ]),
    ]);

    // Summary Box
    const summaryBox = el('div', { class: 'assign-summary-box' }, [
      el('div', { class: 'summary-box-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('layers')]),
      el('div', { class: 'summary-box-text' }, [
        el('div', {
          class: 'summary-count-line',
          text: assignContent.copy.pick.summaryCardsSelected
            .replace('{count}', count.toString())
            .replace('{s}', count === 1 ? '' : 's'),
        }),
        el('div', {
          class: 'summary-lists-line',
          text: assignContent.copy.pick.summaryCardsFrom
            .replace('{lists}', listBreakdown || 'None'),
        }),
      ]),
    ]);

    // Footer
    const btnCancel = el('button', {
      class: 'btn-dialog-cancel',
      attrs: { type: 'button', id: 'btnCancelPick' },
      text: assignContent.copy.pick.btnCancel,
    });

    const btnSubmit = el('button', {
      class: 'btn-dialog-primary',
      attrs: {
        type: 'button',
        id: 'btnSubmitAssign',
        ...(!selectedMember ? { disabled: 'true' } : {}),
      },
      text: assignContent.copy.pick.btnAssign
        .replace('{count}', count.toString())
        .replace('{s}', count === 1 ? '' : 's'),
    });

    const footer = el('div', { class: 'assign-dialog-footer' }, [btnCancel, btnSubmit]);

    // Assemble panel
    panel.appendChild(header);
    panel.appendChild(subtext);
    panel.appendChild(comboboxSection);
    panel.appendChild(summaryBox);
    panel.appendChild(footer);

    // Selected member styling
    if (selectedMember) {
      const color = getAvatarColor(selectedMember.id);
      selectedAvatar.style.backgroundColor = color.bg;
      selectedAvatar.style.color = color.text;
      selectedAvatar.textContent = selectedMember.initials;
      selectedName.textContent = selectedMember.fullName;
    }

    // Populate dropdown options
    clear(dropdown);
    if (filteredMembers.length === 0) {
      const emptyDiv = el('div', {
        class: 'combobox-empty-item',
        text: getAssignableMembers().length === 0
          ? assignContent.copy.pick.emptyBoard
          : assignContent.copy.pick.emptyFilter,
      });
      dropdown.appendChild(emptyDiv);
    } else {
      filteredMembers.forEach((member, idx) => {
        const color = getAvatarColor(member.id);
        const circle = el('span', {
          class: 'member-avatar-circle',
          text: member.initials,
          style: `background-color: ${color.bg}; color: ${color.text};`,
        });

        const name = el('span', {
          class: 'member-option-name',
          text: member.fullName,
        });

        const opt = el('div', {
          class: `combobox-option-item${idx === activeOptionIndex ? ' is-active' : ''}`,
          attrs: {
            id: `member-opt-${member.id}`,
            role: 'option',
            'aria-selected': (selectedMember?.id === member.id).toString(),
          },
          on: {
            click: (e) => {
              e.stopPropagation();
              selectedMember = member;
              memberSearchQuery = '';
              isComboboxOpen = false;
              render();
            },
          },
        }, [circle, name]);

        if (idx === activeOptionIndex) {
          comboboxInputBox.setAttribute('aria-activedescendant', opt.id);
        }

        dropdown.appendChild(opt);
      });
    }

    // Event listeners
    btnX.addEventListener('click', closeDialog);
    btnCancel.addEventListener('click', closeDialog);

    btnClearMember.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedMember = null;
      memberSearchQuery = '';
      isComboboxOpen = true;
      render();
      const input = panel.querySelector('#memberComboboxInput');
      input?.focus();
    });

    comboboxInputBox.addEventListener('click', () => {
      if (!selectedMember) {
        isComboboxOpen = !isComboboxOpen;
        dropdown.style.display = isComboboxOpen ? 'block' : 'none';
        comboboxInputBox.setAttribute('aria-expanded', isComboboxOpen.toString());
        if (isComboboxOpen) comboboxInput.focus();
      }
    });

    comboboxInput.addEventListener('input', (e) => {
      memberSearchQuery = e.target.value;
      isComboboxOpen = true;
      activeOptionIndex = 0;
      render();
      const input = panel.querySelector('#memberComboboxInput');
      input?.focus();
    });

    comboboxInput.addEventListener('keydown', (e) => {
      const items = getFilteredMembers();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        isComboboxOpen = true;
        activeOptionIndex = Math.min(items.length - 1, activeOptionIndex + 1);
        render();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        isComboboxOpen = true;
        activeOptionIndex = Math.max(0, activeOptionIndex - 1);
        render();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (isComboboxOpen && items[activeOptionIndex]) {
          selectedMember = items[activeOptionIndex];
          isComboboxOpen = false;
          render();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (isComboboxOpen) {
          isComboboxOpen = false;
          dropdown.style.display = 'none';
        } else {
          closeDialog();
        }
      }
    });

    btnSubmit.addEventListener('click', () => {
      if (selectedMember && selectedCards.length > 0) {
        runAssignment(selectedCards.map((c) => c.id));
      }
    });
  }

  function renderAssigningState() {
    const total = assigningProgress.total;
    const done = assigningProgress.done;

    clear(panel);

    const header = el('div', { class: 'assign-dialog-header' }, [
      el('div', { class: 'assign-dialog-title-row' }, [
        el('span', { class: 'assign-dialog-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('userPlus')]),
        el('h2', { class: 'assign-dialog-title', text: assignContent.copy.pick.title }),
      ]),
      el('button', {
        class: 'btn-dialog-x',
        attrs: { type: 'button', disabled: 'true', 'aria-label': 'Close dialog' },
      }, [createIcon('close')]),
    ]);

    const body = el('div', { class: 'assign-in-flight-container' }, [
      el('div', { class: 'assign-spinner-large', attrs: { 'aria-hidden': 'true' } }),
      el('p', {
        class: 'assign-progress-text',
        attrs: { id: 'assignProgressLabel', role: 'status', 'aria-live': 'polite' },
        text: assignContent.copy.assigning.label
          .replace('{done}', done.toString())
          .replace('{total}', total.toString()),
      }),
    ]);

    const footer = el('div', { class: 'assign-dialog-footer' }, [
      el('button', {
        class: 'btn-dialog-cancel',
        attrs: { type: 'button', disabled: 'true' },
        text: assignContent.copy.pick.btnCancel,
      }),
      el('button', {
        class: 'btn-dialog-primary',
        attrs: { type: 'button', disabled: 'true' },
      }, [
        el('span', { class: 'btn-spinner', attrs: { 'aria-hidden': 'true' } }),
        el('span', { text: 'Assigning...' }),
      ]),
    ]);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);
  }

  function renderSuccessState() {
    const succeededIds = assignmentResults.filter((r) => r.ok).map((r) => r.cardId);
    const count = succeededIds.length;

    // Calculate distinct lists updated
    const { scanResult } = store.getState();
    const cardsMap = new Map((scanResult?.cards || []).map((c) => [c.id, c]));
    const distinctListIds = new Set();
    succeededIds.forEach((id) => {
      const card = cardsMap.get(id);
      if (card) distinctListIds.add(card.listId);
    });
    const listsUpdatedCount = distinctListIds.size;

    clear(panel);

    const btnX = el('button', {
      class: 'btn-dialog-x',
      attrs: { type: 'button', id: 'btnDialogX', 'aria-label': 'Close dialog' },
    }, [createIcon('close')]);

    const header = el('div', {
      class: 'assign-dialog-header',
      style: 'justify-content: flex-end;',
    }, [btnX]);

    const graphic = el('div', {
      class: 'assign-success-graphic',
      attrs: { 'aria-hidden': 'true' },
    }, [
      el('div', { class: 'graphic-board-mockup' }, [
        el('div', { class: 'graphic-header-bar' }, [
          el('span', { class: 'graphic-dot' }),
          el('span', { class: 'graphic-dot' }),
          el('span', { class: 'graphic-dot' }),
        ]),
        el('div', { class: 'graphic-card-row' }, [
          el('div', { class: 'graphic-avatar-circle' }, [
            el('span', { class: 'graphic-user-icon' }, [createIcon('user')]),
            el('span', { class: 'graphic-badge-check' }, [createIcon('checkCircle')]),
          ]),
        ]),
      ]),
      el('span', { class: 'graphic-sparkles' }, [createIcon('spark')]),
    ]);

    const memberPill = el('div', { class: 'assign-member-pill' }, [
      el('span', { class: 'pill-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('user')]),
      el('span', {
        class: 'pill-name',
        attrs: { id: 'successMemberName' },
        text: selectedMember ? selectedMember.fullName : '',
      }),
    ]);

    const summaryCard = el('div', { class: 'assign-summary-card' }, [
      el('div', { class: 'summary-card-header' }, [
        el('span', { class: 'summary-card-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('checklist')]),
        el('span', { class: 'summary-card-title', text: assignContent.copy.success.summaryHeader }),
      ]),
      el('div', { class: 'summary-stats-row' }, [
        el('div', { class: 'stat-col' }, [
          el('div', { class: 'stat-number', text: count.toString() }),
          el('div', { class: 'stat-label', text: assignContent.copy.success.statCardsAssigned }),
        ]),
        el('div', { class: 'stat-divider' }),
        el('div', { class: 'stat-col' }, [
          el('div', { class: 'stat-number', text: listsUpdatedCount.toString() }),
          el('div', { class: 'stat-label', text: assignContent.copy.success.statListsUpdated }),
        ]),
        el('div', { class: 'stat-divider' }),
        el('div', { class: 'stat-col' }, [
          el('div', { class: 'stat-check-icon', attrs: { 'aria-hidden': 'true' } }, [createIcon('checkCircle')]),
          el('div', { class: 'stat-label stat-completed-text', text: assignContent.copy.success.statCompleted }),
        ]),
      ]),
    ]);

    const body = el('div', { class: 'assign-success-body' }, [
      graphic,
      el('h2', { class: 'assign-success-heading', text: assignContent.copy.success.title }),
      el('p', {
        class: 'assign-success-subtext',
        text: assignContent.copy.success.subtext
          .replace('{count}', count.toString())
          .replace('{s}', count === 1 ? '' : 's'),
      }),
      memberPill,
      summaryCard,
    ]);

    const btnViewUpdated = el('button', {
      class: 'btn-dialog-secondary',
      attrs: { type: 'button', id: 'btnViewUpdated' },
      text: assignContent.copy.success.btnViewUpdated,
    });

    const btnAssignMore = el('button', {
      class: 'btn-dialog-primary',
      attrs: { type: 'button', id: 'btnAssignMore' },
    }, [
      createIcon('userPlus'),
      el('span', { text: assignContent.copy.success.btnAssignMore }),
    ]);

    const footer = el('div', {
      class: 'assign-dialog-footer',
      style: 'justify-content: space-between;',
    }, [btnViewUpdated, btnAssignMore]);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);

    const memberToPass = selectedMember;

    btnX.addEventListener('click', () => {
      closeDialog();
      if (typeof onSuccess === 'function') {
        onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'more' });
      }
    });

    btnAssignMore.addEventListener('click', () => {
      closeDialog();
      if (typeof onSuccess === 'function') {
        onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'more' });
      }
    });

    btnViewUpdated.addEventListener('click', () => {
      closeDialog();
      if (typeof onSuccess === 'function') {
        onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'view' });
      }
    });
  }

  function renderPartialState() {
    const succeededIds = assignmentResults.filter((r) => r.ok).map((r) => r.cardId);
    const failedItems = assignmentResults.filter((r) => !r.ok);
    const { scanResult } = store.getState();
    const cardsMap = new Map((scanResult?.cards || []).map((c) => [c.id, c]));

    clear(panel);

    const btnX = el('button', {
      class: 'btn-dialog-x',
      attrs: { type: 'button', id: 'btnDialogX', 'aria-label': 'Close dialog' },
    }, [createIcon('close')]);

    const header = el('div', { class: 'assign-dialog-header' }, [
      el('div', { class: 'assign-dialog-title-row' }, [
        el('h2', { class: 'assign-dialog-title', text: assignContent.copy.partial.title }),
      ]),
      btnX,
    ]);

    const subtext = el('p', {
      class: 'assign-dialog-subtext',
      text: assignContent.copy.partial.subtitle
        .replace('{succeeded}', succeededIds.length.toString())
        .replace('{failed}', failedItems.length.toString()),
    });

    const failedList = el('div', { class: 'assign-failed-list', attrs: { role: 'list' } });
    failedItems.forEach((f) => {
      const card = cardsMap.get(f.cardId);
      const row = el('div', { class: 'failed-card-row' }, [
        el('span', { class: 'failed-card-name', text: card ? card.name : `Card ${f.cardId}` }),
        el('span', { class: 'failed-card-reason', text: f.message || 'Failed' }),
      ]);
      failedList.appendChild(row);
    });

    const btnClosePartial = el('button', {
      class: 'btn-dialog-cancel',
      attrs: { type: 'button', id: 'btnClosePartial' },
      text: assignContent.copy.partial.btnClose,
    });

    const btnRetryFailed = el('button', {
      class: 'btn-dialog-primary',
      attrs: { type: 'button', id: 'btnRetryFailed' },
      text: assignContent.copy.partial.btnRetry,
    });

    const footer = el('div', { class: 'assign-dialog-footer' }, [btnClosePartial, btnRetryFailed]);

    panel.appendChild(header);
    panel.appendChild(subtext);
    panel.appendChild(failedList);
    panel.appendChild(footer);

    const memberToPass = selectedMember;

    btnX.addEventListener('click', () => {
      closeDialog();
      if (succeededIds.length > 0 && typeof onSuccess === 'function') {
        onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'more' });
      }
    });

    btnClosePartial.addEventListener('click', () => {
      closeDialog();
      if (succeededIds.length > 0 && typeof onSuccess === 'function') {
        onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'more' });
      }
    });

    btnRetryFailed.addEventListener('click', () => {
      runAssignment(failedCardIds);
    });
  }

  function renderErrorState() {
    clear(panel);

    const btnX = el('button', {
      class: 'btn-dialog-x',
      attrs: { type: 'button', id: 'btnDialogX', 'aria-label': 'Close dialog' },
    }, [createIcon('close')]);

    const header = el('div', { class: 'assign-dialog-header' }, [
      el('h2', { class: 'assign-dialog-title', text: assignContent.copy.error.title }),
      btnX,
    ]);

    const body = el('div', { class: 'assign-error-body' }, [
      el('p', {
        class: 'assign-error-message',
        attrs: { id: 'assignErrorMessage' },
        text: lastErrorMessage || assignContent.copy.error.defaultMessage,
      }),
    ]);

    const btnCancel = el('button', {
      class: 'btn-dialog-cancel',
      attrs: { type: 'button', id: 'btnCancelError' },
      text: assignContent.copy.error.btnCancel,
    });

    const btnRetry = el('button', {
      class: 'btn-dialog-primary',
      attrs: { type: 'button', id: 'btnRetryError' },
      text: assignContent.copy.error.btnRetry,
    });

    const footer = el('div', { class: 'assign-dialog-footer' }, [btnCancel, btnRetry]);

    panel.appendChild(header);
    panel.appendChild(body);
    panel.appendChild(footer);

    btnX.addEventListener('click', closeDialog);
    btnCancel.addEventListener('click', closeDialog);
    btnRetry.addEventListener('click', () => {
      const selectedCards = getSelectedCards();
      runAssignment(selectedCards.map((c) => c.id));
    });
  }

  function render() {
    if (dialogState === 'pick') {
      renderPickState();
    } else if (dialogState === 'assigning') {
      renderAssigningState();
    } else if (dialogState === 'success') {
      renderSuccessState();
    } else if (dialogState === 'partial') {
      renderPartialState();
    } else if (dialogState === 'error') {
      renderErrorState();
    }
  }

  // Close when clicking overlay backdrop only in 'pick' state
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay && dialogState === 'pick') {
      closeDialog();
    }
  });

  // Keyboard navigation & Escape
  window.addEventListener('keydown', (e) => {
    if (overlay.style.display !== 'none' && e.key === 'Escape') {
      if (dialogState === 'pick' || dialogState === 'success' || dialogState === 'partial' || dialogState === 'error') {
        const wasSuccess = dialogState === 'success' || (dialogState === 'partial' && assignmentResults?.some((r) => r.ok));
        const succeededIds = (assignmentResults || []).filter((r) => r.ok).map((r) => r.cardId);
        const memberToPass = selectedMember;
        closeDialog();
        if (wasSuccess && succeededIds.length > 0 && typeof onSuccess === 'function') {
          onSuccess({ succeededCardIds: succeededIds, member: memberToPass, action: 'more' });
        }
      }
    }
  });

  return {
    open() {
      dialogState = 'pick';
      selectedMember = null;
      memberSearchQuery = '';
      isComboboxOpen = false;
      assignmentResults = null;
      overlay.style.display = 'flex';
      render();
    },
    close: closeDialog,
  };
}
