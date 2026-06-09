/* =====================================================
   background.js – ChatGPT Bulk Image Downloader
   Service worker handling concurrent image downloads
   ===================================================== */

let downloadState = {
  isDownloading: false,
  justFinished: false,
  total: 0,
  completed: 0,
  currentFile: '',
  items: [] // array of { url, domIndex, status: 'queued'|'downloading'|'completed'|'failed' }
};

let downloadQueue = [];
let activeDownloads = new Map(); // downloadId -> item
let activeCount = 0; // Tracks active downloads synchronously to enforce concurrency cap
const CONCURRENCY_LIMIT = 6;

// ===== Message handler =====

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {

    case 'GET_DOWNLOAD_STATE':
      sendResponse(downloadState);
      return true;

    case 'START_BULK_DOWNLOAD':
      // Support both legacy msg.urls (fallback) and new msg.items with domIndex
      const itemsToDownload = msg.items || (msg.urls || []).map((url, idx) => ({ url, domIndex: -1 }));
      startConcurrentDownload(itemsToDownload, msg.token);
      sendResponse({ success: true });
      return true;

    case 'STOP_BULK_DOWNLOAD':
      stopDownload();
      sendResponse({ success: true });
      return true;

    case 'RETRY_FAILED_DOWNLOADS':
      retryFailedDownloads();
      sendResponse({ success: true });
      return true;

    case 'CLEAR_FINISHED':
      downloadState.justFinished = false;
      // Broadcast clear to popup
      chrome.runtime.sendMessage({ type: 'DOWNLOAD_CLEARED' }).catch(() => {});
      // Broadcast clear to all tabs
      chrome.tabs.query({}, (tabs) => {
        tabs.forEach(tab => {
          if (tab.id) {
            chrome.tabs.sendMessage(tab.id, { type: 'DOWNLOAD_CLEARED' }).catch(() => {});
          }
        });
      });
      sendResponse({ ok: true });
      return true;

    default:
      return false;
  }
});

// ===== Concurrent download queue engine =====

function startConcurrentDownload(items, token) {
  const now = new Date();
  const YYYY = now.getFullYear();
  const MM = String(now.getMonth() + 1).padStart(2, '0');
  const DD = String(now.getDate()).padStart(2, '0');
  const HH = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const batchTimestamp = `${YYYY}${MM}${DD}_${HH}${mm}${ss}`;

  downloadState = {
    isDownloading: true,
    justFinished: false,
    batchTimestamp: batchTimestamp,
    total: items.length,
    completed: 0,
    currentFile: '',
    token: token,
    items: items.map((item, idx) => ({
      url: item.url,
      domIndex: item.domIndex,
      status: 'queued',
      index: idx
    }))
  };

  downloadQueue = [...downloadState.items];
  activeDownloads.clear();
  activeCount = 0;

  // Immediately notify progress to sync popup and widget
  notifyProgress();

  processNext();
}

function processNext() {
  if (!downloadState.isDownloading) return;

  const cap = CONCURRENCY_LIMIT;

  // Fill active downloads up to concurrency limit
  while (activeCount < cap && downloadQueue.length > 0) {
    const item = downloadQueue.shift();
    item.status = 'downloading';
    activeCount++;

    const num = String(item.index + 1).padStart(4, '0');
    const ext = guessExtension(item.url);
    const filename = `ChatGPT_Images/ChatGPT_${downloadState.batchTimestamp}_${num}.${ext}`;
    
    downloadState.currentFile = filename;

    const headers = [];
    if (downloadState.token && item.url.includes('/backend-api/')) {
      headers.push({ name: 'Authorization', value: `Bearer ${downloadState.token}` });
    }

    chrome.downloads.download({
      url: item.url,
      filename: filename,
      conflictAction: 'uniquify',
      saveAs: false,
      headers: headers
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error(`[bg] download failed synchronously for ${filename}:`, chrome.runtime.lastError.message);
        item.status = 'failed';
        activeCount--;
        downloadState.completed++;
        notifyProgress();
        processNext();
      } else {
        activeDownloads.set(downloadId, item);
        notifyProgress();
      }
    });
  }

  // If queue is completely empty and no downloads are currently active, finish up
  if (activeCount === 0 && downloadQueue.length === 0) {
    finishDownload();
  }
}

