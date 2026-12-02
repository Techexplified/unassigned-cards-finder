/**
 * Pure validation and sanitization helpers for objects returned to Trello Power-Up capabilities.
 * Zero side effects and zero console output.
 */

export const BADGE_COLORS = new Set([
  'blue',
  'green',
  'orange',
  'red',
  'yellow',
  'purple',
  'pink',
  'sky',
  'lime',
  'light-gray',
]);

export const DETAIL_BADGE_COLORS = new Set([
  'blue',
  'green',
  'orange',
  'red',
  'yellow',
  'purple',
  'pink',
  'sky',
  'lime',
  'light-gray',
]);

// Trello board-buttons and card-buttons do not support a color field.
export const BUTTON_COLORS = new Set();

export const VALID_CONDITIONS = new Set([
  'admin',
  'edit',
  'readOnly',
  'signedIn',
  'signedOut',
  'always',
]);

export const DEFAULT_BADGE_TEXT_MAX_LENGTH = 30;
export const DEFAULT_TITLE_MAX_LENGTH = 50;
export const MIN_DYNAMIC_REFRESH_SECONDS = 10;

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Resolves a relative asset path against the current frame's location.
 *
 * @param {string} relativePath
 * @returns {string | null}
 */
export function buildAssetUrl(relativePath) {
  if (typeof relativePath !== 'string' || !relativePath.trim()) {
    return null;
  }
  try {
    const base =
      typeof self !== 'undefined' && self.location && self.location.href
        ? self.location.href
        : null;
    if (!base) return null;
    return new URL(relativePath, base).href;
  } catch {
    return null;
  }
}

/**
 * Validates that a URL is an absolute HTTPS URL (rejects relative, http, data, javascript, etc.).
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function validateHttpsUrl(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Validates an icon URL (must be an absolute HTTPS URL).
 *
 * @param {unknown} value
 * @returns {string | null}
 */
export function validateIconUrl(value) {
  return validateHttpsUrl(value);
}

/**
 * Validates a board-button icon object ({ dark, light }) or promotes a single HTTPS URL.
 * Both dark and light URLs must be valid absolute HTTPS URLs.
 *
 * @param {unknown} icon
 * @returns {{ dark: string, light: string } | null}
 */
export function validateBoardButtonIcon(icon) {
  if (typeof icon === 'string') {
    const valid = validateIconUrl(icon);
    return valid ? { dark: valid, light: valid } : null;
  }
  if (!isPlainObject(icon)) return null;
  const dark = validateIconUrl(icon.dark);
  const light = validateIconUrl(icon.light);
  if (!dark || !light) return null;
  return { dark, light };
}

/**
 * Validates a capability color against its documented Trello allowlist.
 *
 * @param {unknown} color
 * @param {'card-badges' | 'card-detail-badges' | 'card-buttons' | 'board-buttons'} capability
 * @returns {string | null}
 */
export function validateColor(color, capability) {
  if (typeof color !== 'string') return null;
  const normalized = color.trim().toLowerCase();
  if (!normalized) return null;

  if (capability === 'card-badges') {
    return BADGE_COLORS.has(normalized) ? normalized : null;
  }
  if (capability === 'card-detail-badges') {
    return DETAIL_BADGE_COLORS.has(normalized) ? normalized : null;
  }
  if (capability === 'card-buttons' || capability === 'board-buttons') {
    return BUTTON_COLORS.has(normalized) ? normalized : null;
  }
  return null;
}

/**
 * Coerces a primitive value to a trimmed string capped at maxLength with an ellipsis.
 * Returns null if empty or non-primitive.
 *
 * @param {unknown} value
 * @param {number} [maxLength]
 * @returns {string | null}
 */
