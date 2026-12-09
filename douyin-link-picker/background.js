'use strict';
const KEY = 'selectedUrls';
let queue = Promise.resolve();
const JOB_PREFIX = 'pendingExport:';

function enqueue(operation) {
  const task = queue.then(operation);
  queue = task.catch(error => console.error('抖音链接导出：', error));
  return task;
}

async function finishExport(id, state) {
  if (!['complete', 'interrupted'].includes(state)) return;
  const jobKey = JOB_PREFIX + id;
  const job = (await chrome.storage.local.get(jobKey))[jobKey];
  if (!job) return;
  const key = Array.isArray(job) ? KEY : job.key;
  const batch = Array.isArray(job) ? job : job.urls;
  if (!['selectedUrls', 'biliSelected'].includes(key) || !Array.isArray(batch)) return;
  if (state === 'complete') {
    const current = (await chrome.storage.local.get(key))[key] || [];
    const exported = new Set(batch);
    // Keep links selected after this export started.
    await chrome.storage.local.set({ [key]: current.filter(url => !exported.has(url)) });
  }
  await chrome.storage.local.remove(jobKey);
}

// Persisted jobs also work when Manifest V3 restarts the service worker.
chrome.downloads.onChanged.addListener(delta => {
  if (delta.state) enqueue(() => finishExport(delta.id, delta.state.current));
});

function canonical(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.hostname !== 'www.douyin.com') return null;
    const match = url.pathname.match(/^\/(video|note)\/(\d+)\/?$/);
    return match ? `https://www.douyin.com/${match[1]}/${match[2]}` : null;
  } catch { return null; }
}

async function handle(message) {
  const bili = message.site === 'bilibili';
  const KEY = bili ? 'biliSelected' : 'selectedUrls';
  const normalize = bili ? raw => typeof raw === 'string' && /^BV[0-9A-Za-z]{10}$/.test(raw) ? raw : null : canonical;
  const stored = (await chrome.storage.local.get(KEY))[KEY];
  const urls = [...new Set((Array.isArray(stored) ? stored : []).map(normalize).filter(Boolean))];
  if (message.action === 'get') return { urls };
  if (message.action === 'toggle') {
    const url = normalize(message.url);
    if (!url) throw new Error('无法识别作品链接');
    const index = urls.indexOf(url);
    if (index < 0) urls.push(url); else urls.splice(index, 1);
  } else if (message.action === 'selectMany') {
    for (const raw of Array.isArray(message.urls) ? message.urls : []) {
      const url = normalize(raw);
      if (url && !urls.includes(url)) urls.push(url);
    }
  } else if (message.action === 'clear') {
    urls.length = 0;
  } else if (message.action === 'export') {
    if (!urls.length) throw new Error('请先勾选作品');
    const exportUrls = bili ? urls.map(bv => message.format === 'links' ? `https://www.bilibili.com/video/${bv}/` : bv) : [
      ...urls.filter(url => url.startsWith('https://www.douyin.com/video/')),
      ...urls.filter(url => url.startsWith('https://www.douyin.com/note/'))
    ];
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth()+1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const downloadId = await chrome.downloads.download({
      url: 'data:text/plain;charset=utf-8,' + encodeURIComponent(exportUrls.join('\r\n') + '\r\n'),
      filename: `${bili ? (message.format === 'links' ? 'bilibili_urls' : 'bilibili_bv') : 'douyin_urls'}_${stamp}.txt`,
      saveAs: true,
      conflictAction: 'uniquify'
    });
    await chrome.storage.local.set({ [JOB_PREFIX + downloadId]: { key: KEY, urls } });
    // A tiny TXT may finish before the pending job has been recorded.
    const [download] = await chrome.downloads.search({ id: downloadId });
    if (download) await finishExport(downloadId, download.state);
    return { urls: (await chrome.storage.local.get(KEY))[KEY] || [], downloadId };
  } else throw new Error('未知操作');
  await chrome.storage.local.set({ [KEY]: urls });
  return { urls };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  const bili = sender.tab?.url?.startsWith('https://www.bilibili.com/list/');
  if (!bili && !sender.tab?.url?.startsWith('https://www.douyin.com/')) return;
  if (!message || !['get','toggle','selectMany','clear','export'].includes(message.action)) return;
  // Serialize all tabs' writes to prevent rapid selections from overwriting each other.
  const task = enqueue(() => handle({ ...message, site: bili ? 'bilibili' : 'douyin' }));
  task.then(result => respond({ ok: true, ...result }), error => respond({ ok: false, error: error.message }));
  return true;
});
