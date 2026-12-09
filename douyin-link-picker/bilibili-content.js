(() => {
  'use strict';
  let selected = new Set();
  let ready = false;
  let pending = false;
  let scheduled = false;
  let count = 0;
  const cards = new Map();
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:2147483646;display:none';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
    :host{font:14px/1.5 system-ui,sans-serif;color:#fff;color-scheme:dark}
    section{width:252px;background:#202127;border:1px solid #555762;border-radius:14px;padding:16px;box-shadow:0 8px 32px #0008}
    strong{font-size:16px} p{margin:7px 0;color:#c6c7cf;font-size:12px}
    button{font:inherit;border:0;border-radius:8px;padding:9px 12px;cursor:pointer;color:#fff;background:#444650}
    button:focus-visible{outline:3px solid #77cfff;outline-offset:2px}
    button:disabled{opacity:.45;cursor:default} #save{background:#d92c56;flex:1}
    .row{display:flex;gap:8px;margin-top:12px} #status{min-height:18px;margin-bottom:0;overflow-wrap:anywhere}
    header{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:move;touch-action:none;user-select:none}
    #fold{padding:4px 8px;font-size:12px} section.folded .details{display:none} section.folded{width:190px}
    #all{width:100%;margin-top:10px}
  </style><section aria-label="B站 BV 导出"><header><strong>B站 BV 导出</strong><button id="fold" aria-expanded="true">收起</button></header><div class="details">
    <p id="count" aria-live="polite"></p><p>勾选卡片右下角，再保存为 TXT。<br>向下滚动可加载更多作品，勾选自动保留。</p>
    <button id="all" hidden disabled>全选列表（已加载）</button>
    <div class="row"><button id="save" disabled>保存 BV 号</button><button id="links" disabled>保存链接</button><button id="clear" disabled>清空</button></div>
    <p id="status" role="status"></p></div></section>`;
  document.documentElement.append(host);
  const countEl = shadow.getElementById('count');
  const save = shadow.getElementById('save');
  const clear = shadow.getElementById('clear');
  const status = shadow.getElementById('status');
  const all = shadow.getElementById('all');
  const fold = shadow.getElementById('fold');
  function clampPanel() {
    const r = host.getBoundingClientRect();
    host.style.left = Math.max(0, Math.min(r.left, innerWidth - r.width)) + 'px';
    host.style.top = Math.max(0, Math.min(r.top, innerHeight - r.height)) + 'px';
    host.style.right = host.style.bottom = 'auto';
  }
  fold.addEventListener('click', () => {
    const collapsed = shadow.querySelector('section').classList.toggle('folded');
    fold.textContent = collapsed ? '展开' : '收起';
    fold.setAttribute('aria-expanded', String(!collapsed));
    clampPanel();
  });
  let drag;
  const header = shadow.querySelector('header');
  header.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const r = host.getBoundingClientRect();
    drag = { x: e.clientX - r.left, y: e.clientY - r.top };
    header.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  header.addEventListener('pointermove', e => {
    if (!drag) return;
    host.style.left = e.clientX - drag.x + 'px';
    host.style.top = e.clientY - drag.y + 'px';
    host.style.right = host.style.bottom = 'auto';
    clampPanel();
  });
  header.addEventListener('pointerup', () => { drag = null; });
  header.addEventListener('pointercancel', () => { drag = null; });
  window.addEventListener('resize', () => { if (host.style.display !== 'none') clampPanel(); });
  function isCollection(anchor) { return location.pathname.startsWith('/list/') && !!anchor.closest('#playlist-video-action-list'); }
  all.addEventListener('click', () => act('selectMany', [...cards.values()].map(item => item.url)));
  function isSupportedCard(anchor) { return isCollection(anchor); }
  function canonical(anchor) {
    const bv = anchor.getAttribute('data-key');
    return /^BV[0-9A-Za-z]{10}$/.test(bv || '') ? bv : null;
  }
  function render() {
    countEl.textContent = `已选 ${selected.size} 条 · 当前已加载 ${count} 条`;
    shadow.getElementById('links').disabled = save.disabled = clear.disabled = !ready || pending || !selected.size;
    const collectionCount = [...cards.values()].filter(item => isCollection(item.anchor)).length;
    all.hidden = !collectionCount;
    all.disabled = !ready || pending;
    all.textContent = `全选列表（已加载 ${collectionCount} 条）`;
    for (const item of cards.values()) {
      const checked = selected.has(item.url);
      item.button.setAttribute('aria-checked', String(checked));
      item.button.textContent = checked ? '☑ 已选' : '☐ 选择';
      item.button.disabled = !ready || pending;
    }
  }
  async function request(action, url) {
    const result = await chrome.runtime.sendMessage(action === 'selectMany' ? { action, urls: url } : { action, url, format: url === 'links' ? 'links' : 'bv' });
    if (!result?.ok) throw new Error(result?.error || '扩展未响应，请刷新网页');
    selected = new Set(result.urls);
    render();
    return result;
  }
  async function act(action, url) {
    if (pending) return;
    pending = true;
    status.textContent = '';
    render();
    try {
      await request(action, url);
      if (action === 'selectMany') status.textContent = '已选中已加载视频，滚动侧栏可加载更多。';
      if (action === 'export') status.textContent = '已发起保存；保存成功后自动取消本批勾选，取消或失败则保留。';
    } catch (error) {
      status.textContent = /context invalidated/i.test(error.message) ? '扩展已更新，请刷新 B 站网页。' : error.message;
    } finally { pending = false; render(); }
  }
  shadow.getElementById('links').addEventListener('click', () => act('export', 'links'));
  save.addEventListener('click', () => act('export'));
  clear.addEventListener('click', () => {
    if (confirm(`清空已勾选的 ${selected.size} 条链接？已导出的文件不受影响。`)) act('clear');
  });
  function scan() {
    scheduled = false;
    const active = location.pathname.startsWith('/list/') && !!document.querySelector('#playlist-video-action-list');
    host.style.display = active ? 'block' : 'none';
    for (const [li, item] of cards) {
      if (!active || !li.isConnected || !li.contains(item.host) || !li.contains(item.anchor) || !isSupportedCard(item.anchor) || canonical(item.anchor) !== item.url) {
        item.host.remove();
        if (item.changedPosition) li.style.position = item.oldPosition;
        cards.delete(li);
      }
    }
    if (!active) return;
    const seen = new Set();
    // Only list cards containing a cover image; footer recommendations are excluded.
    for (const anchor of document.querySelectorAll('#playlist-video-action-list .action-list-item-wrap[data-key]')) {
      const url = canonical(anchor);
      const li = anchor;
      if (!url || !li || !isSupportedCard(anchor)) continue;
      seen.add(url);
      if (cards.has(li)) continue;
      const box = document.createElement('div');
      box.style.cssText = 'position:absolute;right:10px;bottom:10px;z-index:100;line-height:1;';
      const root = box.attachShadow({ mode: 'open' });
      root.innerHTML = `<style>
        button{font:600 14px/1 system-ui,sans-serif;color:white;background:#191b23ee;border:2px solid #eee;border-radius:7px;min-height:36px;padding:8px 10px;cursor:pointer;box-shadow:0 2px 8px #0008}
        button[aria-checked=true]{background:#cb244c;border-color:#ffb4c7}
        button:focus-visible{outline:3px solid #77cfff;outline-offset:2px} button:disabled{opacity:.6}
      </style><button type="button" role="checkbox" aria-checked="false">☐ 选择</button>`;
      const button = root.querySelector('button');
      const title = anchor.querySelector('.title')?.getAttribute('title') || anchor.querySelector('img')?.alt || '此视频';
      button.setAttribute('aria-label', `导出链接：${title.slice(0,100)}`);
      // Sibling of the site's anchor: selecting does not open the video.
      box.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); });
      button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); act('toggle', url); });
      const oldPosition = li.style.position;
      const changedPosition = getComputedStyle(li).position === 'static';
      if (changedPosition) li.style.position = 'relative';
      li.append(box);
      cards.set(li, { anchor, url, host: box, button, oldPosition, changedPosition });
    }
    count = seen.size;
    render();
  }
  function schedule() {
    if (!scheduled) { scheduled = true; setTimeout(scan, 180); }
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-key'] });
  // Also catches SPA history changes with no relevant DOM mutations.
  setInterval(schedule, 1500);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.biliSelected) {
      selected = new Set(changes.biliSelected.newValue || []);
      render();
    }
  });
  request('get').then(() => { ready = true; render(); }).catch(error => { status.textContent = error.message; });
  scan();
})();
