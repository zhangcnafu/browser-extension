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
    const li = anchor.closest('li');
    for (let element = anchor; element; element = element.parentElement) {
      for (const key of Object.keys(element)) {
        let props;
        if (key.startsWith('__reactProps$')) props = element[key];
        if (key.startsWith('__reactFiber$')) props = element[key]?.memoizedProps;
        if (props) {
          const url = workFromProps(props);
          if (url) return url;
        }
      }
      if (element === li) break;
    }
    return null;
  }
  let scheduled = false;
  function scan() {
    scheduled = false;
    for (const anchor of document.querySelectorAll('li a')) {
      if (anchor.getAttribute('href') || !anchor.querySelector('img')) {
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
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  setInterval(schedule, 1500);
  scan();
})();
