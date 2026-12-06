// Page-world adapter for React cards whose anchor has no href.
// Reads only the card's own render props; never requests account data or APIs.
(() => {
  'use strict';
  function workFromProps(root) {
    const queue = [[root, 0]];
    const seen = new Set();
    for (let index = 0; index < queue.length && index < 180; index++) {
      const [value, depth] = queue[index];
      if (!value || typeof value !== 'object' || seen.has(value) || value instanceof Node) continue;
      seen.add(value);
      // Only accept an identifiable work record, not an arbitrary user ID.
      const id = value.aweme_id ?? value.awemeId;
      if (typeof id === 'string' && /^\d{10,24}$/.test(id)) {
        const type = value.aweme_type ?? value.awemeType;
        return `https://www.douyin.com/${Number(type) === 68 || Number(type) === 150 || value.images?.length ? 'note' : 'video'}/${id}`;
      }
      if (depth >= 4 || Array.isArray(value)) continue;
      for (const key of Object.keys(value)) {
        if (['children','_owner','return','sibling','alternate','stateNode','ref'].includes(key)) continue;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor && 'value' in descriptor && descriptor.value && typeof descriptor.value === 'object') {
          queue.push([descriptor.value, depth + 1]);
        }
      }
    }
    return null;
  }
  function extract(anchor) {
    const li = anchor.closest('li') || anchor.closest('.j9Zv9R16');
    for (let element = anchor; element; element = element.parentElement) {
      for (const key of Object.keys(element)) {
        if (key.startsWith('__reactProps$')) {
          const url = workFromProps(element[key]);
          if (url) return url;
        }
        if (key.startsWith('__reactFiber$')) {
          // DOM-node props contain only markup. The card's work record lives
          // on the enclosing React component, not necessarily a DOM ancestor.
          let fiber = element[key];
          for (let level = 0; fiber && level < 12; level++, fiber = fiber.return) {
            // Stop at the enclosing list; never borrow another card's record.
            if (fiber.stateNode instanceof Element && fiber.stateNode !== li && fiber.stateNode.contains(li) && fiber.stateNode !== element) break;
            const url = workFromProps(fiber.memoizedProps);
            if (url) return url;
          }
        }
      }
      if (element === li) break;
    }
    return null;
  }
  let scheduled = false;
  function hasWorkHref(anchor) {
    const raw = anchor.getAttribute('href');
    if (!raw) return false;
    try {
      const url = new URL(raw, location.href);
      return url.protocol === 'https:' && url.hostname === 'www.douyin.com' && /^\/(video|note)\/\d+\/?$/.test(url.pathname);
    } catch { return false; }
  }
  function scan() {
    scheduled = false;
    for (const anchor of document.querySelectorAll('li a, #relatedVideoCard .j9Zv9R16')) {
      if (hasWorkHref(anchor) || !anchor.querySelector('img')) {
        if (anchor.hasAttribute('data-dlp-url')) anchor.removeAttribute('data-dlp-url');
        continue;
      }
      const url = extract(anchor);
      if (url) {
        if (anchor.getAttribute('data-dlp-url') !== url) anchor.setAttribute('data-dlp-url', url);
      } else if (anchor.hasAttribute('data-dlp-url')) anchor.removeAttribute('data-dlp-url');
    }
  }
  function schedule() { if (!scheduled) { scheduled = true; setTimeout(scan, 200); } }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  setInterval(schedule, 1500);
  scan();
})();
