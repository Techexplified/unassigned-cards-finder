import { appConfig } from './config/appConfig.js';

/* global TrelloPowerUp */

// Initialize Power-Up connector with board-buttons capability
if (typeof window !== 'undefined' && typeof window.TrelloPowerUp !== 'undefined') {
  const boardButtonIconUrl = new URL('./logo.png', window.location.href).href;

  window.TrelloPowerUp.initialize(
    {
      'board-buttons': function (t) {
        return [
          {
            icon: {
              dark: boardButtonIconUrl,
              light: boardButtonIconUrl,
            },
            text: 'Unassigned Finder',
            callback: function (t) {
              return t.modal({
                url: './landing.html',
                height: 600,
                fullscreen: false,
              });
            },
          },
        ];
      },
    },
    {
      appKey: appConfig.appKey,
      appName: appConfig.appName,
      appAuthor: appConfig.appAuthor,
    }
  );
}
