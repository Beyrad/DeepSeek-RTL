/* DeepSeek RTL — per-block direction detection for Persian text.
 * Runs only on DeepSeek. No polling, no dependencies.
 */
'use strict';

(() => {
  const KEY = 'dsrtl';
  const DEFAULTS = { enabled: true, mode: 'auto' };

  const ROOT_CLASS = 'dsrtl-on';
  const DIR_ATTR = 'data-dsrtl';
  const INPUT_ATTR = 'data-dsrtl-input';

  const BLOCK_SEL =
    'p,li,ul,ol,h1,h2,h3,h4,h5,h6,blockquote,table,td,th,dd,dt,figcaption,caption,summary';
  const SKIP_SEL =
    'pre,code,kbd,samp,.katex,.katex-display,math,svg,script,style,[data-dsrtl-skip]';
  const INPUT_SEL = 'textarea,[contenteditable="true"],[contenteditable=""]';

  // Tags that do not create a new block box; used to spot plain-text
  // containers like DeepSeek's user message bubbles.
  const INLINE_TAGS = new Set([
    'A', 'ABBR', 'B', 'BDI', 'BDO', 'BR', 'CITE', 'CODE', 'DATA', 'DEL',
    'DFN', 'EM', 'FONT', 'I', 'IMG', 'INS', 'KBD', 'LABEL', 'MARK', 'Q',
    'S', 'SAMP', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TIME', 'U',
    'VAR', 'WBR', 'SVG', 'MATH',
  ]);

  const CHAR_BUDGET = 8000;

  const state = { enabled: true, mode: 'auto' };
  let observer = null;
  let started = false;

  const dirty = new Set();
  let scheduled = false;

  /* ---------------------------------------------------------------- unicode */

  function isRtlLetter(c) {
    // Persian/Arabic-Indic digits are neutral, not "strong" RTL letters.
    if (c >= 0x0660 && c <= 0x0669) return false;
    if (c >= 0x06f0 && c <= 0x06f9) return false;
    return (
      (c >= 0x0590 && c <= 0x05ff) || // Hebrew
      (c >= 0x0600 && c <= 0x06ff) || // Arabic / Persian
      (c >= 0x0700 && c <= 0x074f) || // Syriac
      (c >= 0x0750 && c <= 0x077f) || // Arabic Supplement
      (c >= 0x0780 && c <= 0x07bf) || // Thaana
      (c >= 0x07c0 && c <= 0x08ff) || // NKo .. Arabic Extended-B
      (c >= 0xfb1d && c <= 0xfdff) || // Hebrew/Arabic presentation forms
      (c >= 0xfe70 && c <= 0xfeff) // Arabic presentation forms-B
    );
  }

  function isLtrLetter(c) {
    return (
      (c >= 0x41 && c <= 0x5a) ||
      (c >= 0x61 && c <= 0x7a) ||
      (c >= 0x00c0 && c <= 0x052f) || // Latin-1 ext .. Cyrillic
      (c >= 0x1e00 && c <= 0x1eff) ||
      (c >= 0x2c60 && c <= 0x2c7f) ||
      (c >= 0xa720 && c <= 0xa7ff)
    );
  }

  const QUICK_RE =
    /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeffA-Za-z\u00c0-\u052f\u1e00-\u1eff]/;

  function classify(text, acc, budget) {
    for (let i = 0; i < text.length && budget > 0; i++, budget--) {
      const c = text.codePointAt(i);
      if (c > 0xffff) {
        i++;
        budget--;
      }
      if (isRtlLetter(c)) {
        acc.rtl++;
        if (acc.first === 0) acc.first = 1;
      } else if (isLtrLetter(c)) {
        acc.ltr++;
        if (acc.first === 0) acc.first = -1;
      }
    }
    return budget;
  }

  function analyzeText(text) {
    const acc = { rtl: 0, ltr: 0, first: 0 };
    if (QUICK_RE.test(text)) classify(text, acc, CHAR_BUDGET);
    return acc;
  }

  function analyzeElement(el) {
    const acc = { rtl: 0, ltr: 0, first: 0 };
    let budget = CHAR_BUDGET;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while (budget > 0 && (node = walker.nextNode())) {
      const text = node.nodeValue;
      if (!text || !QUICK_RE.test(text)) continue;
      const parent = node.parentElement;
      if (parent) {
        const skip = parent.closest(SKIP_SEL);
        if (skip && el.contains(skip)) continue; // code/math never votes
      }
      budget = classify(text, acc, budget);
    }
    return acc;
  }

  /* --------------------------------------------------------------- decision */

  function decide(acc) {
    if (state.mode === 'force') return 'rtl';
    const total = acc.rtl + acc.ltr;
    if (total === 0) return null;
    if (acc.ltr === 0) return 'rtl';
    if (acc.rtl === 0) return 'ltr';
    const share = acc.rtl / total;
    // Trust the first strong character, but require a minimum share.
    if (acc.first === 1) return share >= 0.25 ? 'rtl' : 'ltr';
    return share >= 0.65 ? 'rtl' : 'ltr';
  }

  /* ---------------------------------------------------------------- helpers */

  function blockOf(node) {
    if (!node) return null;
    const el = node.nodeType === 1 ? node : node.parentElement;
    if (!el) return null;
    const block = el.closest(BLOCK_SEL);
    if (block) return block;
    let cur = el;
    while (cur && cur !== document.documentElement) {
      if (cur.tagName === 'DIV' && isTextLeaf(cur)) return cur;
      cur = cur.parentElement;
    }
    return null;
  }

  // A container whose direct content is only inline (plain user-message
  // bubbles, sidebar titles) rather than rendered Markdown blocks.
  function isTextLeaf(el) {
    let hasText = false;
    for (let i = 0; i < el.childNodes.length; i++) {
      const node = el.childNodes[i];
      if (
        node.nodeType === 3 &&
        node.nodeValue &&
        QUICK_RE.test(node.nodeValue)
      ) {
        hasText = true;
        break;
      }
    }
    if (!hasText) return false;
    const children = el.children;
    for (let i = 0; i < children.length; i++) {
      if (!INLINE_TAGS.has(children[i].tagName)) return false;
    }
    return true;
  }

  function applyDir(el, dir) {
    if (!dir) return;
    if (el.getAttribute(DIR_ATTR) === dir) return;
    if (!el.hasAttribute(DIR_ATTR)) {
      // Remember a pre-existing dir so we can restore it on disable.
      const prev = el.getAttribute('dir');
      if (prev) el.setAttribute('data-dsrtl-prev', prev);
    }
    el.setAttribute(DIR_ATTR, dir);
    el.setAttribute('dir', dir);
  }

  function processCandidate(el) {
    if (!el.isConnected) return;
    if (el.closest(SKIP_SEL)) return;

    if (el.matches(BLOCK_SEL)) {
      applyDir(el, decide(analyzeElement(el)));
      return;
    }

    // Plain-text containers: only ever turn them RTL, never touch
    // unrelated English UI text.
    if (!isTextLeaf(el)) return;
    const acc = analyzeElement(el);
    if (acc.rtl > 0 && decide(acc) === 'rtl') applyDir(el, 'rtl');
  }

  function collect(root, out) {
    if (!root) return;
    if (root.nodeType === 3) {
      const b = blockOf(root.parentElement);
      if (b) out.add(b);
      return;
    }
    if (root.nodeType !== 1) return;

    if (root.matches(BLOCK_SEL)) out.add(root);
    const blocks = root.querySelectorAll(BLOCK_SEL);
    for (let i = 0; i < blocks.length; i++) out.add(blocks[i]);

    if (root.matches('div') && isTextLeaf(root)) out.add(root);
    const divs = root.querySelectorAll('div');
    for (let i = 0; i < divs.length; i++) {
      if (isTextLeaf(divs[i])) out.add(divs[i]);
    }

    const inputs = root.querySelectorAll(INPUT_SEL);
    for (let i = 0; i < inputs.length; i++) markInput(inputs[i]);
  }

  /* ----------------------------------------------------------------- inputs */

  function dirForInput(el) {
    const text = (
      el.isContentEditable ? el.innerText || el.textContent : el.value
    ) || '';
    if (!text.trim()) return 'rtl'; // Persian-first default
    const acc = analyzeText(text.slice(0, 500));
    if (acc.rtl === 0 && acc.ltr === 0) return 'rtl';
    return acc.first === 1 ? 'rtl' : acc.ltr === 0 ? 'rtl' : 'ltr';
  }

  function markInput(el) {
    if (!(el instanceof HTMLElement)) return;
    if (el.getAttribute(INPUT_ATTR) === '1') {
      const dir = dirForInput(el);
      if (el.getAttribute('dir') !== dir) el.setAttribute('dir', dir);
      return;
    }
    const prev = el.getAttribute('dir');
    if (prev) el.setAttribute('data-dsrtl-input-prev', prev);
    el.setAttribute(INPUT_ATTR, '1');
    el.setAttribute('dir', dirForInput(el));
  }

  function onInputEvent(e) {
    if (!state.enabled) return;
    const t = e.target;
    if (t instanceof HTMLElement && t.matches(INPUT_SEL)) markInput(t);
  }

  function onFocusEvent(e) {
    if (!state.enabled) return;
    const t = e.target;
    if (t instanceof HTMLElement && t.matches(INPUT_SEL)) markInput(t);
  }

  /* ------------------------------------------------------------------- scan */

  function addRoot(root, out) {
    if (!root) return;
    const blocks = root.querySelectorAll(BLOCK_SEL);
    for (let i = 0; i < blocks.length; i++) out.add(blocks[i]);
    const divs = root.querySelectorAll('div');
    for (let i = 0; i < divs.length; i++) {
      if (isTextLeaf(divs[i])) out.add(divs[i]);
    }
  }

  function scanAll() {
    const out = new Set();
    addRoot(document.body, out);

    for (const el of out) processCandidate(el);

    const inputs = document.querySelectorAll(INPUT_SEL);
    for (let i = 0; i < inputs.length; i++) markInput(inputs[i]);
  }

  function flush() {
    scheduled = false;
    if (!state.enabled) {
      dirty.clear();
      return;
    }
    for (const el of dirty) processCandidate(el);
    dirty.clear();
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(flush);
  }

  /* ---------------------------------------------------------------- observe */

  function onMutations(mutations) {
    if (!state.enabled) return;
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === 'characterData') {
        const b = blockOf(m.target);
        if (b) dirty.add(b);
        continue;
      }
      const targetBlock = blockOf(m.target);
      for (let j = 0; j < m.addedNodes.length; j++) {
        const node = m.addedNodes[j];
        if (node.nodeType === 3) {
          const b = blockOf(node.parentElement);
          if (b) dirty.add(b);
          continue;
        }
        if (node.nodeType !== 1) continue;
        if (node.matches(INPUT_SEL) || node.querySelector(INPUT_SEL)) {
          if (node.matches(INPUT_SEL)) markInput(node);
          const inputs = node.querySelectorAll(INPUT_SEL);
          for (let k = 0; k < inputs.length; k++) markInput(inputs[k]);
        }
        collect(node, dirty);
      }
      if (targetBlock) dirty.add(targetBlock);
    }
    if (dirty.size) schedule();
  }

  function observe() {
    if (observer) return;
    observer = new MutationObserver(onMutations);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }

  /* ----------------------------------------------------------------- lifecy */

  function start() {
    if (started) return;
    started = true;
    document.documentElement.classList.add(ROOT_CLASS);
    scanAll();
    observe();
    document.addEventListener('input', onInputEvent, true);
    document.addEventListener('focusin', onFocusEvent, true);
  }

  function clearAll() {
    document.documentElement.classList.remove(ROOT_CLASS);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    started = false;
    document.removeEventListener('input', onInputEvent, true);
    document.removeEventListener('focusin', onFocusEvent, true);

    const tagged = document.querySelectorAll(
      '[' + DIR_ATTR + '],[' + INPUT_ATTR + ']'
    );
    for (let i = 0; i < tagged.length; i++) {
      const el = tagged[i];
      const prev = el.getAttribute('data-dsrtl-prev');
      const prevInput = el.getAttribute('data-dsrtl-input-prev');
      const restore = prev || prevInput;
      if (restore) el.setAttribute('dir', restore);
      else el.removeAttribute('dir');
      el.removeAttribute(DIR_ATTR);
      el.removeAttribute(INPUT_ATTR);
      el.removeAttribute('data-dsrtl-prev');
      el.removeAttribute('data-dsrtl-input-prev');
    }
    dirty.clear();
  }

  function applyState(next) {
    const changed =
      next.enabled !== state.enabled || next.mode !== state.mode;
    state.enabled = next.enabled;
    state.mode = next.mode;
    if (!state.enabled) {
      clearAll();
      return;
    }
    if (!started || changed) {
      if (!started) start();
      else scanAll();
    }
  }

  /* ------------------------------------------------------------------ setup */

  function readState(cb) {
    try {
      chrome.storage.sync.get(KEY, (res) => {
        cb({ ...DEFAULTS, ...(res && res[KEY]) });
      });
    } catch (_) {
      cb(DEFAULTS);
    }
  }

  readState((s) => {
    applyState(s);
    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync' || !changes[KEY]) return;
        applyState({ ...DEFAULTS, ...changes[KEY].newValue });
      });
    } catch (_) {
      /* standalone test page */
    }
  });
})();
