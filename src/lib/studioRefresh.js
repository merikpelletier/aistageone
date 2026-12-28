const STUDIO_REFRESH_KEY = 'aistage-studio-refresh-v1';
const CONTROL_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

function getDomPath(element) {
  const parts = [];
  let node = element;
  while (node && node !== document.body && node.nodeType === 1) {
    const parent = node.parentElement;
    if (!parent) break;
    const index = Array.prototype.indexOf.call(parent.children, node) + 1;
    parts.unshift(`${node.tagName.toLowerCase()}:nth-child(${index})`);
    node = parent;
  }
  return parts.join('>');
}

function getIdentity(element) {
  const identity = element.getAttribute('data-refresh-key')
    || element.id
    || element.getAttribute('name')
    || element.getAttribute('aria-label')
    || element.getAttribute('placeholder');
  return identity ? `${element.tagName.toLowerCase()}|${element.type || ''}|${identity}` : `path|${getDomPath(element)}`;
}

function getKeyedElements(selector) {
  const counts = new Map();
  return Array.from(document.querySelectorAll(selector)).map((element) => {
    const identity = getIdentity(element);
    const occurrence = counts.get(identity) || 0;
    counts.set(identity, occurrence + 1);
    return { element, identity, occurrence, key: `${identity}#${occurrence}`, path: getDomPath(element) };
  });
}

function isRestorableControl(element) {
  if (element.disabled || element.hasAttribute('data-no-refresh-restore') || element.hasAttribute('data-refresh-sensitive')) return false;
  if (element.isContentEditable) return true;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.tagName !== 'INPUT') return false;
  return !['password', 'file', 'hidden', 'button', 'submit', 'reset', 'image'].includes((element.type || 'text').toLowerCase());
}

function captureControls() {
  return getKeyedElements(CONTROL_SELECTOR)
    .filter(({ element }) => isRestorableControl(element))
    .map(({ element, key, path }) => {
      const type = (element.type || '').toLowerCase();
      const record = { key, path, tag: element.tagName, type };
      if (element.hasAttribute('data-refresh-key')) record.exactKey = true;
      if (element.isContentEditable) {
        record.content = element.textContent || '';
      } else if (type === 'checkbox' || type === 'radio') {
        record.checked = Boolean(element.checked);
        if (element.name) record.group = element.name;
      } else if (element.tagName === 'SELECT' && element.multiple) {
        record.selectedValues = Array.from(element.selectedOptions).map((option) => option.value);
      } else {
        record.value = element.value;
        if (typeof element.selectionStart === 'number') {
          record.selectionStart = element.selectionStart;
          record.selectionEnd = element.selectionEnd;
        }
      }
      return record;
    });
}

function captureScrollPositions() {
  return Array.from(document.querySelectorAll('body *'))
    .filter((element) => {
      if (element.scrollHeight <= element.clientHeight + 8) return false;
      const style = window.getComputedStyle(element);
      return ['auto', 'scroll', 'overlay'].includes(style.overflowY)
        || ['auto', 'scroll', 'overlay'].includes(style.overflow);
    })
    .map((element) => ({ path: getDomPath(element), top: element.scrollTop, left: element.scrollLeft }));
}

export function saveStudioRefreshSnapshot({ workspace = {}, shell = {} } = {}) {
  const pendingFiles = Array.from(document.querySelectorAll('input[type="file"]'))
    .filter((input) => input.files && input.files.length > 0);
  if (pendingFiles.length) {
    return { ok: false, reason: 'pending-files', count: pendingFiles.length };
  }

  const snapshot = {
    version: 1,
    savedAt: Date.now(),
    workspace,
    shell,
    dom: {
      windowX: window.scrollX,
      windowY: window.scrollY,
      controls: captureControls(),
      scroll: captureScrollPositions(),
    },
  };

  try {
    const serialized = JSON.stringify(snapshot);
    if (serialized.length > 3_500_000) return { ok: false, reason: 'snapshot-too-large' };
    sessionStorage.setItem(STUDIO_REFRESH_KEY, serialized);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'snapshot-unavailable' };
  }
}

