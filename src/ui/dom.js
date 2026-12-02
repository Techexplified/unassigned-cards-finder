/**
 * Safe DOM creation and manipulation utilities.
 * Every dynamic text node is created with textContent / createTextNode to prevent XSS.
 */

/**
 * Validates whether a URL is a safe HTTPS URL pointing to trello.com or a subdomain.
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isSafeTrelloUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'trello.com' || host.endsWith('.trello.com');
  } catch {
    return false;
  }
}

/**
 * Creates and configures an HTML element safely.
 *
 * @param {string} tag - HTML tag name (e.g. 'div', 'button', 'span', 'h1')
 * @param {Object} [props] - Optional properties: class/className, text, attrs, on, style
 * @param {Node|string|number|Array<Node|string|number>} [children] - Optional children
 * @returns {HTMLElement}
 */
export function el(tag, props = {}, children = null) {
  // Allow signature: el(tag, children)
  if (
    props instanceof Node ||
    Array.isArray(props) ||
    typeof props === 'string' ||
    typeof props === 'number'
  ) {
    children = props;
    props = {};
  }

  const element = document.createElement(tag);

  if (props) {
    // Classes
    const classVal = props.class || props.className;
    if (classVal) {
      if (Array.isArray(classVal)) {
        classVal.filter(Boolean).forEach((c) => element.classList.add(c));
      } else if (typeof classVal === 'string') {
        classVal
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .forEach((c) => element.classList.add(c));
      }
    }

    // Direct textContent
    if (props.text !== undefined && props.text !== null) {
      element.textContent = String(props.text);
    }

    // Attributes
    if (props.attrs && typeof props.attrs === 'object') {
      Object.entries(props.attrs).forEach(([key, val]) => {
        if (val === undefined || val === null) return;

        // URL safety check for href
        if (key.toLowerCase() === 'href') {
          if (isSafeTrelloUrl(String(val))) {
            element.setAttribute('href', String(val));
          }
          return;
        }

        // Direct boolean properties
        if (key === 'checked' && tag === 'input') {
          element.checked = Boolean(val);
        } else if (key === 'disabled') {
          element.disabled = Boolean(val);
          if (val) element.setAttribute('disabled', '');
          else element.removeAttribute('disabled');
        } else if (key === 'indeterminate' && tag === 'input') {
          element.indeterminate = Boolean(val);
        } else if (key === 'value' && (tag === 'input' || tag === 'select' || tag === 'textarea')) {
          element.value = String(val);
        } else {
          element.setAttribute(key, String(val));
        }
      });
    }

    // Styles
    if (props.style) {
      if (typeof props.style === 'string') {
        element.style.cssText = props.style;
      } else if (typeof props.style === 'object') {
        Object.assign(element.style, props.style);
      }
    }

    // Event listeners attached strictly with addEventListener
    if (props.on && typeof props.on === 'object') {
      Object.entries(props.on).forEach(([event, handler]) => {
        if (typeof handler === 'function') {
          element.addEventListener(event, handler);
        }
      });
    }
  }

  // Append children safely
  if (children !== null && children !== undefined) {
    appendChildren(element, children);
  }

  return element;
}

/**
 * Safely appends children to a parent element.
 *
 * @param {HTMLElement} parent
 * @param {Node|string|number|Array<Node|string|number>} children
 */
export function appendChildren(parent, children) {
  if (children === null || children === undefined) return;

  if (Array.isArray(children)) {
    children.forEach((child) => appendChildren(parent, child));
  } else if (children instanceof Node) {
    parent.appendChild(children);
  } else {
    parent.appendChild(document.createTextNode(String(children)));
  }
}

/**
 * Removes all children from a DOM element safely without using innerHTML.
 *
 * @param {HTMLElement} parent
 */
export function clear(parent) {
  if (!parent) return;
  while (parent.firstChild) {
    parent.removeChild(parent.firstChild);
  }
}

/**
 * Creates the decorative bottom wave SVG container safely without innerHTML.
 *
 * @returns {HTMLDivElement}
 */
export function createBottomWave() {
  const waveContainer = document.createElement('div');
  waveContainer.className = 'wave-container';
  waveContainer.setAttribute('aria-hidden', 'true');

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'bottom-wave');
  svg.setAttribute('viewBox', '0 0 1440 120');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('focusable', 'false');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('fill', '#EDE5FA');
  path.setAttribute('fill-opacity', '0.7');
  path.setAttribute(
    'd',
    'M0,64L60,69.3C120,75,240,85,360,74.7C480,64,600,32,720,26.7C840,21,960,43,1080,53.3C1200,64,1320,64,1380,64L1440,64L1440,120L1380,120C1320,120,1200,120,1080,120C960,120,840,120,720,120C600,120,480,120,360,120C240,120,120,120,60,120L0,120Z'
  );

  svg.appendChild(path);
  waveContainer.appendChild(svg);
  return waveContainer;
}