export function sanitizeText(value, maxLength = DEFAULT_BADGE_TEXT_MAX_LENGTH) {
  if (value === null || value === undefined) return null;
  const valueType = typeof value;
  if (valueType !== 'string' && valueType !== 'number' && valueType !== 'boolean') {
    return null;
  }

  const trimmed = String(value).trim();
  if (!trimmed) return null;

  const limit = typeof maxLength === 'number' && Number.isFinite(maxLength) && maxLength > 1
    ? Math.floor(maxLength)
    : DEFAULT_BADGE_TEXT_MAX_LENGTH;

  if (trimmed.length <= limit) {
    return trimmed;
  }
  return `${trimmed.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * Validates a Trello capability condition string.
 *
 * @param {unknown} condition
 * @returns {string | null}
 */
export function validateCondition(condition) {
  if (typeof condition !== 'string') return null;
  const trimmed = condition.trim();
  return VALID_CONDITIONS.has(trimmed) ? trimmed : null;
}

/**
 * Validates a dynamic badge refresh interval (finite number >= min).
 *
 * @param {unknown} refresh
 * @param {number} [min]
 * @returns {number | null}
 */
export function validateRefresh(refresh, min = MIN_DYNAMIC_REFRESH_SECONDS) {
  if (typeof refresh !== 'number' || !Number.isFinite(refresh)) {
    return null;
  }
  return refresh >= min ? refresh : null;
}

/**
 * Resolves mutually exclusive callback vs url fields.
 * Never returns both callback and url on the same object.
 *
 * @param {Record<string, any>} raw
 * @returns {{ callback?: Function } | { url?: string }}
 */
function resolveActionTarget(raw) {
  if (typeof raw.callback === 'function') {
    return { callback: raw.callback };
  }
  if (raw.url !== undefined) {
    const validUrl = validateHttpsUrl(raw.url);
    if (validUrl) {
      return { url: validUrl };
    }
  }
  return {};
}

/**
 * Validates a single board-buttons item.
 *
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function validateBoardButton(raw) {
  if (!isPlainObject(raw)) return null;

  const icon = validateBoardButtonIcon(raw.icon);
  const text = sanitizeText(raw.text, DEFAULT_TITLE_MAX_LENGTH);
  if (!icon || !text) return null;

  const action = resolveActionTarget(raw);
  if (!action.callback && !action.url) return null;

  const result = {
    icon,
    text,
    ...action,
  };

  const condition = validateCondition(raw.condition);
  if (condition) {
    result.condition = condition;
  }

  return result;
}

function validateStaticCardBadge(raw) {
  if (!isPlainObject(raw)) return null;

  const text = sanitizeText(raw.text, DEFAULT_BADGE_TEXT_MAX_LENGTH);
  const icon = validateIconUrl(raw.icon);
  if (!text && !icon) return null;

  const result = {};
  if (text) result.text = text;
  if (icon) result.icon = icon;

  const color = validateColor(raw.color, 'card-badges');
  if (color) result.color = color;

  return result;
}

/**
 * Validates a single card-badges item (static or dynamic).
 *
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function validateCardBadge(raw) {
  if (!isPlainObject(raw)) return null;

  if (typeof raw.dynamic === 'function') {
    const refresh = validateRefresh(raw.refresh, MIN_DYNAMIC_REFRESH_SECONDS);
    if (refresh === null) return null;

    const dynamicFn = raw.dynamic;
    return {
      dynamic: (...args) => {
        try {
          const produced = dynamicFn(...args);
          return validateStaticCardBadge(produced) || {};
        } catch {
          return {};
        }
      },
      refresh,
    };
  }

  return validateStaticCardBadge(raw);
}

/**
 * Validates a single card-detail-badges item.
 *
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function validateCardDetailBadge(raw) {
  if (!isPlainObject(raw)) return null;

  const title = sanitizeText(raw.title, DEFAULT_TITLE_MAX_LENGTH);
  const icon = validateIconUrl(raw.icon);
  const color = validateColor(raw.color, 'card-detail-badges');

  if (typeof raw.dynamic === 'function') {
    const refresh = validateRefresh(raw.refresh, MIN_DYNAMIC_REFRESH_SECONDS);
    if (refresh === null) return null;

    const dynamicFn = raw.dynamic;
    const result = {
      dynamic: (...args) => {
        try {
          const produced = dynamicFn(...args);
          return validateCardDetailBadge({
            ...(isPlainObject(produced) ? produced : {}),
            dynamic: undefined,
            refresh: undefined,
          }) || {};
        } catch {
          return {};
        }
      },
      refresh,
    };
    if (title) result.title = title;
    return result;
  }

  const text = sanitizeText(raw.text, DEFAULT_BADGE_TEXT_MAX_LENGTH);
  if (!text) return null;

  const result = { text };
  if (title) result.title = title;
  if (icon) result.icon = icon;
  if (color) result.color = color;

  const action = resolveActionTarget(raw);
  if (action.callback) {
    result.callback = action.callback;
  } else if (action.url) {
    result.url = action.url;
  }

  return result;
}

/**
 * Validates a single card-buttons item.
 *
 * @param {unknown} raw
 * @returns {Record<string, any> | null}
 */
export function validateCardButton(raw) {
  if (!isPlainObject(raw)) return null;

  const icon = validateIconUrl(raw.icon);
  const text = sanitizeText(raw.text, DEFAULT_TITLE_MAX_LENGTH);
  if (!icon || !text) return null;

  const action = resolveActionTarget(raw);
  if (!action.callback && !action.url) return null;

  const result = {
    icon,
    text,
    ...action,
  };

  const condition = validateCondition(raw.condition);
  if (condition) {
    result.condition = condition;
  }

  return result;
}

/**
 * Validates iframe section content used by card-back-section and attachment-sections.
 * Requires absolute HTTPS url signed via t.signUrl and finite positive numeric height.
 *
 * @param {unknown} rawContent
 * @param {any} t
 * @returns {{ type: 'iframe', url: string, height: number } | null}
 */
export function validateSectionContent(rawContent, t) {
  if (!isPlainObject(rawContent)) return null;
  if (rawContent.type !== 'iframe') return null;

  const validUrl = validateHttpsUrl(rawContent.url);
  if (!validUrl) return null;
  if (!t || typeof t.signUrl !== 'function') return null;

  const height = rawContent.height;
  if (typeof height !== 'number' || !Number.isFinite(height) || height <= 0) {
    return null;
  }

  try {
    const signedUrl = t.signUrl(validUrl);
    if (typeof signedUrl !== 'string' || !signedUrl) return null;
    return {
      type: 'iframe',
      url: signedUrl,
      height,
    };
  } catch {
    return null;
  }
}

/**
 * Validates a card-back-section item.
 *
 * @param {unknown} raw
 * @param {any} t
 * @returns {Record<string, any> | null}
 */
export function validateCardBackSection(raw, t) {
  if (!isPlainObject(raw)) return null;

  const title = sanitizeText(raw.title, DEFAULT_TITLE_MAX_LENGTH);
  const icon = validateIconUrl(raw.icon);
  const content = validateSectionContent(raw.content, t);
  if (!title || !icon || !content) return null;

  const result = {
    title,
    icon,
    content,
  };

  if (isPlainObject(raw.action)) {
    const actionText = sanitizeText(raw.action.text, DEFAULT_TITLE_MAX_LENGTH);
    const actionTarget = resolveActionTarget(raw.action);
    if (actionText && (actionTarget.callback || actionTarget.url)) {
      result.action = {
        text: actionText,
        ...actionTarget,
      };
    }
  }

  return result;
}

/**
 * Validates an attachment-sections item.
 *
 * @param {unknown} raw
 * @param {any} t
 * @returns {Record<string, any> | null}
 */
export function validateAttachmentSection(raw, t) {
  if (!isPlainObject(raw)) return null;

  const claimed = Array.isArray(raw.claimed) ? raw.claimed.filter(isPlainObject) : [];
  if (claimed.length === 0) return null;

  const icon = validateIconUrl(raw.icon);
  const content = validateSectionContent(raw.content, t);
  const title =
    typeof raw.title === 'function'
      ? raw.title
      : sanitizeText(raw.title, DEFAULT_TITLE_MAX_LENGTH);

  if (!icon || !content || !title) return null;

  const result = {
    claimed,
    icon,
    title,
    content,
  };

  const id = sanitizeText(raw.id, 64);
  if (id) {
    result.id = id;
  }

  return result;
}

/**
 * Maps an array through a validator function and removes all null, undefined, or false entries.
 *
 * @template T
 * @param {unknown} items
 * @param {(item: unknown) => T | null} validator
 * @returns {T[]}
 */
export function filterValid(items, validator) {
  if (!Array.isArray(items) || typeof validator !== 'function') {
    return [];
  }
  const output = [];
  for (const item of items) {
    if (item === null || item === undefined || item === false) continue;
    const validated = validator(item);
    if (validated && typeof validated === 'object') {
      output.push(validated);
    }
  }
  return output;
}
