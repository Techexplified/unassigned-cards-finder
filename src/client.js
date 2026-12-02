import { appConfig } from './config/appConfig.js';
import {
  buildAssetUrl,
  filterValid,
  validateBoardButton,
} from './trello/validate.js';

/* global TrelloPowerUp */

const BOARD_BUTTON_ICON_URL = buildAssetUrl('./logo.png');
const LANDING_MODAL_URL = buildAssetUrl('./landing.html') || './landing.html';

// Initialize Power-Up connector with board-buttons capability
if (typeof window !== 'undefined' && typeof window.TrelloPowerUp !== 'undefined') {
  window.TrelloPowerUp.initialize(
    {
      'board-buttons': function () {
        try {
          if (!BOARD_BUTTON_ICON_URL) {
            return [];
          }

          return filterValid(
            [
              {
                icon: {
                  dark: BOARD_BUTTON_ICON_URL,
                  light: BOARD_BUTTON_ICON_URL,
                },
                text: 'Unassigned Finder',
                callback: function (t) {
                  try {
                    if (!t || typeof t.modal !== 'function') return undefined;
                    return t.modal({
                      url: LANDING_MODAL_URL,
                      height: 600,
                      fullscreen: false,
                    });
                  } catch {
                    return undefined;
                  }
                },
              },
            ],
            validateBoardButton
          );
        } catch {
          return [];
        }
      },
    },
    {
      appKey: appConfig.appKey,
      appName: appConfig.appName,
      appAuthor: appConfig.appAuthor,
    }
  );
}
