/* =====================================================
   popup.js – ChatGPT Bulk Image Downloader (Popup)
   ===================================================== */

// DOM refs
const statusDot       = document.getElementById('statusDot');
const statusText      = document.getElementById('statusText');
const infoCard        = document.getElementById('infoCard');
const imageCount      = document.getElementById('imageCount');
const selectedRange   = document.getElementById('selectedRange');
const instructions    = document.getElementById('instructions');
const selectBtn       = document.getElementById('selectBtn');
const downloadBtn     = document.getElementById('downloadBtn');
const downloadBtnText = document.getElementById('downloadBtnText');
const cancelBtn       = document.getElementById('cancelBtn');
const progressSection = document.getElementById('progressSection');
const progressLabel   = document.getElementById('progressLabel');
const progressCount   = document.getElementById('progressCount');
const progressFill    = document.getElementById('progressFill');
const progressDetail  = document.getElementById('progressDetail');
const errorCard       = document.getElementById('errorCard');
const errorText       = document.getElementById('errorText');
const popupCompleteActions = document.getElementById('popupCompleteActions');
const popupRetryBtn   = document.getElementById('popupRetryBtn');
const popupDoneBtn    = document.getElementById('popupDoneBtn');
const popupStopBtn    = document.getElementById('popupStopBtn');

let currentTabId = null;

/* ---------- Initialise ---------- */

async function init() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTabId = tab.id;

    // 1. Check for an ongoing download in the background
    const dlState = await chrome.runtime.sendMessage({ type: 'GET_DOWNLOAD_STATE' });
    if (dlState && dlState.isDownloading) {
      showDownloadProgress(dlState);
      return;
    }
    if (dlState && dlState.justFinished) {
      showDownloadComplete(dlState);
      return;
    }

    // 2. Must be on the ChatGPT images page
    if (!tab.url || !tab.url.includes('chatgpt.com/images')) {
      showError('Navigate to chatgpt.com/images first.');
      return;
    }

    // 3. Try talking to the content script; if it's not loaded, inject it
    let state = await sendToContent({ type: 'GET_STATE' });

    if (!state) {
      // Programmatically inject the content script
      await injectContentScript();
      // Wait a moment for it to initialise
      await sleep(300);
      state = await sendToContent({ type: 'GET_STATE' });
    }

    if (!state) {
      showError('Could not inject content script. Try refreshing the page.');
      return;
    }

    applyState(state);

  } catch (err) {
    showError('Could not connect. Refresh the images page and try again.');
    console.error('[popup] init error', err);
  }
}

async function injectContentScript() {
  try {
    await chrome.scripting.executeScript({
      target: { tabId: currentTabId },
      files: ['content.js']
    });
    console.log('[popup] Content script injected successfully');
  } catch (err) {
    console.error('[popup] Failed to inject content script:', err);
  }
}

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

/* ---------- Helpers ---------- */

function setStatus(cls, text) {
  statusDot.className = 'status-dot ' + cls;
  statusText.textContent = text;
}

function showError(msg) {
  setStatus('error', 'Error');
  errorCard.style.display = 'flex';
  errorText.textContent = msg;
  selectBtn.style.display = 'none';
}

async function sendToContent(msg) {
  try {
    return await chrome.tabs.sendMessage(currentTabId, msg);
  } catch { return null; }
}

/* ---------- Apply state from content script ---------- */

function applyState(s) {
  if (!s) return;

  errorCard.style.display = 'none';
  infoCard.style.display = 'flex';
  progressSection.style.display = 'none';

  imageCount.textContent = s.totalImages;

  if (s.totalImages === 0) {
    setStatus('error', 'No images found');
    selectBtn.disabled = true;
    selectBtn.style.display = 'flex';
    instructions.style.display = 'none';
    downloadBtn.style.display = 'none';
    cancelBtn.style.display = 'none';
    return;
  }

  if (s.selectionMode) {
    setStatus('ready', 'Selection mode active');
    selectBtn.style.display = 'none';
    cancelBtn.style.display = 'flex';
    instructions.style.display = 'block';

    if (s.selectedCount > 0) {
      selectedRange.textContent = s.selectedCount + ' image' + (s.selectedCount > 1 ? 's' : '');
      downloadBtn.style.display = 'flex';
      downloadBtnText.textContent = 'Download ' + s.selectedCount + ' Image' + (s.selectedCount > 1 ? 's' : '');
    } else {
      selectedRange.textContent = 'Click an image…';
      downloadBtn.style.display = 'none';
    }
  } else {
    setStatus('ready', s.totalImages + ' images found');
    selectBtn.style.display = 'flex';
    selectBtn.disabled = false;
    cancelBtn.style.display = 'none';
    downloadBtn.style.display = 'none';
    instructions.style.display = 'none';
    selectedRange.textContent = 'None';
  }
}