export function consumeStudioRefreshSnapshot() {
  try {
    const raw = sessionStorage.getItem(STUDIO_REFRESH_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(STUDIO_REFRESH_KEY);
    const snapshot = JSON.parse(raw);
    return snapshot?.version === 1 ? snapshot : null;
  } catch {
    try { sessionStorage.removeItem(STUDIO_REFRESH_KEY); } catch {}
    return null;
  }
}

function setNativeValue(element, value) {
  const prototype = element.tagName === 'TEXTAREA'
    ? HTMLTextAreaElement.prototype
    : element.tagName === 'SELECT'
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
  if (setter) setter.call(element, value);
  else element.value = value;
}

export function restoreStudioDomSnapshot(domSnapshot) {
  if (!domSnapshot || typeof document === 'undefined') return () => {};

  const userTouched = new Set();
  const restoredKeys = new Set();
  const userScrolled = new Set();
  let restoring = false;
  let restoringScroll = false;
  let windowRestored = false;

  const onControlChange = (event) => {
    if (restoring) return;
    const element = event.target;
    if (!element?.matches?.(CONTROL_SELECTOR)) return;
    userTouched.add(`${getIdentity(element)}#0`);
  };
  const onScroll = (event) => {
    if (restoringScroll) return;
    if (event.target === document || event.target === document.documentElement || event.target === document.body) {
      userScrolled.add('window');
      return;
    }
    if (event.target?.nodeType === 1) userScrolled.add(getDomPath(event.target));
  };

  document.addEventListener('input', onControlChange, true);
  document.addEventListener('change', onControlChange, true);
  document.addEventListener('scroll', onScroll, true);

  const restore = () => {
    const current = getKeyedElements(CONTROL_SELECTOR);
    const byKey = new Map(current.map((item) => [item.key, item.element]));
    const byPath = new Map(current.map((item) => [item.path, item.element]));

    restoring = true;
    for (const saved of domSnapshot.controls || []) {
      // Explicit keys identify a particular record. A reused DOM position
      // must never transfer data into or out of a different record.
      const exact = byKey.get(saved.key);
      const element = exact || (!saved.exactKey && byPath.get(saved.path));
      if (!element || !isRestorableControl(element) || userTouched.has(saved.key)) continue;
      if (saved.exactKey || element.hasAttribute('data-refresh-key')) {
        if (!exact || element.readOnly || restoredKeys.has(saved.key)) continue;
        restoredKeys.add(saved.key);
      }

      if (saved.content !== undefined) {
        if (element.textContent !== saved.content) {
          element.textContent = saved.content;
          element.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } else if (saved.type === 'checkbox' || saved.type === 'radio') {
        if (element.checked !== saved.checked) {
          const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked')?.set;
          if (setter) setter.call(element, saved.checked);
          else element.checked = saved.checked;
          element.dispatchEvent(new Event('change', { bubbles: true }));
        }
      } else if (saved.selectedValues) {
        const values = new Set(saved.selectedValues);
        let changed = false;
        Array.from(element.options).forEach((option) => {
          const selected = values.has(option.value);
          if (option.selected !== selected) changed = true;
          option.selected = selected;
        });
        if (changed) element.dispatchEvent(new Event('change', { bubbles: true }));
      } else if (saved.value !== undefined && element.value !== saved.value) {
        setNativeValue(element, saved.value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
        element.dispatchEvent(new Event('change', { bubbles: true }));
        if (typeof saved.selectionStart === 'number' && typeof element.setSelectionRange === 'function') {
          try { element.setSelectionRange(saved.selectionStart, saved.selectionEnd); } catch {}
        }
      }
    }
    restoring = false;

    if (!windowRestored && !userScrolled.has('window')) {
      restoringScroll = true;
      window.scrollTo(domSnapshot.windowX || 0, domSnapshot.windowY || 0);
      windowRestored = true;
      window.setTimeout(() => { restoringScroll = false; }, 100);
    }

    for (const saved of domSnapshot.scroll || []) {
      if (userScrolled.has(saved.path)) continue;
      const element = document.querySelector(saved.path);
      if (element && (element.scrollTop !== saved.top || element.scrollLeft !== saved.left)) {
        restoringScroll = true;
        element.scrollTop = saved.top;
        element.scrollLeft = saved.left;
        window.setTimeout(() => { restoringScroll = false; }, 100);
      }
    }
  };

  restore();
  const interval = window.setInterval(restore, 300);
  const timeout = window.setTimeout(() => {
    window.clearInterval(interval);
    document.removeEventListener('input', onControlChange, true);
    document.removeEventListener('change', onControlChange, true);
    document.removeEventListener('scroll', onScroll, true);
  }, 10000);

  return () => {
    window.clearInterval(interval);
    window.clearTimeout(timeout);
    document.removeEventListener('input', onControlChange, true);
    document.removeEventListener('change', onControlChange, true);
    document.removeEventListener('scroll', onScroll, true);
  };
}

export async function refreshStudioApp() {
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      if (registration) {
        await Promise.race([
          registration.update(),
          new Promise((resolve) => window.setTimeout(resolve, 8000)),
        ]);
        const installing = registration.installing;
        if (installing && installing.state !== 'activated') {
          await Promise.race([
            new Promise((resolve) => {
              const onStateChange = () => {
                if (installing.state === 'activated' || installing.state === 'redundant') {
                  installing.removeEventListener('statechange', onStateChange);
                  resolve();
                }
              };
              installing.addEventListener('statechange', onStateChange);
            }),
            new Promise((resolve) => window.setTimeout(resolve, 8000)),
          ]);
        }
      }
    } catch {
      // Reload still refreshes the current Studio route if update checks are unavailable.
    }
  }
  window.location.reload();
}