function finishDownload() {
  downloadState.isDownloading = false;
  downloadState.justFinished = true;
  activeCount = 0;

  const payload = {
    type: 'DOWNLOAD_COMPLETE',
    total: downloadState.total,
    items: downloadState.items
  };

  // Broadcast completion to popup
  chrome.runtime.sendMessage(payload).catch(() => {});

  // Broadcast completion to all tabs (for the page widget & cover cleanup)
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
      }
    });
  });
}

function stopDownload() {
  if (!downloadState.isDownloading) return;

  downloadState.isDownloading = false;
  downloadQueue = [];

  // Cancel any ongoing downloads in Chrome
  for (const downloadId of activeDownloads.keys()) {
    chrome.downloads.cancel(downloadId).catch(() => {});
  }
  activeDownloads.clear();
  activeCount = 0;

  // Mark remaining items as failed
  downloadState.items.forEach(item => {
    if (item.status === 'queued' || item.status === 'downloading') {
      item.status = 'failed';
    }
  });

  notifyProgress();

  // Broadcast stop to popup
  chrome.runtime.sendMessage({ type: 'DOWNLOAD_STOPPED' }).catch(() => {});

  // Broadcast stop to all tabs
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: 'DOWNLOAD_STOPPED' }).catch(() => {});
      }
    });
  });
}

// Listen for browser download updates
chrome.downloads.onChanged.addListener((delta) => {
  if (!activeDownloads.has(delta.id)) return;
  const item = activeDownloads.get(delta.id);

  if (delta.state?.current === 'complete') {
    item.status = 'completed';
    saveToDownloadedHistory(item.url);
    activeDownloads.delete(delta.id);
    activeCount--;
    downloadState.completed++;
    notifyProgress();
    processNext();
  } else if (delta.state?.current === 'interrupted') {
    item.status = 'failed';
    activeDownloads.delete(delta.id);
    activeCount--;
    downloadState.completed++;
    notifyProgress();
    processNext();
  }
});

function notifyProgress() {
  const payload = {
    type: 'DOWNLOAD_PROGRESS',
    isDownloading: downloadState.isDownloading,
    completed: downloadState.completed,
    total: downloadState.total,
    currentFile: downloadState.currentFile,
    items: downloadState.items
  };

  // Notify popup
  chrome.runtime.sendMessage(payload).catch(() => {});

  // Notify all tabs
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, payload).catch(() => {});
      }
    });
  });
}

// ===== Utilities =====

function guessExtension(url) {
  try {
    const u = new URL(url);
    const id = u.searchParams.get('id') || '';
    if (url.includes('.webp')) return 'webp';
    if (url.includes('.jpg') || url.includes('.jpeg')) return 'jpg';
    return 'png';
  } catch {
    return 'png';
  }
}

function retryFailedDownloads() {
  if (downloadState.isDownloading) return;

  const failedItems = downloadState.items.filter(item => item.status === 'failed');
  if (failedItems.length === 0) return;

  failedItems.forEach(item => {
    item.status = 'queued';
  });

  downloadState.isDownloading = true;
  downloadState.justFinished = false;
  downloadState.completed = downloadState.total - failedItems.length;

  downloadQueue = [...failedItems];
  activeDownloads.clear();
  activeCount = 0;

  notifyProgress();
  processNext();
}

function getFileId(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url);
    const id = parsed.searchParams.get('id') || '';
    const match = id.match(/file[_-][a-zA-Z0-9]+/);
    if (match) return match[0];
    const pathMatch = url.match(/file[_-][a-zA-Z0-9]+/);
    if (pathMatch) return pathMatch[0];
  } catch {
    const match = url.match(/file[_-][a-zA-Z0-9]+/);
    if (match) return match[0];
  }
  return '';
}

function saveToDownloadedHistory(url) {
  const fileId = getFileId(url);
  if (!fileId) return;

  chrome.storage.local.get(['downloaded_images'], (result) => {
    const history = result.downloaded_images || {};
    history[fileId] = Date.now();
    chrome.storage.local.set({ downloaded_images: history });
  });
}