/* ---------- Download progress ---------- */

function showDownloadProgress(dl) {
  selectBtn.style.display   = 'none';
  downloadBtn.style.display = 'none';
  cancelBtn.style.display   = 'none';
  instructions.style.display = 'none';
  infoCard.style.display    = 'none';

  setStatus('downloading', 'Downloading…');
  progressSection.style.display = 'block';

  const track = document.querySelector('.progress-track');
  if (track) track.style.display = 'block';

  const failedCount = dl.items ? dl.items.filter(item => item.status === 'failed').length : 0;
  if (failedCount > 0) {
    progressLabel.textContent = `Downloading (${failedCount} failed)…`;
  } else {
    progressLabel.textContent = 'Downloading…';
  }

  progressCount.textContent = dl.completed + ' / ' + dl.total;
  const pct = dl.total > 0 ? (dl.completed / dl.total) * 100 : 0;
  progressFill.style.width = pct + '%';
  progressDetail.textContent = dl.currentFile || '';

  if (popupStopBtn) popupStopBtn.style.display = 'flex';
  if (popupCompleteActions) popupCompleteActions.style.display = 'none';
}

function showDownloadComplete(dl) {
  const total = dl.total || 0;
  const items = dl.items || [];
  const failedCount = items.filter(item => item.status === 'failed').length;

  if (failedCount > 0) {
    setStatus('error', `${failedCount} download${failedCount > 1 ? 's' : ''} failed`);
    progressLabel.textContent = 'Failed';
    progressDetail.textContent = `Completed with ${failedCount} failure${failedCount > 1 ? 's' : ''}`;
    
    if (popupRetryBtn) popupRetryBtn.style.display = 'flex';
  } else {
    setStatus('success', 'Download complete!');
    progressLabel.textContent = 'Done!';
    progressDetail.textContent = 'All images saved to Downloads/ChatGPT_Images';
    
    if (popupRetryBtn) popupRetryBtn.style.display = 'none';
  }

  progressSection.style.display = 'block';

  const track = document.querySelector('.progress-track');
  if (track) track.style.display = 'none';

  progressCount.textContent = total + ' / ' + total;
  progressFill.style.width = '100%';

  selectBtn.style.display   = 'none';
  downloadBtn.style.display = 'none';
  cancelBtn.style.display   = 'none';
  instructions.style.display = 'none';
  infoCard.style.display    = 'none';

  if (popupStopBtn) popupStopBtn.style.display = 'none';
  if (popupCompleteActions) popupCompleteActions.style.display = 'flex';
}

/* ---------- Event Listeners ---------- */

selectBtn.addEventListener('click', async () => {
  const state = await sendToContent({ type: 'ENTER_SELECTION' });
  if (state) applyState(state);
});

cancelBtn.addEventListener('click', async () => {
  const state = await sendToContent({ type: 'EXIT_SELECTION' });
  if (state) applyState(state);
});

downloadBtn.addEventListener('click', async () => {
  const resp = await sendToContent({ type: 'GET_SELECTED_URLS' });
  if (!resp || !resp.items || resp.items.length === 0) {
    setStatus('error', 'No images to download');
    return;
  }

  // Send to background for concurrent download
  chrome.runtime.sendMessage({
    type: 'START_BULK_DOWNLOAD',
    items: resp.items,
    token: resp.token
  });

  // Show progress UI immediately
  showDownloadProgress({ completed: 0, total: resp.items.length, currentFile: '' });
});

if (popupStopBtn) {
  popupStopBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'STOP_BULK_DOWNLOAD' });
  });
}

if (popupRetryBtn) {
  popupRetryBtn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'RETRY_FAILED_DOWNLOADS' });
    showDownloadProgress({ completed: 0, total: 0, currentFile: '', items: [] });
  });
}

if (popupDoneBtn) {
  popupDoneBtn.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'CLEAR_FINISHED' });
    await sendToContent({ type: 'EXIT_SELECTION' });
    init();
  });
}

/* ---------- Listen for progress from background ---------- */

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'DOWNLOAD_PROGRESS') {
    if (msg.isDownloading) {
      showDownloadProgress(msg);
    }
  }
  if (msg.type === 'DOWNLOAD_COMPLETE') {
    showDownloadComplete(msg);
  }
  if (msg.type === 'DOWNLOAD_STOPPED') {
    init();
  }
  if (msg.type === 'DOWNLOAD_CLEARED') {
    init();
  }
  if (msg.type === 'STATE_UPDATED') {
    chrome.runtime.sendMessage({ type: 'GET_DOWNLOAD_STATE' }, (dl) => {
      if (dl && (dl.isDownloading || dl.justFinished)) return;
      applyState(msg.state);
    });
  }
});

/* ---------- Boot ---------- */
init();
