/* =====================================================
   content.js – ChatGPT Bulk Image Downloader
   Injected into chatgpt.com/images*
   ===================================================== */
(() => {
  'use strict';

  // Guard: prevent double-injection
  if (window.__cgptBulkDLInjected) return;
  window.__cgptBulkDLInjected = true;

  // ===== State =====
  let selectionMode  = false;
  let firstIndex     = -1;   // "Start" image index
  let secondIndex    = -1;   // "End" image index
  let galleryImages  = [];   // Array of <img> elements
  let overlayMap     = new Map(); // img → overlay element
  let observer       = null;
  let hiResUrlMap    = new Map(); // fileId -> high-resolution URL cache
  let dlState        = { isDownloading: false, isCompleted: false, completed: 0, total: 0, failed: 0 };
  let widgetEl       = null;
  let accessToken    = null;
  let lastFetchedCursor    = '';
  let hasFetchedAllHistory = false;
  let isFetchingHistory    = false;
  let coverMap             = new Map(); // domIndex -> cover element

  const P = 'cgpt-bdl'; // class prefix for isolation

  // ===== Style injection =====
  const STYLE_ID = P + '-styles';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = `
      /* ---- Overlay base ---- */
      .${P}-ov {
        position: absolute !important;
        inset: 0 !important;
        z-index: 99999 !important;
        cursor: default !important;
        display: flex !important;
        align-items: flex-start !important;
        justify-content: flex-start !important;
        gap: 8px !important;
        padding: 8px !important;
        border-radius: inherit !important;
        transition: background .2s ease, box-shadow .2s ease !important;
        box-sizing: border-box !important;
        pointer-events: none !important;
        animation: ${P}-in .25s ease-out !important;
      }
      .${P}-ov.cgpt-selecting {
        pointer-events: auto !important;
        cursor: pointer !important;
      }
      .${P}-ov.cgpt-selecting:hover {
        background: rgba(139,92,246,.18) !important;
      }
      .${P}-ov:hover {
        background: rgba(139,92,246,.18) !important;
      }

      /* ---- Badge (checkbox circle) ---- */
      .${P}-bg {
        width: 28px !important;
        height: 28px !important;
        border-radius: 50% !important;
        border: 2.5px solid rgba(255,255,255,.8) !important;
        background: rgba(0,0,0,.45) !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        font-size: 12px !important;
        font-weight: 800 !important;
        color: white !important;
        font-family: system-ui, -apple-system, sans-serif !important;
        backdrop-filter: blur(4px) !important;
        -webkit-backdrop-filter: blur(4px) !important;
        transition: all .25s cubic-bezier(.4,0,.2,1) !important;
        box-shadow: 0 2px 8px rgba(0,0,0,.35) !important;
        flex-shrink: 0 !important;
        line-height: 1 !important;
        user-select: none !important;
      }

      /* ---- Start marker ---- */
      .${P}-start {
        background: rgba(16,185,129,.2) !important;
        box-shadow: inset 0 0 0 3px rgba(16,185,129,.85) !important;
      }
      .${P}-start:hover { background: rgba(16,185,129,.3) !important; }
      .${P}-start .${P}-bg {
        background: #10b981 !important;
        border-color: #10b981 !important;
        transform: scale(1.1) !important;
      }

      /* ---- End marker ---- */
      .${P}-end {
        background: rgba(59,130,246,.2) !important;
        box-shadow: inset 0 0 0 3px rgba(59,130,246,.85) !important;
      }
      .${P}-end:hover { background: rgba(59,130,246,.3) !important; }
      .${P}-end .${P}-bg {
        background: #3b82f6 !important;
        border-color: #3b82f6 !important;
        transform: scale(1.1) !important;
      }

      /* ---- In-range ---- */
      .${P}-range {
        background: rgba(139,92,246,.12) !important;
        box-shadow: inset 0 0 0 2px rgba(139,92,246,.55) !important;
      }
      .${P}-range:hover { background: rgba(139,92,246,.22) !important; }
      .${P}-range .${P}-bg {
        background: rgba(139,92,246,.85) !important;
        border-color: rgba(139,92,246,.85) !important;
      }

      /* ---- Default visibility rules ---- */
      .cgpt-container .${P}-bg {
        display: none !important;
      }
      .cgpt-container .${P}-single-dl {
        display: none !important;
      }

      /* In selection mode, show selection badges */
      .cgpt-container .${P}-ov.cgpt-selecting .${P}-bg {
        display: flex !important;
      }

      /* On hover of container when NOT in selection mode, show the download button */
      .cgpt-container:hover .${P}-ov:not(.cgpt-selecting) .${P}-single-dl {
        display: flex !important;
        pointer-events: auto !important;
      }

      /* ---- Single Download Button ---- */
      .${P}-single-dl {
        width: 28px !important;
        height: 28px !important;
        border-radius: 50% !important;
        border: 1.5px solid rgba(255,255,255,0.35) !important;
        background: rgba(15, 15, 20, 0.45) !important;
        backdrop-filter: blur(8px) !important;
        -webkit-backdrop-filter: blur(8px) !important;
        color: white !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        cursor: pointer !important;
        transition: all .2s ease !important;
        box-shadow: 0 2px 10px rgba(0,0,0,0.3) !important;
        flex-shrink: 0 !important;
        padding: 0 !important;
      }
      .${P}-single-dl:hover {
        background: rgba(15, 15, 20, 0.7) !important;
        border-color: rgba(255,255,255,0.75) !important;
        transform: scale(1.1) !important;
      }
      .${P}-single-dl svg {
        display: block !important;
        pointer-events: none !important;
      }

      /* ---- Label under badge ---- */
      .${P}-label {
        position: absolute !important;
        bottom: 8px !important;
        left: 8px !important;
        font-size: 11px !important;
        font-weight: 700 !important;
        color: white !important;
        background: rgba(0,0,0,.55) !important;
        padding: 2px 8px !important;
        border-radius: 6px !important;
        backdrop-filter: blur(4px) !important;
        -webkit-backdrop-filter: blur(4px) !important;
        font-family: system-ui, -apple-system, sans-serif !important;
        user-select: none !important;
        pointer-events: none !important;
      }

      @keyframes ${P}-in {
        from { opacity: 0; }
        to   { opacity: 1; }
      }

      /* ---- Covers (Queued / Downloading / Saved) ---- */
      .cgpt-bdl-cover {
        position: absolute !important;
        inset: 0 !important;
        background: rgba(0,0,0,0.6) !important;
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        color: white !important;
        font-weight: 700 !important;
        font-size: 13px !important;
        font-family: system-ui, sans-serif !important;
        pointer-events: none !important;
        z-index: 1000 !important;
        transition: all 0.2s ease !important;
        border-radius: inherit !important;
        box-sizing: border-box !important;
      }
      .cgpt-bdl-cover-queued {
        background: rgba(15, 15, 20, 0.7) !important;
        color: rgba(255,255,255,0.7) !important;
      }
      .cgpt-bdl-cover-downloading {
        background: rgba(59, 130, 246, 0.6) !important; /* blue overlay */
        color: white !important;
        animation: cgpt-pulse-animation 1.5s infinite alternate !important;
      }
      .cgpt-bdl-cover-completed {
        background: rgba(16, 185, 129, 0.65) !important; /* green overlay */
        color: white !important;
      }
      .cgpt-bdl-cover-failed {
        background: rgba(239, 68, 68, 0.65) !important; /* red overlay */
        color: white !important;
      }
      .cgpt-bdl-cover-text {
        font-size: 12px !important;
        letter-spacing: 0.5px !important;
        text-transform: uppercase !important;
        text-shadow: 0 1px 4px rgba(0,0,0,0.5) !important;
      }
      .cgpt-spinner {
        width: 20px !important;
        height: 20px !important;
        border: 2.5px solid rgba(255,255,255,0.3) !important;
        border-top-color: white !important;
        border-radius: 50% !important;
        animation: cgpt-spin-animation 0.8s linear infinite !important;
        margin-bottom: 6px !important;
      }
      @keyframes cgpt-spin-animation {
        to { transform: rotate(360deg); }
      }
      @keyframes cgpt-pulse-animation {
        from { opacity: 0.8; }
        to { opacity: 0.95; }
      }

      /* ---- Page Widget Floating Controls ---- */
      .cgpt-widget {
        position: fixed !important;
        bottom: 24px !important;
        right: 24px !important;
        z-index: 999999 !important;
        background: rgba(20, 20, 25, 0.88) !important;
        backdrop-filter: blur(12px) !important;
        -webkit-backdrop-filter: blur(12px) !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        border-radius: 12px !important;
        box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4) !important;
        padding: 8px 10px !important;
        width: 220px !important;
        font-family: system-ui, -apple-system, sans-serif !important;
        color: white !important;
        box-sizing: border-box !important;
        display: flex !important;
        flex-direction: column !important;
        gap: 6px !important;
        transition: all 0.2s ease !important;
      }
      .cgpt-widget-minimal {
        background: transparent !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        width: auto !important;
      }
      .cgpt-widget-header {
        display: flex !important;
        align-items: center !important;
        justify-content: space-between !important;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
        padding-bottom: 4px !important;
        font-size: 11px !important;
      }
      .cgpt-widget-title {
        font-weight: 700 !important;
        background: linear-gradient(135deg, #a78bfa, #818cf8) !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
      }
      .cgpt-widget-status {
        font-size: 9px !important;
        font-weight: 700 !important;
        background: rgba(255, 255, 255, 0.06) !important;
        padding: 1px 6px !important;
        border-radius: 10px !important;
        color: #a1a1aa !important;
        text-transform: uppercase !important;
      }
      .cgpt-widget-body {
        display: flex !important;
        flex-direction: column !important;
        gap: 6px !important;
      }
      .cgpt-widget-body-row {
        display: flex !important;
        gap: 6px !important;
        width: 100% !important;
      }
      .cgpt-w-btn {
        padding: 8px 12px !important;
        border-radius: 8px !important;
        border: none !important;
        font-weight: 600 !important;
        font-size: 12px !important;
        cursor: pointer !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        gap: 6px !important;
        transition: all 0.2s ease !important;
        box-sizing: border-box !important;
        font-family: inherit !important;
        white-space: nowrap !important;
      }
      .cgpt-w-btn-primary {
        background: linear-gradient(135deg, #8b5cf6, #6366f1) !important;
        color: white !important;
        box-shadow: 0 4px 10px rgba(139, 92, 246, 0.2) !important;
      }
      .cgpt-w-btn-primary:hover {
        background: linear-gradient(135deg, #7c3ded, #4f46e5) !important;
        transform: translateY(-1px) !important;
      }
      .cgpt-w-btn-success {
        background: linear-gradient(135deg, #10b981, #059669) !important;
        color: white !important;
        box-shadow: 0 4px 10px rgba(16, 185, 129, 0.2) !important;
        flex: 1 !important;
      }
      .cgpt-w-btn-success:hover {
        background: linear-gradient(135deg, #059669, #047857) !important;
        transform: translateY(-1px) !important;
      }
      .cgpt-w-btn-danger {
        background: rgba(239, 68, 68, 0.1) !important;
        color: #f87171 !important;
        border: 1px solid rgba(239, 68, 68, 0.2) !important;
        width: 100% !important;
      }
      .cgpt-w-btn-danger:hover {
        background: rgba(239, 68, 68, 0.2) !important;
        border-color: rgba(239, 68, 68, 0.35) !important;
      }
      .cgpt-w-btn-secondary {
        background: rgba(255, 255, 255, 0.05) !important;
        color: #e4e4e7 !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
      }
      .cgpt-w-btn-secondary:hover {
        background: rgba(255, 255, 255, 0.12) !important;
      }
      .cgpt-w-btn-compact-cancel {
        flex: 0 0 auto !important;
        padding: 8px 10px !important;
      }
      .cgpt-widget-progress {
        display: none !important;
        flex-direction: column !important;
        gap: 4px !important;
        margin-top: 2px !important;
      }
      .cgpt-widget-progress.cgpt-visible {
        display: flex !important;
      }
      .cgpt-w-progress-info {
        display: flex !important;
        justify-content: space-between !important;
        font-size: 10px !important;
        color: #a1a1aa !important;
        font-weight: 500 !important;
      }
      .cgpt-w-progress-track {
        height: 4px !important;
        background: rgba(255, 255, 255, 0.08) !important;
        border-radius: 2px !important;
        overflow: hidden !important;
      }
      .cgpt-w-progress-fill {
        height: 100% !important;
        width: 0% !important;
        background: linear-gradient(90deg, #8b5cf6, #3b82f6) !important;
        border-radius: 2px !important;
        transition: width 0.2s ease !important;
      }
      
      /* ---- Glassmorphic Confirmation Modal ---- */
      .cgpt-modal-overlay {
        position: fixed !important;
        inset: 0 !important;
        background: rgba(0, 0, 0, 0.4) !important;
        backdrop-filter: blur(8px) !important;
        -webkit-backdrop-filter: blur(8px) !important;
        z-index: 10000000 !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        animation: cgpt-fade-in 0.2s ease-out !important;
        font-family: system-ui, -apple-system, sans-serif !important;
      }
      .cgpt-modal {
        background: rgba(20, 20, 25, 0.92) !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        border-radius: 16px !important;
        padding: 24px !important;
        width: 340px !important;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5) !important;
        display: flex !important;
        flex-direction: column !important;
        gap: 16px !important;
        color: white !important;
        box-sizing: border-box !important;
        animation: cgpt-slide-up 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
      }
      .cgpt-modal-title {
        font-size: 16px !important;
        font-weight: 700 !important;
        margin: 0 !important;
        background: linear-gradient(135deg, #a78bfa, #818cf8) !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
      }
      .cgpt-modal-text {
        font-size: 13px !important;
        line-height: 1.5 !important;
        color: #e4e4e7 !important;
        margin: 0 !important;
      }
      .cgpt-modal-actions {
        display: flex !important;
        flex-direction: column !important;
        gap: 8px !important;
        margin-top: 4px !important;
      }
      @keyframes cgpt-fade-in {
        from { opacity: 0; }
        to { opacity: 1; }
      }
      @keyframes cgpt-slide-up {
        from { transform: translateY(12px) scale(0.96); opacity: 0; }
        to { transform: translateY(0) scale(1); opacity: 1; }
      }
    `;
    document.head.appendChild(s);
  }

  function removeStyles() {
    document.getElementById(STYLE_ID)?.remove();
  }

  // ===== Image discovery =====
  // The ChatGPT images page loads images dynamically. We look for <img>
  // elements whose src matches actual user-generated CDN paths. This avoids
  // matching static preset suggestion cards (e.g. under "Create an image").
  function findGalleryImages() {
    const found = [];
    const mainEl = document.querySelector('main') || document.body;
    mainEl.querySelectorAll('img').forEach(img => {
      const src = (img.src || img.currentSrc || '').toLowerCase();

      // Skip tiny placeholder / base64 images, icons, and avatars
      if (src.startsWith('data:')) return;
      if (src.includes('sprite') || src.includes('avatar') || src.includes('icon') || src.includes('logo')) return;

      // Only match actual generated image files (CDN patterns)
      const isGeneratedCDN = src.includes('/backend-api/estuary/content') ||
                             src.includes('oaiusercontent.com') ||
                             src.includes('openai.com/file') ||
                             src.includes('dalleprodsec');

      if (isGeneratedCDN) {
        found.push(img);
      }
    });

    return found;
  }

  // ===== Overlay management =====

  function getContainer(img) {
    // Walk up to find a suitable positioned container.
    // Skip <picture> wrappers.
    let el = img.parentElement;
    if (!el) return null;
    if (el.tagName === 'PICTURE') el = el.parentElement;
    // If the parent is an inline element (like <a>), go one more level
    if (el && (el.tagName === 'A' || el.tagName === 'SPAN')) {
      const grandparent = el.parentElement;
      // Only go up if grandparent is a block container
      if (grandparent) {
        const display = window.getComputedStyle(grandparent).display;
        if (display !== 'inline') el = grandparent;
      }
    }
    return el;
  }

  function addOverlay(img, index) {
    if (overlayMap.has(img)) return;

    const container = getContainer(img);
    if (!container) return;

    // Ensure relative positioning
    const pos = window.getComputedStyle(container).position;
    if (pos === 'static' || pos === '') {
      container.style.position = 'relative';
    }

    container.classList.add('cgpt-container');

    const ov = document.createElement('div');
    ov.className = P + '-ov' + (selectionMode ? ' cgpt-selecting' : '');
    ov.dataset.idx = String(index);

    const badge = document.createElement('div');
    badge.className = P + '-bg';
    ov.appendChild(badge);

    // Single-image instant download button
    const dlBtn = document.createElement('button');
    dlBtn.className = P + '-single-dl';
    dlBtn.title = 'Download this image instantly';
    dlBtn.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>
      </svg>
    `;
    dlBtn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();

      if (dlState.isDownloading) return; // Prevent clicking during active bulk download

      const fullUrl = getFullResUrl(img);
      if (fullUrl && !fullUrl.startsWith('data:')) {
        const token = accessToken || await getAccessToken();
        chrome.runtime.sendMessage({
          type: 'START_BULK_DOWNLOAD',
          items: [{ url: fullUrl, domIndex: index }],
          token: token
        });
      }
    }, true);
    ov.appendChild(dlBtn);

    // Click handler
    ov.addEventListener('click', (e) => {
      // If selection mode is not active, let the click pass through
      if (!selectionMode) return;

      // If they clicked the single download button, let it be handled there
      if (e.target.closest('.' + P + '-single-dl')) return;

      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (!dlState.isDownloading && !dlState.isCompleted) {
        onImageClick(index);
      }
    }, true);

    // Also block mousedown/mouseup to prevent the page from navigating
    ov.addEventListener('mousedown', (e) => {
      if (selectionMode) {
        e.stopPropagation();
      }
    }, true);
    ov.addEventListener('mouseup', (e) => {
      if (selectionMode) {
        e.stopPropagation();
      }
    }, true);

    container.appendChild(ov);
    overlayMap.set(img, ov);
  }

  function removeAllOverlays() {
    overlayMap.forEach(ov => ov.remove());
    overlayMap.clear();
  }

  // ===== Selection logic =====

  function onImageClick(index) {
    if (firstIndex === -1) {
      // First click → set Start
      firstIndex = index;
    } else if (secondIndex === -1) {
      if (index === firstIndex) {
        // Clicked same → deselect
        firstIndex = -1;
      } else {
        // Second click → set End
        secondIndex = index;
      }
    } else {
      // Both already set → reset, new Start
      firstIndex = index;
      secondIndex = -1;
    }

    refreshVisuals();
    broadcastState();
    updateWidgetUI();
  }

  function getRange() {
    if (firstIndex === -1) return { start: -1, end: -1, count: 0 };

    if (secondIndex === -1) {
      // Only Start selected → download from the top (index 0) down to Start
      // because newest images are at the top and the user picks Start
      // somewhere below, meaning "everything above this"
      return {
        start: 0,
        end: firstIndex,
        count: firstIndex + 1
      };
    }

    const lo = Math.min(firstIndex, secondIndex);
    const hi = Math.max(firstIndex, secondIndex);
    return { start: lo, end: hi, count: hi - lo + 1 };
  }

  function refreshVisuals() {
    const range = getRange();

    overlayMap.forEach((ov) => {
      const idx = parseInt(ov.dataset.idx, 10);
      const badge = ov.querySelector('.' + P + '-bg');

      // Remove all state classes
      ov.classList.remove(P + '-start', P + '-end', P + '-range');
      // Remove label if any
      const oldLabel = ov.querySelector('.' + P + '-label');
      if (oldLabel) oldLabel.remove();

      if (firstIndex !== -1 && secondIndex === -1) {
        // Only one clicked -> it is START
        if (idx === firstIndex) {
          ov.classList.add(P + '-start');
          badge.textContent = 'S';
          appendLabel(ov, 'START');
        } else if (idx >= range.start && idx <= range.end) {
          ov.classList.add(P + '-range');
          badge.textContent = '✓';
        } else {
          badge.textContent = '';
        }
      } else if (firstIndex !== -1 && secondIndex !== -1) {
        // Both clicked -> larger index is START, smaller index is END
        const startIdx = Math.max(firstIndex, secondIndex);
        const endIdx = Math.min(firstIndex, secondIndex);

        if (idx === startIdx) {
          ov.classList.add(P + '-start');
          badge.textContent = 'S';
          appendLabel(ov, 'START');
        } else if (idx === endIdx) {
          ov.classList.add(P + '-end');
          badge.textContent = 'E';
          appendLabel(ov, 'END');
        } else if (idx > endIdx && idx < startIdx) {
          ov.classList.add(P + '-range');
          badge.textContent = '✓';
        } else {
          badge.textContent = '';
        }
      } else {
        badge.textContent = '';
      }
    });
  }

  function appendLabel(ov, text) {
    const label = document.createElement('div');
    label.className = P + '-label';
    label.textContent = text;
    ov.appendChild(label);
  }

  // ===== State helpers =====

  function getState() {
    const total = selectionMode ? galleryImages.length : findGalleryImages().length;
    const range = getRange();
    return {
      selectionMode,
      totalImages: total,
      selectedCount: range.count,
      firstIndex,
      secondIndex
    };
  }

  function broadcastState() {
    chrome.runtime.sendMessage({
      type: 'STATE_UPDATED',
      state: getState()
    }).catch(() => {}); // popup might be closed
  }

  // ===== Enter / Exit selection =====

  function enterSelection() {
    selectionMode = true;
    firstIndex = -1;
    secondIndex = -1;

    // Add selecting class to all overlays to activate range selection cursor and events
    overlayMap.forEach(ov => ov.classList.add('cgpt-selecting'));

    // Fetch high-resolution image mappings in background
    getAccessToken().then(token => {
      if (token) {
        fetchRecentImages(token);
      }
    });

    return getState();
  }

  function exitSelection() {
    selectionMode = false;
    firstIndex = -1;
    secondIndex = -1;

    // Reset overlay class names to base class, hiding selection badges
    overlayMap.forEach(ov => {
      ov.className = P + '-ov';
      const badge = ov.querySelector('.' + P + '-bg');
      if (badge) badge.textContent = '';
      ov.querySelector('.' + P + '-label')?.remove();
    });

    return getState();
  }

  // ===== Get URLs of selected images =====

  /**
   * Extract the full-resolution URL from an <img> element.
   * ChatGPT uses Next.js Image optimisation which serves thumbnails like:
   *   /_next/image?url=%2Fbackend-api%2Festuary%2Fcontent%3Fid%3D...&w=384&q=75
   * We need to unwrap that to the original estuary URL.
   */
  function getFullResUrl(img) {
    let url = img.src || img.currentSrc || '';
    let finalUrl = '';

    // --- Try API High-Res Cache Map first ---
    let fileId = getFileId(url);
    if (!fileId) {
      const srcset = img.getAttribute('srcset');
      if (srcset) {
        const best = pickBestFromSrcset(srcset);
        if (best) fileId = getFileId(best);
      }
    }
    if (!fileId) {
      const link = img.closest('a[href]');
      if (link) fileId = getFileId(link.href);
    }

    if (fileId && hiResUrlMap.has(fileId)) {
      finalUrl = hiResUrlMap.get(fileId);
    } else {
      // --- Strategy 1: Unwrap Next.js /_next/image proxy ---
      if (url.includes('/_next/image')) {
        try {
          const parsed = new URL(url, window.location.origin);
          const original = parsed.searchParams.get('url');
          if (original) {
            // original may be relative (e.g. /backend-api/...) or absolute
            url = original.startsWith('http')
              ? original
              : new URL(original, parsed.origin).href;
          }
        } catch (e) { /* keep url as-is */ }
      }

      // --- Strategy 2: Check srcset for the highest resolution ---
      const srcset = img.getAttribute('srcset');
      if (srcset) {
        const best = pickBestFromSrcset(srcset);
        if (best) {
          // Also unwrap if the srcset entry is a /_next/image URL
          if (best.includes('/_next/image')) {
            try {
              const p = new URL(best, window.location.origin);
              const o = p.searchParams.get('url');
              if (o) {
                finalUrl = o.startsWith('http') ? o : new URL(o, p.origin).href;
              }
            } catch {}
          }
          if (!finalUrl) {
            finalUrl = best.startsWith('http') ? best : new URL(best, window.location.origin).href;
          }
        }
      }

      if (!finalUrl) {
        // --- Strategy 3: Data attributes ---
        for (const attr of ['data-src', 'data-full-src', 'data-original']) {
          const val = img.getAttribute(attr);
          if (val && !val.startsWith('data:') && val.length > 10) {
            finalUrl = val;
            break;
          }
        }
      }

      if (!finalUrl) {
        // --- Strategy 4: Parent <a> link ---
        const link = img.closest('a[href]');
        if (link) {
          const href = link.href;
          if (href.includes('estuary') || href.includes('oaiusercontent')) {
            finalUrl = href;
          }
        }
      }

      if (!finalUrl) {
        finalUrl = url;
      }
    }

    if (finalUrl && !finalUrl.startsWith('http') && !finalUrl.startsWith('data:')) {
      finalUrl = new URL(finalUrl, window.location.origin).href;
    }

    return finalUrl;
  }

  /** Parse a srcset string and return the URL with the largest width/density. */
  function pickBestFromSrcset(srcset) {
    let best = null;
    let bestSize = 0;
    srcset.split(',').forEach(entry => {
      const parts = entry.trim().split(/\s+/);
      if (parts.length < 1) return;
      const entryUrl = parts[0];
      const descriptor = parts[1] || '1x';
      let size = 1;
      if (descriptor.endsWith('w')) size = parseInt(descriptor, 10) || 0;
      else if (descriptor.endsWith('x')) size = (parseFloat(descriptor) || 1) * 10000;
      if (size > bestSize) { bestSize = size; best = entryUrl; }
    });
    return best;
  }

  function getSelectedItems() {
    if (firstIndex === -1) return [];

    const startLoopIndex = (secondIndex === -1) ? firstIndex : Math.max(firstIndex, secondIndex);
    const endLoopIndex = (secondIndex === -1) ? 0 : Math.min(firstIndex, secondIndex);

    const items = [];
    for (let i = startLoopIndex; i >= endLoopIndex; i--) {
      const img = galleryImages[i];
      if (!img) continue;
      const fullUrl = getFullResUrl(img);
      if (fullUrl && !fullUrl.startsWith('data:')) {
        items.push({
          url: fullUrl,
          domIndex: i
        });
      }
    }
    return items;
  }

  function getSelectedUrls() {
    return getSelectedItems().map(item => item.url);
  }

  // ===== Mutation Observer =====
  // Re-scan for new images when the page lazy-loads more content.

  function startObserver() {
    if (observer) return;
    let debounce = null;

    observer = new MutationObserver(() => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        const current = findGalleryImages();
        
        // Detailed check: count, elements, and src URL matches
        let hasChanged = current.length !== galleryImages.length;
        if (!hasChanged) {
          for (let i = 0; i < current.length; i++) {
            if (current[i] !== galleryImages[i] || current[i].src !== galleryImages[i].src) {
              hasChanged = true;
              break;
            }
          }
        }

        if (hasChanged) {
          galleryImages = current;
          removeAllOverlays();
          galleryImages.forEach((img, i) => addOverlay(img, i));
          refreshVisuals();
          broadcastState();
          updateWidgetUI();

          // Refresh high-res url mappings when new images appear
          if (accessToken) {
            fetchRecentImages(accessToken, 2);
          }
        }
      }, 300);
    });

    observer.observe(document.body, { childList: true, subtree: true });
  }

  function stopObserver() {
    if (observer) { observer.disconnect(); observer = null; }
  }

  // ===== Helper functions for High-Resolution URL Mapping =====
  function getFileId(url) {
    if (!url) return '';
    try {
      const parsed = new URL(url, window.location.origin);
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

  function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
  }

  function checkAlreadyDownloaded(items) {
    return new Promise((resolve) => {
      chrome.storage.local.get(['downloaded_images'], (result) => {
        const history = result.downloaded_images || {};
        const duplicates = items.filter(item => {
          const fileId = getFileId(item.url);
          return fileId && history.hasOwnProperty(fileId);
        });
        resolve(duplicates);
      });
    });
  }

  function showDuplicateConfirmModal(dupCount, totalCount) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'cgpt-modal-overlay';

      const modal = document.createElement('div');
      modal.className = 'cgpt-modal';

      modal.innerHTML = `
        <h3 class="cgpt-modal-title">Duplicate Images Detected</h3>
        <p class="cgpt-modal-text">
          <strong>${dupCount}</strong> of the <strong>${totalCount}</strong> selected images have already been downloaded previously.
        </p>
        <div class="cgpt-modal-actions">
          <button class="cgpt-w-btn cgpt-w-btn-secondary" id="cgpt-modal-skip">Skip & Download New (Leave)</button>
          <button class="cgpt-w-btn cgpt-w-btn-primary" id="cgpt-modal-all">Download All Again</button>
          <button class="cgpt-w-btn cgpt-w-btn-danger" id="cgpt-modal-cancel" style="background: rgba(239, 68, 68, 0.1) !important; color: #f87171 !important; border: 1px solid rgba(239, 68, 68, 0.2) !important;">Cancel Download</button>
        </div>
      `;

      overlay.appendChild(modal);
      document.body.appendChild(overlay);

      overlay.querySelector('#cgpt-modal-skip').onclick = () => {
        overlay.remove();
        resolve('skip');
      };

      overlay.querySelector('#cgpt-modal-all').onclick = () => {
        overlay.remove();
        resolve('all');
      };

      overlay.querySelector('#cgpt-modal-cancel').onclick = () => {
        overlay.remove();
        resolve('cancel');
      };
    });
  }

  async function getAccessToken() {
    try {
      const response = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' });
      if (!response.ok) return null;
      const session = await response.json();
      return session.accessToken || session.access_token || null;
    } catch (err) {
      console.error('[ChatGPT Bulk DL] Failed to get session token:', err);
      return null;
    }
  }

  async function resolveHighResUrls(requiredFileIds) {
    let missing = requiredFileIds.filter(id => id && !hiResUrlMap.has(id));
    if (missing.length === 0) return;

    if (hasFetchedAllHistory) return;
    if (isFetchingHistory) {
      while (isFetchingHistory) {
        await sleep(100);
      }
      return;
    }

    isFetchingHistory = true;
    try {
      const token = accessToken || await getAccessToken();
      if (!token) return;

      const limit = 100;
      while (missing.length > 0 && !hasFetchedAllHistory) {
        const url = new URL('/backend-api/my/recent/image_gen', window.location.origin);
        url.searchParams.set('limit', String(limit));
        if (lastFetchedCursor) {
          url.searchParams.set('after', lastFetchedCursor);
        }

        console.log(`[ChatGPT Bulk DL] Resolving missing URLs. Next page. Cursor: ${lastFetchedCursor || 'start'}`);
        const response = await fetch(url.href, {
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          console.error(`[ChatGPT Bulk DL] API error during resolution:`, response.status);
          break;
        }

        const data = await response.json();
        const items = data.items || [];
        if (items.length === 0) {
          hasFetchedAllHistory = true;
          break;
        }

        for (const item of items) {
          const fileId = extractFileIdFromItem(item);
          const sourceUrl = item.url || item.encodings?.source?.path || item.encodings?.source_wm?.path;
          if (fileId && sourceUrl) {
            hiResUrlMap.set(fileId, sourceUrl);
          }
        }

        lastFetchedCursor = data.cursor || '';
        if (!lastFetchedCursor) {
          hasFetchedAllHistory = true;
        }

        // Re-evaluate missing
        missing = requiredFileIds.filter(id => id && !hiResUrlMap.has(id));

        await sleep(150);
      }
    } catch (err) {
      console.error('[ChatGPT Bulk DL] Error during resolution:', err);
    } finally {
      isFetchingHistory = false;
    }
  }

  async function fetchRecentImages(token, maxPages = 8) {
    if (hasFetchedAllHistory) return;
    if (isFetchingHistory) return;

    isFetchingHistory = true;
    try {
      const limit = 100;
      for (let page = 0; page < maxPages; page++) {
        const url = new URL('/backend-api/my/recent/image_gen', window.location.origin);
        url.searchParams.set('limit', String(limit));
        if (lastFetchedCursor) {
          url.searchParams.set('after', lastFetchedCursor);
        }

        const response = await fetch(url.href, {
          credentials: 'include',
          cache: 'no-store',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          console.error(`[ChatGPT Bulk DL] Failed to fetch page ${page}:`, response.status);
          break;
        }

        const data = await response.json();
        const items = data.items || [];
        if (items.length === 0) {
          hasFetchedAllHistory = true;
          break;
        }

        for (const item of items) {
          const fileId = extractFileIdFromItem(item);
          const sourceUrl = item.url || item.encodings?.source?.path || item.encodings?.source_wm?.path;
          if (fileId && sourceUrl) {
            hiResUrlMap.set(fileId, sourceUrl);
          }
        }

        lastFetchedCursor = data.cursor || '';
        if (!lastFetchedCursor) {
          hasFetchedAllHistory = true;
          break;
        }
        
        await sleep(150);
      }
    } catch (err) {
      console.error('[ChatGPT Bulk DL] Error fetching recent images:', err);
    } finally {
      isFetchingHistory = false;
    }
  }

  function extractFileIdFromItem(item) {
    if (!item) return '';
    const ap = item.asset_pointer || item.assetPointer || '';
    let match = ap.match(/file_[a-zA-Z0-9]+/);
    if (match) return match[0];
    
    const url = item.url || '';
    match = url.match(/file_[a-zA-Z0-9]+/);
    if (match) return match[0];
    
    const thumb = item.thumbnail || item.encodings?.thumbnail?.path || '';
    match = thumb.match(/file_[a-zA-Z0-9]+/);
    if (match) return match[0];
    
    return '';
  }

  // ===== Widget and Cover Overlay logic =====

  function createWidget() {
    if (widgetEl) return;
    if (!window.location.href.includes('chatgpt.com/images')) return;

    injectStyles();

    // Start finding images and attaching overlays immediately
    galleryImages = findGalleryImages();
    galleryImages.forEach((img, i) => addOverlay(img, i));
    startObserver();

    widgetEl = document.createElement('div');
    widgetEl.className = 'cgpt-widget';
    widgetEl.innerHTML = `
      <div class="cgpt-widget-header">
        <span class="cgpt-widget-title">Bulk Downloader</span>
        <span class="cgpt-widget-status" id="cgpt-w-status">Ready</span>
      </div>
      <div class="cgpt-widget-body" id="cgpt-w-body"></div>
      <div class="cgpt-widget-progress" id="cgpt-w-progress" style="display: none;">
        <div class="cgpt-w-progress-info">
          <span id="cgpt-w-progress-label">Downloading...</span>
          <span id="cgpt-w-progress-count">0 / 0</span>
        </div>
        <div class="cgpt-w-progress-track">
          <div class="cgpt-w-progress-fill" id="cgpt-w-progress-fill"></div>
        </div>
      </div>
    `;

    document.body.appendChild(widgetEl);
    updateWidgetUI();

    // Query active download state from background on load
    chrome.runtime.sendMessage({ type: 'GET_DOWNLOAD_STATE' }, (state) => {
      if (state) {
        if (state.isDownloading) {
          dlState.isDownloading = true;
          dlState.isCompleted = false;
          dlState.completed = state.completed;
          dlState.total = state.total;
          dlState.failed = state.items ? state.items.filter(item => item.status === 'failed').length : 0;
          
          selectionMode = true;
          // Apply cgpt-selecting class to all overlays
          overlayMap.forEach(ov => ov.classList.add('cgpt-selecting'));
          createCovers(state.items);
          updateImageCovers(state.items);
          updateWidgetUI();
        } else if (state.justFinished) {
          dlState.isDownloading = false;
          dlState.isCompleted = true;
          dlState.completed = state.total;
          dlState.total = state.total;
          dlState.failed = state.items ? state.items.filter(item => item.status === 'failed').length : 0;
          
          selectionMode = true;
          // Apply cgpt-selecting class to all overlays
          overlayMap.forEach(ov => ov.classList.add('cgpt-selecting'));
          createCovers(state.items);
          updateImageCovers(state.items);
          updateWidgetUI();
        }
      }
    });

    // Fetch high-resolution image mappings in background on load
    getAccessToken().then(token => {
      if (token) {
        accessToken = token;
        fetchRecentImages(accessToken);
      }
    });
  }

  function updateWidgetUI() {
    if (!widgetEl) return;

    const bodyEl = document.getElementById('cgpt-w-body');
    const statusEl = document.getElementById('cgpt-w-status');
    const progressEl = document.getElementById('cgpt-w-progress');

    if (!bodyEl || !statusEl || !progressEl) return;

    bodyEl.innerHTML = '';

    widgetEl.classList.remove('cgpt-widget-minimal');
    statusEl.parentElement.style.display = 'flex';

    if (dlState.isDownloading) {
      statusEl.textContent = 'Downloading';
      statusEl.style.background = 'rgba(59, 130, 246, 0.2)';
      statusEl.style.color = '#60a5fa';

      progressEl.classList.add('cgpt-visible');

      const stopBtn = document.createElement('button');
      stopBtn.className = 'cgpt-w-btn cgpt-w-btn-danger';
      stopBtn.innerHTML = `
        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor">
          <rect x="2" y="2" width="12" height="12" rx="2"/>
        </svg>
        Cancel
      `;
      stopBtn.onclick = () => {
        chrome.runtime.sendMessage({ type: 'STOP_BULK_DOWNLOAD' });
      };
      bodyEl.appendChild(stopBtn);

      updateWidgetProgress();
    } else if (dlState.isCompleted) {
      if (dlState.failed > 0) {
        statusEl.textContent = `${dlState.failed} Failed`;
        statusEl.style.background = 'rgba(239, 68, 68, 0.2)'; // red
        statusEl.style.color = '#f87171';

        progressEl.classList.remove('cgpt-visible');

        const row = document.createElement('div');
        row.className = 'cgpt-widget-body-row';

        const retryBtn = document.createElement('button');
        retryBtn.className = 'cgpt-w-btn';
        retryBtn.style.background = 'linear-gradient(135deg, #f59e0b, #d97706)'; // amber gradient
        retryBtn.style.color = 'white';
        retryBtn.style.flex = '1';
        retryBtn.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 4px;">
            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/>
          </svg>
          Retry ${dlState.failed}
        `;
        retryBtn.onclick = () => {
          chrome.runtime.sendMessage({ type: 'RETRY_FAILED_DOWNLOADS' });
          dlState.isDownloading = true;
          dlState.isCompleted = false;
          updateWidgetUI();
        };

        const doneBtn = document.createElement('button');
        doneBtn.className = 'cgpt-w-btn cgpt-w-btn-secondary cgpt-w-btn-compact-cancel';
        doneBtn.textContent = 'Done';
        doneBtn.onclick = onDoneClicked;

        row.appendChild(retryBtn);
        row.appendChild(doneBtn);
        bodyEl.appendChild(row);
      } else {
        statusEl.textContent = 'Done';
        statusEl.style.background = 'rgba(16, 185, 129, 0.2)';
        statusEl.style.color = '#34d399';

        progressEl.classList.remove('cgpt-visible');

        const doneBtn = document.createElement('button');
        doneBtn.className = 'cgpt-w-btn cgpt-w-btn-success';
        doneBtn.innerHTML = `
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12"></polyline>
          </svg>
          Done
        `;
        doneBtn.onclick = onDoneClicked;
        bodyEl.appendChild(doneBtn);
      }
    } else if (selectionMode) {
      statusEl.textContent = 'Selecting';
      statusEl.style.background = 'rgba(139, 92, 246, 0.2)';
      statusEl.style.color = '#c084fc';
      progressEl.classList.remove('cgpt-visible');

      const range = getRange();
      if (range.count > 0) {
        const row = document.createElement('div');
        row.className = 'cgpt-widget-body-row';

        const dlBtn = document.createElement('button');
        dlBtn.className = 'cgpt-w-btn cgpt-w-btn-success';
        dlBtn.innerHTML = `Download ${range.count}`;
        dlBtn.onclick = startBulkDownload;

        const clearBtn = document.createElement('button');
        clearBtn.className = 'cgpt-w-btn cgpt-w-btn-secondary cgpt-w-btn-compact-cancel';
        clearBtn.textContent = 'Clear';
        clearBtn.onclick = () => {
          firstIndex = -1;
          secondIndex = -1;
          refreshVisuals();
          broadcastState();
          updateWidgetUI();
        };

        row.appendChild(dlBtn);
        row.appendChild(clearBtn);
        bodyEl.appendChild(row);
      } else {
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'cgpt-w-btn cgpt-w-btn-secondary';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.onclick = () => {
          exitSelection();
          broadcastState();
          updateWidgetUI();
        };
        bodyEl.appendChild(cancelBtn);
      }
    } else {
      statusEl.textContent = 'Ready';
      statusEl.style.background = 'rgba(16, 185, 129, 0.2)';
      statusEl.style.color = '#34d399';
      progressEl.classList.remove('cgpt-visible');

      const selectBtn = document.createElement('button');
      selectBtn.className = 'cgpt-w-btn cgpt-w-btn-primary';
      selectBtn.style.width = '100%';
      selectBtn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="2" y="2" width="14" height="14" rx="2" ry="2"/>
          <path d="M9 5v8M5 9h8"/>
        </svg>
        Select Images
      `;
      selectBtn.onclick = () => {
        enterSelection();
        broadcastState();
        updateWidgetUI();
      };
      bodyEl.appendChild(selectBtn);
    }
  }

  function onDoneClicked() {
    dlState.isCompleted = false;
    exitSelection();
    clearCovers();
    updateWidgetUI();
    broadcastState();
    chrome.runtime.sendMessage({ type: 'CLEAR_FINISHED' });
  }

  function updateWidgetProgress() {
    const fillEl = document.getElementById('cgpt-w-progress-fill');
    const labelEl = document.getElementById('cgpt-w-progress-label');
    const countEl = document.getElementById('cgpt-w-progress-count');

    if (fillEl && labelEl && countEl) {
      countEl.textContent = `${dlState.completed} / ${dlState.total}`;
      const pct = dlState.total > 0 ? (dlState.completed / dlState.total) * 100 : 0;
      fillEl.style.width = `${pct}%`;
      labelEl.textContent = pct === 100 ? 'Complete!' : 'Downloading...';
    }
  }

  function updateWidgetStatusText(text) {
    if (!widgetEl) return;
    const statusEl = document.getElementById('cgpt-w-status');
    if (statusEl) {
      statusEl.textContent = text;
      statusEl.style.background = 'rgba(251, 191, 36, 0.2)'; // amber/yellow
      statusEl.style.color = '#fbbf24';
    }
  }

  async function startBulkDownload() {
    let selectedItems = getSelectedItems();
    if (selectedItems.length === 0) return;

    updateWidgetStatusText('Resolving...');

    const fileIds = selectedItems.map(item => getFileId(item.url)).filter(id => id);
    if (fileIds.length > 0) {
      await resolveHighResUrls(fileIds);
    }

    selectedItems = getSelectedItems();
    updateWidgetUI();

    const duplicates = await checkAlreadyDownloaded(selectedItems);
    if (duplicates.length > 0) {
      const choice = await showDuplicateConfirmModal(duplicates.length, selectedItems.length);
      if (choice === 'cancel') {
        updateWidgetUI();
        return;
      } else if (choice === 'skip') {
        const dupIds = new Set(duplicates.map(d => getFileId(d.url)));
        selectedItems = selectedItems.filter(item => !dupIds.has(getFileId(item.url)));
        if (selectedItems.length === 0) {
          alert('All selected images were already downloaded and skipped.');
          updateWidgetUI();
          return;
        }
      }
    }

    const token = accessToken || await getAccessToken();

    chrome.runtime.sendMessage({
      type: 'START_BULK_DOWNLOAD',
      items: selectedItems,
      token: token
    });

    dlState.isDownloading = true;
    dlState.completed = 0;
    dlState.total = selectedItems.length;
    dlState.failed = 0;

    updateWidgetUI();
    createCovers(selectedItems);
  }

  function createCovers(selectedItems) {
    selectedItems.forEach(item => {
      const idx = item.domIndex !== undefined ? item.domIndex : item.index;
      if (idx === -1) return;
      const img = galleryImages[idx];
      if (!img) return;
      const ov = overlayMap.get(img);
      if (!ov) return;

      let cover = coverMap.get(idx);
      if (!cover) {
        cover = ov.querySelector('.cgpt-bdl-cover');
        if (!cover) {
          cover = document.createElement('div');
          cover.className = 'cgpt-bdl-cover cgpt-bdl-cover-queued';
          cover.dataset.status = 'queued';
          cover.innerHTML = `<span class="cgpt-bdl-cover-text">Queued</span>`;
          ov.appendChild(cover);
        }
        coverMap.set(idx, cover);
      }
    });
  }

  function updateImageCovers(items) {
    if (!items || items.length === 0) return;

    items.forEach(item => {
      if (item.domIndex === -1) return;
      const img = galleryImages[item.domIndex];
      if (!img) return;
      const ov = overlayMap.get(img);
      if (!ov) return;

      let cover = coverMap.get(item.domIndex);
      if (!cover) {
        cover = ov.querySelector('.cgpt-bdl-cover');
        if (!cover) {
          cover = document.createElement('div');
          cover.className = 'cgpt-bdl-cover';
          ov.appendChild(cover);
        }
        coverMap.set(item.domIndex, cover);
      }

      if (cover.dataset.status === item.status) return; // Skip DOM update if status is unchanged
      cover.dataset.status = item.status;

      cover.className = 'cgpt-bdl-cover';

      if (item.status === 'queued') {
        cover.classList.add('cgpt-bdl-cover-queued');
        cover.innerHTML = `<span class="cgpt-bdl-cover-text">Queued</span>`;
      } else if (item.status === 'downloading') {
        cover.classList.add('cgpt-bdl-cover-downloading');
        cover.innerHTML = `
          <div class="cgpt-spinner"></div>
          <span class="cgpt-bdl-cover-text">Downloading</span>
        `;
      } else if (item.status === 'completed') {
        cover.classList.add('cgpt-bdl-cover-completed');
        cover.innerHTML = `<span class="cgpt-bdl-cover-text">✓ Saved</span>`;
      } else if (item.status === 'failed') {
        cover.classList.add('cgpt-bdl-cover-failed');
        cover.innerHTML = `<span class="cgpt-bdl-cover-text">✗ Failed</span>`;
      }
    });
  }

  function clearCovers() {
    overlayMap.forEach(ov => {
      ov.querySelector('.cgpt-bdl-cover')?.remove();
    });
    coverMap.clear();
  }

  async function resolveSelectedItemsAndSendResponse(sendResponse) {
    try {
      let items = getSelectedItems();
      const fileIds = items.map(item => getFileId(item.url)).filter(id => id);

      if (fileIds.length > 0) {
        updateWidgetStatusText('Resolving...');
        await resolveHighResUrls(fileIds);
      }

      items = getSelectedItems();
      updateWidgetUI();

      const duplicates = await checkAlreadyDownloaded(items);
      if (duplicates.length > 0) {
        const choice = await showDuplicateConfirmModal(duplicates.length, items.length);
        if (choice === 'cancel') {
          sendResponse({ cancelled: true });
          updateWidgetUI();
          return;
        } else if (choice === 'skip') {
          const dupIds = new Set(duplicates.map(d => getFileId(d.url)));
          items = items.filter(item => !dupIds.has(getFileId(item.url)));
          if (items.length === 0) {
            alert('All selected images were already downloaded and skipped.');
            sendResponse({ cancelled: true });
            updateWidgetUI();
            return;
          }
        }
      }

      const token = accessToken || await getAccessToken();

      sendResponse({
        urls: items.map(item => item.url),
        items: items,
        token: token
      });
    } catch (err) {
      console.error('[content] resolve error', err);
      sendResponse({ error: err.message });
    }
  }

  // ===== Message handler =====

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    try {
      switch (msg.type) {
        case 'GET_STATE':
          sendResponse(getState());
          break;
        case 'ENTER_SELECTION':
          sendResponse(enterSelection());
          updateWidgetUI();
          break;
        case 'EXIT_SELECTION':
          dlState.isCompleted = false;
          dlState.isDownloading = false;
          sendResponse(exitSelection());
          clearCovers();
          updateWidgetUI();
          break;
        case 'GET_SELECTED_URLS':
          resolveSelectedItemsAndSendResponse(sendResponse);
          break;
        case 'DOWNLOAD_PROGRESS':
          if (!msg.isDownloading) break;
          dlState.isDownloading = true;
          dlState.isCompleted = false;
          dlState.completed = msg.completed;
          dlState.total = msg.total;
          dlState.failed = msg.items ? msg.items.filter(item => item.status === 'failed').length : 0;
          updateWidgetUI();
          updateImageCovers(msg.items);
          break;
        case 'DOWNLOAD_COMPLETE':
          dlState.isDownloading = false;
          dlState.isCompleted = true;
          dlState.completed = msg.total;
          dlState.total = msg.total;
          dlState.failed = msg.items ? msg.items.filter(item => item.status === 'failed').length : 0;
          updateWidgetUI();
          if (msg.items) updateImageCovers(msg.items);
          break;
        case 'DOWNLOAD_STOPPED':
          dlState.isDownloading = false;
          dlState.isCompleted = false;
          exitSelection();
          clearCovers();
          updateWidgetUI();
          broadcastState();
          break;
        case 'DOWNLOAD_CLEARED':
          dlState.isDownloading = false;
          dlState.isCompleted = false;
          exitSelection();
          clearCovers();
          updateWidgetUI();
          broadcastState();
          break;
        default:
          sendResponse(null);
      }
    } catch (err) {
      console.error('[content] message error', err);
      sendResponse({ error: err.message });
    }
    return true; // keep async channel open
  });

  // Let background know the content script is alive
  console.log('[ChatGPT Bulk DL] Content script loaded on', location.href);

  function checkUrlAndManageWidget() {
    const isImagesPage = window.location.href.includes('chatgpt.com/images');
    if (isImagesPage) {
      if (!widgetEl) {
        createWidget();
      } else {
        updateWidgetUI();
      }
    } else {
      if (widgetEl) {
        widgetEl.remove();
        widgetEl = null;
      }
    }
  }

  // Run initial check immediately on load
  checkUrlAndManageWidget();

  // Periodic SPA URL check to create/update or destroy the widget
  setInterval(checkUrlAndManageWidget, 1000);
})();
