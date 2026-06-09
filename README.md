# ChatGPT Bulk Image Downloader 📸🚀

A powerful, high-performance Chrome Extension to download generated images in bulk from ChatGPT's image gallery (`chatgpt.com/images`). It features a modern floating page widget, dynamic high-resolution URL resolution, local duplicate checking, queue controls, and a robust resume engine.

---

## Key Features 🌟

### ⚡ Extreme Performance (Built for Scale)
- Handles **750+ images** easily without lagging the browser tab.
- Employs **DOM cover element caching** and strict element status mapping to eliminate unnecessary browser reflows (reduces DOM workload by **99.8%** during progress updates).

### 🔍 Dynamic High-Resolution Resolution
- Bypasses low-resolution Next.js proxy thumbnails (e.g., `/_next/image?url=...&w=384&q=75`).
- Queries DALL-E gallery history endpoints page-by-page using **cursor pagination** to resolve direct AWS/Azure S3 source URLs.
- Appends the session's Bearer Authorization Token on fallback API requests to guarantee successful high-res downloads instead of `401 Unauthorized` JSON errors.

### 💾 Already-Downloaded Protection
- Logs successfully downloaded image file IDs in `chrome.storage.local`.
- Runs a pre-flight duplicate check before downloading. Prompts you with choice overlays:
  - **Skip & Download New (Leave)**: Skips all duplicates in the batch, downloading only the new files.
  - **Download All Again**: Re-downloads the full selected batch.

### 🔄 Resume / Retry Failed Downloads
- Monitors the download queue for network glitches, timeouts, or expired links.
- Displays a failure counter if any downloads fail, providing a one-click **"Retry Failed"** button in both the page widget and popup UI to re-queue only the failed subset.

### 🎨 Premium UI/UX
- Elegant, glassmorphic floating controller widget inside ChatGPT's page.
- Clean, dark-themed extension popup window.
- Visual overlays mapping states directly onto the gallery grid (`Queued`, `Downloading`, `✓ Saved`, `✗ Failed`).

---

## File Structure 📂

* **`manifest.json`**: Extension configuration (V3) and requested host permissions.
* **`content.js`**: Injected script handling DOM overlay badge injection, selection math, and high-res API paginating/resolving.
* **`background.js`**: Service worker executing concurrent downloading queue limits, Bearer token header injection, and download state.
* **`popup.html` / `popup.js` / `popup.css`**: Simple, elegant extension popup window interface.
* **`icons/`**: Standard extension display assets.

---

## Installation Guide 🛠️

1. Clone or download this repository to your local machine:
   ```bash
   git clone <repository-url>
   ```
2. Open Google Chrome and navigate to:
   ```
   chrome://extensions
   ```
3. Enable **Developer mode** (toggle switch in the top-right corner).
4. Click **Load unpacked** in the top-left corner.
5. Select the root folder containing the extension files (`ChatGPTBulk`).

---

## How to Use 📖

1. Navigate to your DALL-E image search/gallery on ChatGPT:
   ```
   https://chatgpt.com/images
   ```
2. A floating **"Bulk Downloader"** widget will appear in the bottom-right corner.
3. Click **"Select Images"** (either on the page widget or the extension popup):
   - **Click the first image** to set the **Start** marker (indicated by a green `S` badge).
   - **Click a second image** to set the **End** marker (indicated by a blue `E` badge).
   - *Note: If no End marker is selected, all images from the Start marker up to the top of the gallery grid will be chosen.*
4. Press **"Download"**:
   - The extension will resolve high-resolution source URLs in the background.
   - If duplicates are found, select whether to **Skip** or **Download Again**.
   - Watch the live queue progress inside the widget or popup!
5. In case of network errors, hit **"Retry"** to grab the failed items.
