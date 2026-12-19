import {
  ASPECT_RESOLUTIONS,
  CAPCUT_PRESETS,
  DEFAULT_STYLE,
  SAMPLE_SUBTITLES,
  countWords,
  formatBytes,
  formatDisplayTime,
  formatThaiDateTime,
  generateASS,
  generateSRT,
  hexToRgba,
  parseTimeInput,
  rebalanceSubtitles,
} from "./subtitle-utils.js";

// ===========================
// Application State
// ===========================
const state = {
  projectId: null,
  fileName: "",
  fileSize: 0,
  mediaType: "audio",
  mediaFile: "",
  mediaUrl: "",
  localFile: null,
  localObjectUrl: "",
  language: "auto",
  maxWordsPerLine: 4,
  subtitles: [],
  style: { ...DEFAULT_STYLE },
  activeCueIndex: 0,
  isSaved: false,
  isDirty: false,
  isTranscribing: false,
  searchQuery: "",

  // Synced server state
  projects: [],
  latestDownload: null,
  storageBytes: 0,
  hasApiKey: false,
  apiKeyMasked: "",
  defaultModel: "gemini-4-hydrogen",
  lanUrl: window.location.origin,

  // Playback simulation for sample/no-media mode
  simPlaying: false,
  simTime: 0,
  simTimer: null,
};

// ===========================
// DOM References
// ===========================
const el = {
  // Header & modals
  apiKeyDot: document.getElementById("api-key-dot"),
  apiKeyLabel: document.getElementById("api-key-label"),
  btnOpenSettings: document.getElementById("btn-open-settings"),
  btnOpenLan: document.getElementById("btn-open-lan"),
  modalSettings: document.getElementById("modal-settings"),
  inputApiKey: document.getElementById("input-api-key"),
  apiKeyCurrentHint: document.getElementById("api-key-current-hint"),
  inputDefaultModel: document.getElementById("input-default-model"),
  btnCloseSettings: document.getElementById("btn-close-settings"),
  btnSaveSettings: document.getElementById("btn-save-settings"),
  modalLan: document.getElementById("modal-lan"),
  lanUrlText: document.getElementById("lan-url-text"),
  btnCopyLan: document.getElementById("btn-copy-lan"),
  btnCloseLan: document.getElementById("btn-close-lan"),

  // Section 1: Upload
  fileInput: document.getElementById("file-input"),
  dropzone: document.getElementById("upload-dropzone"),
  btnBrowseFile: document.getElementById("btn-browse-file"),
  btnLoadSample: document.getElementById("btn-load-sample"),
  selectedFileBar: document.getElementById("selected-file-bar"),
  selectedFileExt: document.getElementById("selected-file-ext"),
  selectedFileName: document.getElementById("selected-file-name"),
  selectedFileSize: document.getElementById("selected-file-size"),
  languageSelect: document.getElementById("language-select"),
  modelSelect: document.getElementById("model-select"),
  btnGenerateSub: document.getElementById("btn-generate-sub"),
  transcribeProgress: document.getElementById("transcribe-progress"),
  transcribeStatusText: document.getElementById("transcribe-status-text"),
  transcribePercent: document.getElementById("transcribe-percent"),
  transcribeBarFill: document.getElementById("transcribe-bar-fill"),
  transcribeDetailText: document.getElementById("transcribe-detail-text"),
  transcribeElapsed: document.getElementById("transcribe-elapsed"),

  // Section 2: Editor
  cueCountBadge: document.getElementById("cue-count-badge"),
  btnAddCue: document.getElementById("btn-add-cue"),
  wordsPerLineSelect: document.getElementById("words-per-line-select"),
  btnRebalance: document.getElementById("btn-rebalance"),
  searchCues: document.getElementById("search-cues"),
  subtitleList: document.getElementById("subtitle-list"),

  // Section 3: Preview & Customization
  videoFrameBox: document.getElementById("video-frame-box"),
  ratioWatermark: document.getElementById("ratio-watermark"),
  previewVideo: document.getElementById("preview-video"),
  previewAudio: document.getElementById("preview-audio"),
  previewAudioBackdrop: document.getElementById("preview-audio-backdrop"),
  waveBars: document.getElementById("wave-bars"),
  previewStageLabel: document.getElementById("preview-stage-label"),
  subtitleOverlayLayer: document.getElementById("subtitle-overlay-layer"),
  subtitlePreviewText: document.getElementById("subtitle-preview-text"),
  btnPlayToggle: document.getElementById("btn-play-toggle"),
  playbackScrubber: document.getElementById("playback-scrubber"),
  playbackTime: document.getElementById("playback-time"),
  positionSelect: document.getElementById("position-select"),
  aspectLabelTag: document.getElementById("aspect-label-tag"),
  ratioGrid: document.getElementById("ratio-grid"),
  fontFamilySelect: document.getElementById("font-family-select"),
  fontSizeSlider: document.getElementById("font-size-slider"),
  fontSizeNumber: document.getElementById("font-size-number"),
  fontSizeVal: document.getElementById("font-size-val"),

  // Style toggles & inputs
  cardColor: document.getElementById("card-color"),
  toggleColor: document.getElementById("toggle-color"),
  lblUseColor: document.getElementById("lbl-use-color"),
  bodyColor: document.getElementById("body-color"),
  inputTextColor: document.getElementById("input-text-color"),

  cardStroke: document.getElementById("card-stroke"),
  toggleStroke: document.getElementById("toggle-stroke"),
  lblUseStroke: document.getElementById("lbl-use-stroke"),
  bodyStroke: document.getElementById("body-stroke"),
  inputStrokeColor: document.getElementById("input-stroke-color"),
  inputStrokeWidth: document.getElementById("input-stroke-width"),
  strokeWidthVal: document.getElementById("stroke-width-val"),

  cardShadow: document.getElementById("card-shadow"),
  toggleShadow: document.getElementById("toggle-shadow"),
  lblUseShadow: document.getElementById("lbl-use-shadow"),
  bodyShadow: document.getElementById("body-shadow"),
  inputShadowColor: document.getElementById("input-shadow-color"),
  inputShadowBlur: document.getElementById("input-shadow-blur"),
  shadowBlurVal: document.getElementById("shadow-blur-val"),
  inputShadowOffset: document.getElementById("input-shadow-offset"),
  shadowOffsetVal: document.getElementById("shadow-offset-val"),
  inputShadowOpacity: document.getElementById("input-shadow-opacity"),
  shadowOpacityVal: document.getElementById("shadow-opacity-val"),

  cardBg: document.getElementById("card-bg"),
  toggleBg: document.getElementById("toggle-bg"),
  lblUseBg: document.getElementById("lbl-use-bg"),
  bodyBg: document.getElementById("body-bg"),
  inputBgColor: document.getElementById("input-bg-color"),
  inputBgOpacity: document.getElementById("input-bg-opacity"),
  bgOpacityVal: document.getElementById("bg-opacity-val"),
  inputBgRadius: document.getElementById("input-bg-radius"),
  bgRadiusVal: document.getElementById("bg-radius-val"),

  // Save Guard & Downloads
  saveStatusBanner: document.getElementById("save-status-banner"),
  saveStatusText: document.getElementById("save-status-text"),
  btnSaveProject: document.getElementById("btn-save-project"),
  btnDownloadSrt: document.getElementById("btn-download-srt"),
  btnDownloadAss: document.getElementById("btn-download-ass"),

  // Section 4: Latest Download & Synced History
  btnSyncNow: document.getElementById("btn-sync-now"),
  latestDlFilename: document.getElementById("latest-dl-filename"),
  latestDlMeta: document.getElementById("latest-dl-meta"),
  storageUsageText: document.getElementById("storage-usage-text"),
  btnDeleteAll: document.getElementById("btn-delete-all"),
  historyList: document.getElementById("history-list"),

  // Delete All Confirmation Modal
  modalDeleteAll: document.getElementById("modal-delete-all"),
  modalDelDesc: document.getElementById("modal-del-desc"),
  btnCancelDeleteAll: document.getElementById("btn-cancel-delete-all"),
  btnConfirmDeleteAll: document.getElementById("btn-confirm-delete-all"),

  toastContainer: document.getElementById("toast-container"),
};

// ===========================
// Utilities & Toast
// ===========================
function showToast(message, type = "info") {
  const node = document.createElement("div");
  node.className = `toast ${type}`;
  const icon = type === "success" ? "✅" : type === "error" ? "❌" : type === "warning" ? "⚠️" : "💡";
  node.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span>`;
  el.toastContainer.appendChild(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(10px)";
    node.style.transition = "all 0.25s ease";
    setTimeout(() => node.remove(), 260);
  }, 3400);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getFileExtension(name) {
  const m = String(name || "").match(/\.([a-zA-Z0-9]+)$/);
  return m ? m[1].toUpperCase() : "FILE";
}

function getActiveMediaElement() {
  if (!el.previewVideo.classList.contains("hidden") && el.previewVideo.src) {
    return el.previewVideo;
  }
  if (el.previewAudio.src) {
    return el.previewAudio;
  }
  return null;
}

function getTotalDuration() {
  const media = getActiveMediaElement();
  if (media && Number.isFinite(media.duration) && media.duration > 0) {
    return media.duration;
  }
  if (state.subtitles.length > 0) {
    return Math.max(5, ...state.subtitles.map((c) => Number(c.end) || 0));
  }
  return 15;
}

// ===========================
// Save-Before-Download Guard
// ===========================
function markDirty() {
  state.isDirty = true;
  state.isSaved = false;
  updateSaveGuardUI();
}

function updateSaveGuardUI() {
  const hasCues = state.subtitles.some((c) => String(c.text || "").trim().length > 0);
  const canDownload = state.isSaved && !state.isDirty && hasCues;

  el.btnDownloadSrt.disabled = !canDownload;
  el.btnDownloadAss.disabled = !canDownload;
  el.btnSaveProject.disabled = !hasCues;

  if (!hasCues) {
    el.saveStatusBanner.classList.remove("saved");
    el.saveStatusText.textContent = "เพิ่มหรือสร้าง Subtitle ก่อน แล้วกดบันทึกเพื่อเปิดดาวน์โหลด";
    el.btnSaveProject.textContent = "💾 บันทึกก่อนโหลด";
  } else if (canDownload) {
    el.saveStatusBanner.classList.add("saved");
    el.saveStatusText.textContent = "บันทึกเรียบร้อยแล้ว ✓ พร้อมดาวน์โหลด .SRT / .ASS (กลับมาแก้ไขต่อได้ตลอดเวลา)";
    el.btnSaveProject.textContent = "✓ บันทึกแล้ว";
  } else {
    el.saveStatusBanner.classList.remove("saved");
    el.saveStatusText.textContent = "มีการแก้ไขที่ยังไม่บันทึก — กรุณากดปุ่ม 'บันทึกก่อนโหลด' ก่อนดาวน์โหลด";
    el.btnSaveProject.textContent = "💾 บันทึกก่อนโหลด";
  }
}

// ===========================
// Preview & Style Renderer
// ===========================
function applyStyleControlsFromState() {
  const st = state.style;

  // Aspect ratio buttons
  el.ratioGrid.querySelectorAll(".ratio-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.ratio === st.aspectRatio);
  });

  // Font & position
  el.fontFamilySelect.value = st.fontFamily;
  el.fontSizeSlider.value = st.fontSize;
  if (el.fontSizeNumber) el.fontSizeNumber.value = st.fontSize;
  el.fontSizeVal.textContent = `${st.fontSize} px`;
  el.positionSelect.value = st.position;

  // Color
  el.toggleColor.checked = !!st.useColor;
  el.lblUseColor.textContent = st.useColor ? "ใช้" : "ไม่ใช้";
  el.cardColor.classList.toggle("enabled", !!st.useColor);
  el.bodyColor.classList.toggle("disabled", !st.useColor);
  el.inputTextColor.value = st.textColor;

  // Stroke
  el.toggleStroke.checked = !!st.useStroke;
  el.lblUseStroke.textContent = st.useStroke ? "ใช้" : "ไม่ใช้";
  el.cardStroke.classList.toggle("enabled", !!st.useStroke);
  el.bodyStroke.classList.toggle("disabled", !st.useStroke);
  el.inputStrokeColor.value = st.strokeColor;
  el.inputStrokeWidth.value = st.strokeWidth;
  el.strokeWidthVal.textContent = `${st.strokeWidth}px`;

  // Shadow (CapCut style)
  el.toggleShadow.checked = !!st.useShadow;
  el.lblUseShadow.textContent = st.useShadow ? "ใช้" : "ไม่ใช้";
  el.cardShadow.classList.toggle("enabled", !!st.useShadow);
  el.bodyShadow.classList.toggle("disabled", !st.useShadow);
  el.inputShadowColor.value = st.shadowColor;
  el.inputShadowBlur.value = st.shadowBlur;
  el.shadowBlurVal.textContent = `${st.shadowBlur}px`;
  el.inputShadowOffset.value = st.shadowOffsetY;
  el.shadowOffsetVal.textContent = `${st.shadowOffsetY}px`;
  el.inputShadowOpacity.value = st.shadowOpacity;
  el.shadowOpacityVal.textContent = `${st.shadowOpacity}%`;

  // Background
  el.toggleBg.checked = !!st.useBg;
  el.lblUseBg.textContent = st.useBg ? "ใช้" : "ไม่ใช้";
  el.cardBg.classList.toggle("enabled", !!st.useBg);
  el.bodyBg.classList.toggle("disabled", !st.useBg);
  el.inputBgColor.value = st.bgColor;
  el.inputBgOpacity.value = st.bgOpacity;
  el.bgOpacityVal.textContent = `${st.bgOpacity}%`;
  el.inputBgRadius.value = st.bgRadius;
  el.bgRadiusVal.textContent = `${st.bgRadius}px`;

  renderLivePreview();
}

function renderLivePreview() {
  const st = state.style;
  const res = ASPECT_RESOLUTIONS[st.aspectRatio] || ASPECT_RESOLUTIONS["9:16"];

  // Aspect ratio frame class
  el.videoFrameBox.className = `video-frame-box ratio-${st.aspectRatio.replace(":", "-")}`;
  el.ratioWatermark.textContent = `${st.aspectRatio} • ${res.width}×${res.height}`;
  el.aspectLabelTag.textContent = `${st.aspectRatio} (${res.width}×${res.height})`;

  // Position
  el.subtitleOverlayLayer.className = `subtitle-overlay-layer pos-${st.position}`;

  // Active cue text
  const activeCue = state.subtitles[state.activeCueIndex] || state.subtitles[0];
  const previewText = activeCue ? activeCue.text : "ตัวอย่างข้อความซับไตเติล";
  const subEl = el.subtitlePreviewText;
  subEl.textContent = previewText || " ";

  // Responsive preview scaling inside the preview frame (supports 0px cleanly)
  const rawSize = Math.max(0, Number(st.fontSize) || 0);
  const scaledFontPx = rawSize === 0 ? 0 : Math.max(2, Math.round(rawSize * 0.68));
  subEl.style.fontFamily = `"${st.fontFamily}", "Noto Sans Thai", sans-serif`;
  subEl.style.fontSize = `${scaledFontPx}px`;
  subEl.style.visibility = rawSize === 0 ? "hidden" : "visible";
  subEl.style.fontWeight = "700";
  subEl.style.color = st.useColor ? st.textColor : "#FFFFFF";

  // Stroke / Outline
  if (st.useStroke) {
    const sw = Math.max(1, Number(st.strokeWidth) * 0.72);
    subEl.style.webkitTextStroke = `${sw}px ${st.strokeColor}`;
  } else {
    subEl.style.webkitTextStroke = "0px transparent";
  }

  // CapCut-style Drop Shadow
  if (st.useShadow) {
    const rgba = hexToRgba(st.shadowColor, st.shadowOpacity);
    const ox = Math.round((st.shadowOffsetX ?? 2) * 0.8);
    const oy = Math.round((st.shadowOffsetY ?? 4) * 0.8);
    const blur = Math.round((st.shadowBlur ?? 10) * 0.8);
    subEl.style.textShadow = `${ox}px ${oy}px ${blur}px ${rgba}, 0 2px ${Math.max(2, blur / 2)}px ${rgba}`;
  } else {
    subEl.style.textShadow = "none";
  }

  // Subtitle Background & Opacity
  if (st.useBg) {
    subEl.style.backgroundColor = hexToRgba(st.bgColor, st.bgOpacity);
    subEl.style.padding = "5px 12px";
    subEl.style.borderRadius = `${st.bgRadius}px`;
  } else {
    subEl.style.backgroundColor = "transparent";
    subEl.style.padding = "2px 6px";
    subEl.style.borderRadius = "0px";
  }
}

// ===========================
// Media Loader & Playback Sync
// ===========================
function loadMediaSource(url, mediaType, displayName) {
  stopPlayback();
  el.previewVideo.pause();
  el.previewAudio.pause();
  el.previewVideo.removeAttribute("src");
  el.previewAudio.removeAttribute("src");

  if (!url) {
    el.previewVideo.classList.add("hidden");
    el.previewAudioBackdrop.classList.remove("hidden");
    el.previewStageLabel.textContent = displayName || "พรีวิวกรอบวิดีโอ & สไตล์ซับ";
    updateScrubberUI(0);
    return;
  }

  if (mediaType === "video") {
    el.previewVideo.src = url;
    el.previewVideo.classList.remove("hidden");
    el.previewAudioBackdrop.classList.add("hidden");
    el.previewVideo.onerror = () => {
      // Fallback for HEVC in browsers without H.265 video decoding
      el.previewVideo.classList.add("hidden");
      el.previewAudioBackdrop.classList.remove("hidden");
      el.previewStageLabel.textContent = `${displayName} (พรีวิวรูปแบบเสียง/ซับ)`;
      el.previewAudio.src = url;
    };
  } else {
    el.previewVideo.classList.add("hidden");
    el.previewAudioBackdrop.classList.remove("hidden");
    el.previewStageLabel.textContent = displayName || "ไฟล์เสียงพร้อมเล่น";
    el.previewAudio.src = url;
  }
}

function updateScrubberUI(currentSec) {
  const dur = getTotalDuration();
  el.playbackScrubber.max = dur.toFixed(2);
  el.playbackScrubber.value = Math.min(dur, Math.max(0, currentSec)).toFixed(2);
  el.playbackTime.textContent = `${formatDisplayTime(currentSec)} / ${formatDisplayTime(dur)}`;

  // Sync active subtitle cue to current playback time
  const idx = state.subtitles.findIndex((c) => currentSec >= c.start && currentSec <= c.end + 0.08);
  if (idx !== -1 && idx !== state.activeCueIndex) {
    state.activeCueIndex = idx;
    highlightActiveCueCard();
    renderLivePreview();
  }
}

function stopPlayback() {
  const media = getActiveMediaElement();
  if (media) media.pause();
  state.simPlaying = false;
  if (state.simTimer) {
    clearInterval(state.simTimer);
    state.simTimer = null;
  }
  el.btnPlayToggle.textContent = "▶";
  el.waveBars.classList.remove("playing");
}

function togglePlayback() {
  const media = getActiveMediaElement();
  if (media) {
    if (media.paused) {
      media.play().catch(() => {
        startSimulatedPlayback();
      });
      el.btnPlayToggle.textContent = "⏸";
      el.waveBars.classList.add("playing");
    } else {
      media.pause();
      el.btnPlayToggle.textContent = "▶";
      el.waveBars.classList.remove("playing");
    }
    return;
  }

  if (state.simPlaying) {
    stopPlayback();
  } else {
    startSimulatedPlayback();
  }
}

function startSimulatedPlayback() {
  if (state.subtitles.length === 0) return;
  const dur = getTotalDuration();
  if (state.simTime >= dur) state.simTime = 0;
  state.simPlaying = true;
  el.btnPlayToggle.textContent = "⏸";
  el.waveBars.classList.add("playing");
  state.simTimer = setInterval(() => {
    state.simTime += 0.1;
    if (state.simTime >= dur) {
      state.simTime = 0;
      stopPlayback();
    }
    updateScrubberUI(state.simTime);
  }, 100);
}

function seekToTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const media = getActiveMediaElement();
  if (media) {
    try {
      media.currentTime = safe;
    } catch {}
  }
  state.simTime = safe;
  updateScrubberUI(safe);
}

// ===========================
// Section 2: Subtitle Editor + Drag & Drop Reorder
// ===========================
let draggedIndex = null;

function highlightActiveCueCard() {
  el.subtitleList.querySelectorAll(".cue-card").forEach((card) => {
    const idx = Number(card.dataset.index);
    card.classList.toggle("active", idx === state.activeCueIndex);
  });
}

function renderSubtitleEditor() {
  el.cueCountBadge.textContent = `${state.subtitles.length} บรรทัด`;

  if (state.subtitles.length === 0) {
    el.subtitleList.innerHTML = `
      <div class="empty-editor-state">
        <div style="font-size: 1.8rem;">💬</div>
        <p>ยังไม่มีข้อความ Subtitle — อัปโหลดไฟล์ด้านบน หรือกด <strong>"ลองไฟล์ตัวอย่าง"</strong> เพื่อเริ่มใช้งานได้ทันที</p>
        <button type="button" id="btn-empty-add" class="btn btn-secondary btn-sm">+ สร้างบรรทัดแรกเอง</button>
      </div>
    `;
    const emptyAdd = document.getElementById("btn-empty-add");
    if (emptyAdd) emptyAdd.addEventListener("click", () => addCueAt(0));
    renderLivePreview();
    updateSaveGuardUI();
    return;
  }

  const q = state.searchQuery.trim().toLowerCase();
  el.subtitleList.innerHTML = "";

  state.subtitles.forEach((cue, index) => {
    if (q && !cue.text.toLowerCase().includes(q)) return;

    const words = countWords(cue.text);
    const isOver = words > state.maxWordsPerLine;

    const card = document.createElement("div");
    card.className = `cue-card${index === state.activeCueIndex ? " active" : ""}`;
    card.dataset.index = String(index);
    // Keep draggable OFF by default so mouse text selection inside inputs works normally!
    card.draggable = false;

    card.innerHTML = `
      <div class="cue-drag-col">
        <span class="cue-index">#${index + 1}</span>
        <div class="drag-handle" title="กดค้างที่ปุ่มนี้เพื่อลากสลับตำแหน่งบรรทัด" aria-label="ลากสลับตำแหน่ง">⋮⋮</div>
      </div>

      <div class="cue-body">
        <div class="cue-meta-row">
          <input type="text" class="time-input js-start" value="${formatDisplayTime(cue.start)}" aria-label="เวลาเริ่มต้น" title="เวลาเริ่มต้น (MM:SS.cc)" />
          <span class="time-sep">→</span>
          <input type="text" class="time-input js-end" value="${formatDisplayTime(cue.end)}" aria-label="เวลาสิ้นสุด" title="เวลาสิ้นสุด (MM:SS.cc)" />
          <button type="button" class="icon-btn js-preview-cue" title="ดูพรีวิวบรรทัดนี้" style="width:24px;height:24px;font-size:0.7rem;">▶</button>
          <span class="word-count-pill${isOver ? " over" : ""}" title="แนะนำไม่เกิน ${state.maxWordsPerLine} คำต่อบรรทัดตามที่เลือก">${words} คำ</span>
        </div>
        <input type="text" class="cue-text-input js-text" value="${escapeHtml(cue.text)}" placeholder="พิมพ์ข้อความซับ..." aria-label="ข้อความซับบรรทัดที่ ${index + 1}" />
      </div>

      <div class="cue-actions-col">
        <div class="cue-mini-row">
          <button type="button" class="icon-btn js-move-up" title="สลับขึ้นด้านบน" ${index === 0 ? "disabled" : ""}>↑</button>
          <button type="button" class="icon-btn js-move-down" title="สลับลงด้านล่าง" ${index === state.subtitles.length - 1 ? "disabled" : ""}>↓</button>
        </div>
        <div class="cue-mini-row">
          <button type="button" class="icon-btn js-duplicate" title="คัดลอกก้อนนี้ (Duplicate)" aria-label="คัดลอกก้อนนี้">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
          </button>
          <button type="button" class="icon-btn js-insert" title="เพิ่มบรรทัดว่างต่อท้าย">+</button>
          <button type="button" class="icon-btn danger js-delete" title="ลบบรรทัดนี้">🗑</button>
        </div>
      </div>
    `;

    // Focus/Select cue updates live preview immediately
    const selectThisCue = () => {
      state.activeCueIndex = index;
      highlightActiveCueCard();
      renderLivePreview();
    };

    const textInput = card.querySelector(".js-text");
    const wordPill = card.querySelector(".word-count-pill");
    textInput.addEventListener("focus", selectThisCue);
    textInput.addEventListener("input", () => {
      state.subtitles[index].text = textInput.value;
      const w = countWords(textInput.value);
      wordPill.textContent = `${w} คำ`;
      wordPill.classList.toggle("over", w > state.maxWordsPerLine);
      state.activeCueIndex = index;
      renderLivePreview();
      markDirty();
    });

    const startInput = card.querySelector(".js-start");
    const endInput = card.querySelector(".js-end");
    startInput.addEventListener("change", () => {
      const parsed = parseTimeInput(startInput.value, state.subtitles[index].start);
      state.subtitles[index].start = Number(parsed.toFixed(2));
      if (state.subtitles[index].end <= state.subtitles[index].start) {
        state.subtitles[index].end = Number((state.subtitles[index].start + 1.2).toFixed(2));
        endInput.value = formatDisplayTime(state.subtitles[index].end);
      }
      startInput.value = formatDisplayTime(state.subtitles[index].start);
      markDirty();
    });
    endInput.addEventListener("change", () => {
      const parsed = parseTimeInput(endInput.value, state.subtitles[index].end);
      state.subtitles[index].end = Math.max(
        Number((state.subtitles[index].start + 0.2).toFixed(2)),
        Number(parsed.toFixed(2))
      );
      endInput.value = formatDisplayTime(state.subtitles[index].end);
      markDirty();
    });

    card.querySelector(".js-preview-cue").addEventListener("click", () => {
      selectThisCue();
      seekToTime(state.subtitles[index].start);
    });

    card.querySelector(".js-move-up").addEventListener("click", () => swapCueOrder(index, index - 1));
    card.querySelector(".js-move-down").addEventListener("click", () => swapCueOrder(index, index + 1));
    card.querySelector(".js-duplicate").addEventListener("click", () => duplicateCueAt(index));
    card.querySelector(".js-insert").addEventListener("click", () => addCueAt(index + 1));
    card.querySelector(".js-delete").addEventListener("click", () => deleteCueAt(index));

    // Handle-ONLY Drag & Drop (Desktop): arm draggable ONLY when pressing .drag-handle
    const handle = card.querySelector(".drag-handle");
    let dragArmedFromHandle = false;

    const disarmDrag = () => {
      dragArmedFromHandle = false;
      card.draggable = false;
    };

    handle.addEventListener("mousedown", () => {
      dragArmedFromHandle = true;
      card.draggable = true;
    });
    handle.addEventListener("mouseup", disarmDrag);
    card.addEventListener("mouseleave", () => {
      if (draggedIndex === null) disarmDrag();
    });

    card.addEventListener("dragstart", (e) => {
      if (!dragArmedFromHandle) {
        e.preventDefault();
        disarmDrag();
        return;
      }
      draggedIndex = index;
      card.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
      if (e.dataTransfer.setDragImage) {
        e.dataTransfer.setDragImage(card, 22, 22);
      }
    });
    card.addEventListener("dragend", () => {
      draggedIndex = null;
      disarmDrag();
      card.classList.remove("dragging");
      el.subtitleList.querySelectorAll(".drag-over").forEach((n) => n.classList.remove("drag-over"));
    });
    card.addEventListener("dragover", (e) => {
      e.preventDefault();
      if (draggedIndex !== null && draggedIndex !== index) {
        card.classList.add("drag-over");
      }
    });
    card.addEventListener("dragleave", () => card.classList.remove("drag-over"));
    card.addEventListener("drop", (e) => {
      e.preventDefault();
      card.classList.remove("drag-over");
      if (draggedIndex !== null && draggedIndex !== index) {
        moveCue(draggedIndex, index);
      }
    });

    // Touch Drag Support on Handle ONLY (iPad & Smartphone)
    let touchStartY = 0;
    handle.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) return;
      touchStartY = e.touches[0].clientY;
      card.classList.add("dragging");
    }, { passive: true });
    handle.addEventListener("touchend", (e) => {
      card.classList.remove("dragging");
      const endY = e.changedTouches[0]?.clientY ?? touchStartY;
      const diff = endY - touchStartY;
      if (diff < -36 && index > 0) {
        swapCueOrder(index, index - 1);
      } else if (diff > 36 && index < state.subtitles.length - 1) {
        swapCueOrder(index, index + 1);
      }
    });

    el.subtitleList.appendChild(card);
  });

  renderLivePreview();
  updateSaveGuardUI();
}

function swapCueOrder(fromIdx, toIdx) {
  if (toIdx < 0 || toIdx >= state.subtitles.length) return;
  // Swap text while keeping timeline chronological OR swap full cues:
  // Swapping text keeps timestamps monotonic & clean for .srt, while clearly reordering lines!
  const a = state.subtitles[fromIdx];
  const b = state.subtitles[toIdx];
  const tempText = a.text;
  a.text = b.text;
  b.text = tempText;
  state.activeCueIndex = toIdx;
  markDirty();
  renderSubtitleEditor();
}

function moveCue(fromIdx, toIdx) {
  if (fromIdx === toIdx) return;
  // Preserve chronological time slots while reordering the text lines cleanly
  const texts = state.subtitles.map((c) => c.text);
  const [movedText] = texts.splice(fromIdx, 1);
  texts.splice(toIdx, 0, movedText);
  state.subtitles.forEach((cue, i) => {
    cue.text = texts[i];
  });
  state.activeCueIndex = toIdx;
  markDirty();
  renderSubtitleEditor();
}

function addCueAt(insertIdx) {
  const prev = state.subtitles[insertIdx - 1];
  const next = state.subtitles[insertIdx];
  let start = 0;
  let end = 1.8;
  if (prev && next) {
    start = Number(((prev.start + next.start) / 2).toFixed(2));
    end = Math.max(Number((start + 0.8).toFixed(2)), next.start);
  } else if (prev) {
    start = Number(prev.end.toFixed(2));
    end = Number((start + 1.8).toFixed(2));
  }
  state.subtitles.splice(insertIdx, 0, {
    id: `cue_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
    start,
    end,
    text: "ข้อความใหม่",
  });
  state.activeCueIndex = insertIdx;
  markDirty();
  renderSubtitleEditor();
}

function duplicateCueAt(idx) {
  const source = state.subtitles[idx];
  if (!source) return;
  const cloned = {
    id: `cue_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
    start: Number(source.start),
    end: Number(source.end),
    text: source.text,
  };
  state.subtitles.splice(idx + 1, 0, cloned);
  state.activeCueIndex = idx + 1;
  markDirty();
  renderSubtitleEditor();
  // Focus duplicated line input so user can edit immediately if desired
  const cards = el.subtitleList.querySelectorAll(".cue-card");
  for (const c of cards) {
    if (Number(c.dataset.index) === idx + 1) {
      const inp = c.querySelector(".js-text");
      if (inp) inp.focus();
      break;
    }
  }
  showToast(`คัดลอกก้อนซับ #${idx + 1} เรียบร้อย`, "success");
}

function deleteCueAt(idx) {
  state.subtitles.splice(idx, 1);
  state.activeCueIndex = Math.max(0, Math.min(state.activeCueIndex, state.subtitles.length - 1));
  markDirty();
  renderSubtitleEditor();
}

// ===========================
// File Upload & Gemini Transcription
// ===========================
const VALID_EXTS = [".mp3", ".mp4", ".mov", ".hevc", ".m4a", ".wav", ".aac", ".webm"];

function handleFileSelected(file) {
  if (!file) return;
  const lower = file.name.toLowerCase();
  const isValid = VALID_EXTS.some((ext) => lower.endsWith(ext));
  if (!isValid) {
    showToast("รองรับเฉพาะไฟล์ .mp3, .mp4, .MOV, .HEVC เท่านั้นครับ", "error");
    return;
  }

  if (state.localObjectUrl) {
    URL.revokeObjectURL(state.localObjectUrl);
  }

  state.localFile = file;
  state.localObjectUrl = URL.createObjectURL(file);
  state.fileName = file.name;
  state.fileSize = file.size;
  state.mediaFile = "";
  state.mediaUrl = "";
  state.mediaType = /\.(mp4|mov|hevc|webm)$/i.test(file.name) ? "video" : "audio";
  state.projectId = null;

  el.selectedFileBar.classList.remove("hidden");
  el.selectedFileExt.textContent = getFileExtension(file.name);
  el.selectedFileName.textContent = file.name;
  el.selectedFileSize.textContent = formatBytes(file.size);
  el.btnGenerateSub.disabled = false;

  loadMediaSource(state.localObjectUrl, state.mediaType, file.name);
  showToast(`พร้อมสร้างซับจากไฟล์ "${file.name}" แล้ว`, "success");
}

function probeLocalMediaDuration(objectUrl, mediaType) {
  return new Promise((resolve) => {
    // Check already-loaded preview element first
    const active = getActiveMediaElement();
    if (active && Number.isFinite(active.duration) && active.duration > 0.1) {
      return resolve(active.duration);
    }
    if (!objectUrl) return resolve(0);
    const probeEl = document.createElement(mediaType === "video" ? "video" : "audio");
    probeEl.preload = "metadata";
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      probeEl.removeAttribute("src");
      resolve(Number.isFinite(val) && val > 0.1 ? val : 0);
    };
    const timer = setTimeout(() => finish(0), 1500);
    probeEl.onloadedmetadata = () => {
      clearTimeout(timer);
      finish(probeEl.duration);
    };
    probeEl.onerror = () => {
      clearTimeout(timer);
      finish(0);
    };
    probeEl.src = objectUrl;
  });
}

function setTranscribeProgressUI(percent, titleText, detailText = "") {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (el.transcribePercent) el.transcribePercent.textContent = `${clamped}%`;
  if (el.transcribeBarFill) el.transcribeBarFill.style.width = `${clamped}%`;
  if (titleText) el.transcribeStatusText.textContent = titleText;
  if (el.transcribeDetailText && detailText !== null) {
    el.transcribeDetailText.textContent = detailText;
  }
}

function uploadMediaAndStartJob(file, headers, onUploadProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/transcribe?async=1", true);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0 && onUploadProgress) {
        onUploadProgress(e.loaded, e.total);
      }
    };

    xhr.onload = () => {
      let parsed = {};
      try {
        parsed = JSON.parse(xhr.responseText || "{}");
      } catch {
        return reject(new Error("เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ"));
      }
      resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, data: parsed });
    };

    xhr.onerror = () => reject(new Error("การเชื่อมต่อขาดหายระหว่างอัปโหลดไฟล์"));
    xhr.send(file);
  });
}

async function pollTranscribeJobUntilDone(jobId) {
  while (true) {
    await new Promise((r) => setTimeout(r, 350));
    const resp = await fetch(`/api/transcribe/status/${encodeURIComponent(jobId)}`, {
      cache: "no-store",
    });
    const job = await resp.json();
    if (!resp.ok || !job.ok) {
      throw new Error(job.error || "ไม่สามารถอ่านสถานะการประมวลผลได้");
    }

    const pct = Number(job.percent) || 20;
    if (job.status === "processing") {
      let title = "กำลังประมวลผลเสียงด้วย Gemini AI...";
      if (job.phase === "extracting") {
        title = "กำลังสกัดและเตรียมไฟล์เสียงความเร็วสูง...";
      } else if (job.phase === "finalizing") {
        title = "กำลังรวมบรรทัดและจัดเรียงเวลาซับ...";
      } else if (job.chunksTotal > 1) {
        title = `กำลังแกะเสียงพร้อมกัน ${job.chunksTotal} ช่วง (${job.chunksDone || 0}/${job.chunksTotal} ช่วงเสร็จแล้ว)`;
      } else {
        title = "Gemini AI กำลังแกะเสียงแบบเรียลไทม์...";
      }
      setTranscribeProgressUI(pct, title, job.stageText || "");
      continue;
    }

    if (job.status === "failed") {
      const errResult = job.result || {};
      const err = new Error(job.error || errResult.error || "ถอดเสียงไม่สำเร็จ");
      err.payload = errResult;
      throw err;
    }

    if (job.status === "completed") {
      setTranscribeProgressUI(100, "แกะเสียงเสร็จสมบูรณ์ 100%!", job.stageText || "");
      return job.result;
    }
  }
}

async function runGeminiTranscription() {
  if (!state.localFile) {
    showToast("กรุณาเลือกไฟล์เสียงหรือวิดีโอก่อนครับ", "warning");
    return;
  }

  state.isTranscribing = true;
  el.btnGenerateSub.disabled = true;
  el.transcribeProgress.classList.remove("hidden");

  const startedAt = Date.now();
  if (el.transcribeElapsed) el.transcribeElapsed.textContent = "0 วิ";
  const elapsedTimer = setInterval(() => {
    const sec = Math.floor((Date.now() - startedAt) / 1000);
    if (el.transcribeElapsed) {
      el.transcribeElapsed.textContent = sec >= 60 ? `${Math.floor(sec / 60)} นาที ${sec % 60} วิ` : `${sec} วิ`;
    }
  }, 500);

  setTranscribeProgressUI(
    1,
    "กำลังเริ่มอัปโหลดไฟล์...",
    `0 KB / ${formatBytes(state.localFile.size)}`
  );

  try {
    const localDuration = await probeLocalMediaDuration(state.localObjectUrl, state.mediaType);

    const startResp = await uploadMediaAndStartJob(
      state.localFile,
      {
        "Content-Type": "application/octet-stream",
        "X-File-Name": encodeURIComponent(state.localFile.name),
        "X-Language": el.languageSelect.value,
        "X-Model": el.modelSelect.value,
        "X-Max-Words": String(state.maxWordsPerLine),
        "X-Media-Duration": String(localDuration || 0),
      },
      (loaded, total) => {
        const uploadRatio = Math.min(1, loaded / total);
        const pct = Math.max(1, Math.round(uploadRatio * 18)); // 1% -> 18% real bytes uploaded
        setTranscribeProgressUI(
          pct,
          uploadRatio < 1 ? "กำลังอัปโหลดไฟล์ขึ้นเซิร์ฟเวอร์..." : "อัปโหลดครบแล้ว กำลังสกัดเสียง...",
          `${formatBytes(loaded)} / ${formatBytes(total)}`
        );
      }
    );

    if (!startResp.ok || !startResp.data.ok) {
      const errData = startResp.data || {};
      if (errData.mediaFile) {
        state.mediaFile = errData.mediaFile;
        state.mediaUrl = errData.mediaUrl;
      }
      if (errData.needsApiKey) {
        openSettingsModal();
      }
      throw new Error(errData.error || "เริ่มงานถอดเสียงไม่สำเร็จ");
    }

    let data = startResp.data;
    if (data.jobId) {
      data = await pollTranscribeJobUntilDone(data.jobId);
    }

    state.fileName = data.fileName;
    state.fileSize = data.fileSize;
    state.mediaType = data.mediaType;
    state.mediaFile = data.mediaFile;
    state.mediaUrl = data.mediaUrl;
    state.language = data.language || el.languageSelect.value;
    state.subtitles = data.subtitles || [];
    state.activeCueIndex = 0;

    if (state.mediaUrl) {
      loadMediaSource(state.mediaUrl, state.mediaType, state.fileName);
    }

    const totalSecUsed = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    await new Promise((r) => setTimeout(r, 420)); // Let user see 100% completion bar cleanly

    markDirty();
    renderSubtitleEditor();
    showToast(
      `สร้าง Subtitle สำเร็จ ${state.subtitles.length} บรรทัด ใน ${totalSecUsed} วินาที!`,
      "success"
    );
    await syncFromServer(true);
  } catch (err) {
    if (err.payload?.mediaFile) {
      state.mediaFile = err.payload.mediaFile;
      state.mediaUrl = err.payload.mediaUrl;
    }
    showToast(err.message || "เกิดข้อผิดพลาดระหว่างสร้างซับ", "error");
  } finally {
    clearInterval(elapsedTimer);
    state.isTranscribing = false;
    el.btnGenerateSub.disabled = !state.localFile;
    el.transcribeProgress.classList.add("hidden");
  }
}

function loadSampleDemo() {
  state.projectId = null;
  state.localFile = null;
  state.fileName = "sample_social_clip.mp4";
  state.fileSize = 2480000;
  state.mediaType = "audio";
  state.mediaFile = "";
  state.mediaUrl = "";
  state.subtitles = SAMPLE_SUBTITLES.map((c) => ({ ...c }));
  state.activeCueIndex = 0;

  el.selectedFileBar.classList.remove("hidden");
  el.selectedFileExt.textContent = "DEMO";
  el.selectedFileName.textContent = state.fileName;
  el.selectedFileSize.textContent = "ตัวอย่างพร้อมทดสอบ";
  el.btnGenerateSub.disabled = true;

  loadMediaSource("", "audio", "ตัวอย่างคลิปโซเชียล (กด ▶ เพื่อพรีวิว)");
  markDirty();
  renderSubtitleEditor();
  showToast("โหลดตัวอย่างซับ 3–4 คำเรียบร้อย! ลองปรับแต่งสไตล์แล้วกดบันทึกก่อนดาวน์โหลดได้เลย", "success");
}

// ===========================
// Save Project & Download (.SRT / .ASS)
// ===========================
async function saveCurrentProject() {
  if (!state.subtitles.some((c) => String(c.text || "").trim())) {
    showToast("ยังไม่มีข้อความ Subtitle สำหรับบันทึก", "warning");
    return;
  }

  el.btnSaveProject.disabled = true;
  el.btnSaveProject.textContent = "กำลังบันทึก...";

  try {
    // If user chose a local file and didn't transcribe yet, upload media so iPad/Phone can sync it too
    if (state.localFile && !state.mediaFile) {
      const upResp = await fetch("/api/upload-media", {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-File-Name": encodeURIComponent(state.localFile.name),
        },
        body: state.localFile,
      });
      const upData = await upResp.json();
      if (upResp.ok && upData.ok) {
        state.mediaFile = upData.mediaFile;
        state.mediaUrl = upData.mediaUrl;
      }
    }

    const resp = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: state.projectId,
        fileName: state.fileName || "auto_subtitle.mp3",
        fileSize: state.fileSize,
        mediaType: state.mediaType,
        mediaFile: state.mediaFile,
        language: state.language,
        subtitles: state.subtitles,
        style: state.style,
      }),
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || "บันทึกไม่สำเร็จ");
    }

    state.projectId = data.id;
    state.isSaved = true;
    state.isDirty = false;
    updateSaveGuardUI();
    showToast("บันทึกเรียบร้อย! ซิงก์ข้ามเครื่องแล้วและปลดล็อกปุ่มดาวน์โหลด", "success");
    await syncFromServer(true);
  } catch (err) {
    showToast(err.message || "ไม่สามารถบันทึกข้อมูลได้", "error");
    updateSaveGuardUI();
  }
}

function triggerFileDownload(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadSubtitleFile(format, overrideProject = null) {
  const isCurrent = !overrideProject;
  if (isCurrent && (!state.isSaved || state.isDirty)) {
    showToast("กรุณากดบันทึกก่อนดาวน์โหลดครับ", "warning");
    return;
  }

  const subs = overrideProject ? overrideProject.subtitles : state.subtitles;
  const style = overrideProject ? overrideProject.style : state.style;
  const fileName = overrideProject ? overrideProject.fileName : state.fileName || "auto_subtitle.mp3";
  const projectId = overrideProject ? overrideProject.id : state.projectId || "";

  const baseName = fileName.replace(/\.[^.]+$/, "") || "subtitle";
  const ext = format === "ass" ? "ass" : "srt";
  const content = ext === "ass" ? generateASS(subs, style, baseName) : generateSRT(subs);

  triggerFileDownload(content, `${baseName}.${ext}`, "text/plain;charset=utf-8");

  // Record latest downloaded audio/video file across all devices
  try {
    await fetch("/api/downloads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId,
        fileName,
        format: ext,
        lineCount: subs.length,
      }),
    });
    await syncFromServer(true);
  } catch {}

  showToast(`ดาวน์โหลด ${baseName}.${ext} เรียบร้อย!`, "success");
}

// ===========================
// Section 4: Cross-Device Sync & History Cleanup
// ===========================
async function syncFromServer(silent = false) {
  try {
    const resp = await fetch("/api/state", { cache: "no-store" });
    const data = await resp.json();
    if (!resp.ok || !data.ok) return;

    state.projects = data.projects || [];
    state.latestDownload = data.latestDownload || null;
    state.storageBytes = data.storageBytes || 0;
    state.hasApiKey = !!data.hasApiKey;
    state.apiKeyMasked = data.apiKeyMasked || "";
    state.defaultModel = data.defaultModel || "gemini-4-hydrogen";
    state.lanUrl = data.lanUrl || window.location.origin;

    renderServerStateUI();
    if (!silent) showToast("ซิงก์ข้อมูลล่าสุดเรียบร้อย", "success");
  } catch {
    if (!silent) showToast("ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ซิงก์ได้", "error");
  }
}

function renderServerStateUI() {
  // Header API Key status
  el.apiKeyDot.classList.toggle("ready", state.hasApiKey);
  el.apiKeyLabel.textContent = state.hasApiKey ? "Gemini AI พร้อมใช้" : "ตั้งค่า Gemini API";
  el.lanUrlText.textContent = state.lanUrl;
  if (el.modelSelect.value !== state.defaultModel && !state.localFile) {
    el.modelSelect.value = state.defaultModel;
  }

  // Latest downloaded audio/video file spotlight
  if (state.latestDownload) {
    el.latestDlFilename.textContent = state.latestDownload.fileName;
    el.latestDlMeta.textContent = `ดาวน์โหลดเป็น .${state.latestDownload.format.toUpperCase()} • ${
      state.latestDownload.lineCount
    } บรรทัด • ${formatThaiDateTime(state.latestDownload.downloadedAt)}`;
  } else {
    el.latestDlFilename.textContent = "ยังไม่มีประวัติการดาวน์โหลด";
    el.latestDlMeta.textContent = "เมื่อคุณกดดาวน์โหลด .SRT หรือ .ASS ระบบจะบันทึกและแสดงชื่อไฟล์ล่าสุดที่นี่ทันที";
  }

  // Storage summary & Delete All state
  const count = state.projects.length;
  el.storageUsageText.textContent = `งานที่บันทึกไว้: ${count} รายการ • พื้นที่ใช้ไป ${formatBytes(state.storageBytes)}`;
  el.btnDeleteAll.disabled = count === 0 && !state.latestDownload;

  // History list
  if (count === 0) {
    el.historyList.innerHTML = `
      <div class="section-hint" style="text-align:center; padding: 14px 0;">
        ยังไม่มีงานที่บันทึกไว้ — เมื่อคุณกดบันทึกในส่วนที่ 3 งานจะถูกเก็บและซิงก์ข้ามเครื่องที่นี่
      </div>
    `;
    return;
  }

  el.historyList.innerHTML = "";
  state.projects.forEach((proj) => {
    const ratio = proj.style?.aspectRatio || "9:16";
    const item = document.createElement("div");
    item.className = "history-item";
    item.innerHTML = `
      <div class="history-item-main">
        <div class="history-item-title">${escapeHtml(proj.fileName)}</div>
        <div class="history-item-meta">${ratio} • ${proj.subtitles.length} บรรทัด • อัปเดต ${formatThaiDateTime(
      proj.updatedAt
    )}</div>
      </div>
      <div class="history-item-actions">
        <button type="button" class="btn btn-secondary btn-sm js-load">เปิดแก้ไข</button>
        <button type="button" class="btn btn-ghost btn-sm js-dl-srt">.SRT</button>
        <button type="button" class="btn btn-ghost btn-sm js-dl-ass">.ASS</button>
        <button type="button" class="icon-btn danger js-del-one" title="ลบรายการนี้เพื่อเคลียร์พื้นที่">🗑</button>
      </div>
    `;

    item.querySelector(".js-load").addEventListener("click", () => loadProjectIntoWorkspace(proj));
    item.querySelector(".js-dl-srt").addEventListener("click", () => downloadSubtitleFile("srt", proj));
    item.querySelector(".js-dl-ass").addEventListener("click", () => downloadSubtitleFile("ass", proj));
    item.querySelector(".js-del-one").addEventListener("click", () => deleteSingleProject(proj));

    el.historyList.appendChild(item);
  });
}

function loadProjectIntoWorkspace(proj) {
  state.projectId = proj.id;
  state.fileName = proj.fileName;
  state.fileSize = proj.fileSize || 0;
  state.mediaType = proj.mediaType || "audio";
  state.mediaFile = proj.mediaFile || "";
  state.mediaUrl = proj.mediaUrl || "";
  state.localFile = null;
  state.language = proj.language || "auto";
  state.subtitles = (proj.subtitles || []).map((c) => ({ ...c }));
  state.style = { ...DEFAULT_STYLE, ...(proj.style || {}) };
  state.activeCueIndex = 0;
  state.isSaved = true;
  state.isDirty = false;

  el.selectedFileBar.classList.remove("hidden");
  el.selectedFileExt.textContent = getFileExtension(proj.fileName);
  el.selectedFileName.textContent = proj.fileName;
  el.selectedFileSize.textContent = proj.fileSize ? formatBytes(proj.fileSize) : "ซิงก์จากคลัง";
  el.btnGenerateSub.disabled = true;

  loadMediaSource(state.mediaUrl, state.mediaType, proj.fileName);
  applyStyleControlsFromState();
  renderSubtitleEditor();
  updateSaveGuardUI();
  showToast(`เปิดงาน "${proj.fileName}" พร้อมแก้ไขต่อแล้ว`, "success");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function deleteSingleProject(proj) {
  try {
    const resp = await fetch(`/api/projects/${encodeURIComponent(proj.id)}`, { method: "DELETE" });
    const data = await resp.json();
    if (!resp.ok || !data.ok) throw new Error(data.error || "ลบไม่สำเร็จ");

    if (state.projectId === proj.id) {
      state.projectId = null;
      state.isSaved = false;
      state.isDirty = state.subtitles.length > 0;
      updateSaveGuardUI();
    }
    showToast(`ลบ "${proj.fileName}" และเคลียร์พื้นที่แล้ว`, "success");
    await syncFromServer(true);
  } catch (err) {
    showToast(err.message || "ลบไม่สำเร็จ", "error");
  }
}

async function confirmClearAllData() {
  el.btnConfirmDeleteAll.disabled = true;
  el.btnConfirmDeleteAll.textContent = "กำลังลบ...";
  try {
    const resp = await fetch("/api/clear-all", { method: "DELETE" });
    const data = await resp.json();
    if (!resp.ok || !data.ok) throw new Error(data.error || "เคลียร์ข้อมูลไม่สำเร็จ");

    state.projectId = null;
    state.mediaFile = "";
    state.mediaUrl = "";
    state.isSaved = false;
    state.isDirty = state.subtitles.length > 0;
    updateSaveGuardUI();

    el.modalDeleteAll.classList.add("hidden");
    showToast("ลบข้อมูลทั้งหมดและเคลียร์พื้นที่เรียบร้อยแล้ว", "success");
    await syncFromServer(true);
  } catch (err) {
    showToast(err.message || "ไม่สามารถลบข้อมูลทั้งหมดได้", "error");
  } finally {
    el.btnConfirmDeleteAll.disabled = false;
    el.btnConfirmDeleteAll.textContent = "ยืนยัน ลบทั้งหมด";
  }
}

// ===========================
// Modals (Settings & LAN Sync)
// ===========================
function openSettingsModal() {
  el.inputApiKey.value = "";
  el.apiKeyCurrentHint.textContent = state.hasApiKey
    ? `(ปัจจุบันบันทึกไว้แล้ว: ${state.apiKeyMasked})`
    : "(ยังไม่ได้ตั้งค่า)";
  el.inputDefaultModel.value = state.defaultModel;
  el.modalSettings.classList.remove("hidden");
}

async function saveSettingsFromModal() {
  const payload = {
    defaultModel: el.inputDefaultModel.value,
  };
  const enteredKey = el.inputApiKey.value.trim();
  if (enteredKey) {
    payload.geminiApiKey = enteredKey;
  }

  try {
    const resp = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) throw new Error(data.error || "บันทึกการตั้งค่าไม่สำเร็จ");

    state.hasApiKey = !!data.hasApiKey;
    state.apiKeyMasked = data.apiKeyMasked || "";
    state.defaultModel = data.defaultModel || "gemini-4-hydrogen";
    el.modelSelect.value = state.defaultModel;
    renderServerStateUI();
    el.modalSettings.classList.add("hidden");
    showToast("บันทึกการตั้งค่า Gemini API เรียบร้อย!", "success");
  } catch (err) {
    showToast(err.message || "บันทึกไม่สำเร็จ", "error");
  }
}

// ===========================
// Bind Events
// ===========================
function bindEvents() {
  // Upload Dropzone
  el.btnBrowseFile.addEventListener("click", (e) => {
    e.stopPropagation();
    el.fileInput.click();
  });
  el.dropzone.addEventListener("click", () => el.fileInput.click());
  el.dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      el.fileInput.click();
    }
  });
  el.fileInput.addEventListener("change", () => {
    if (el.fileInput.files && el.fileInput.files[0]) {
      handleFileSelected(el.fileInput.files[0]);
      el.fileInput.value = "";
    }
  });

  ["dragenter", "dragover"].forEach((evt) => {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((evt) => {
    el.dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      el.dropzone.classList.remove("dragover");
    });
  });
  el.dropzone.addEventListener("drop", (e) => {
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFileSelected(file);
  });

  el.btnGenerateSub.addEventListener("click", runGeminiTranscription);
  el.btnLoadSample.addEventListener("click", loadSampleDemo);

  // Editor toolbar
  el.btnAddCue.addEventListener("click", () => addCueAt(state.subtitles.length));
  el.wordsPerLineSelect.addEventListener("change", () => {
    state.maxWordsPerLine = Math.max(2, Math.min(5, Number(el.wordsPerLineSelect.value) || 4));
    el.btnRebalance.textContent = `✂️ จัดใหม่ (${state.maxWordsPerLine} คำ)`;
    if (state.subtitles.length > 0) {
      renderSubtitleEditor();
    }
  });
  el.btnRebalance.addEventListener("click", () => {
    if (state.subtitles.length === 0) return;
    state.subtitles = rebalanceSubtitles(state.subtitles, state.maxWordsPerLine);
    state.activeCueIndex = 0;
    markDirty();
    renderSubtitleEditor();
    showToast(`จัดบรรทัดใหม่ไม่เกิน ${state.maxWordsPerLine} คำ/บรรทัดเรียบร้อย!`, "success");
  });
  el.searchCues.addEventListener("input", () => {
    state.searchQuery = el.searchCues.value;
    renderSubtitleEditor();
  });

  // Playback controls
  el.btnPlayToggle.addEventListener("click", togglePlayback);
  el.playbackScrubber.addEventListener("input", () => seekToTime(parseFloat(el.playbackScrubber.value)));

  [el.previewVideo, el.previewAudio].forEach((mediaEl) => {
    mediaEl.addEventListener("timeupdate", () => updateScrubberUI(mediaEl.currentTime));
    mediaEl.addEventListener("ended", () => {
      el.btnPlayToggle.textContent = "▶";
      el.waveBars.classList.remove("playing");
    });
    mediaEl.addEventListener("loadedmetadata", () => updateScrubberUI(0));
  });

  // Aspect ratio buttons (1:1, 4:5, 9:16, 16:9)
  el.ratioGrid.querySelectorAll(".ratio-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.style.aspectRatio = btn.dataset.ratio;
      applyStyleControlsFromState();
      markDirty();
    });
  });

  // CapCut Presets
  document.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const preset = CAPCUT_PRESETS[chip.dataset.preset];
      if (!preset) return;
      state.style = { ...state.style, ...preset.style };
      applyStyleControlsFromState();
      markDirty();
      showToast(`ใช้พรีเซ็ต "${preset.label}" แล้ว`, "info");
    });
  });

  // Font & Position
  el.fontFamilySelect.addEventListener("change", () => {
    state.style.fontFamily = el.fontFamilySelect.value;
    renderLivePreview();
    markDirty();
  });
  el.fontSizeSlider.addEventListener("input", () => {
    const val = Math.max(0, Math.min(72, Number(el.fontSizeSlider.value) || 0));
    state.style.fontSize = val;
    if (el.fontSizeNumber) el.fontSizeNumber.value = val;
    el.fontSizeVal.textContent = `${val} px`;
    renderLivePreview();
    markDirty();
  });
  if (el.fontSizeNumber) {
    el.fontSizeNumber.addEventListener("input", () => {
      const val = Math.max(0, Math.min(72, Number(el.fontSizeNumber.value) || 0));
      state.style.fontSize = val;
      el.fontSizeSlider.value = val;
      el.fontSizeVal.textContent = `${val} px`;
      renderLivePreview();
      markDirty();
    });
  }
  el.positionSelect.addEventListener("change", () => {
    state.style.position = el.positionSelect.value;
    renderLivePreview();
    markDirty();
  });

  // 4 Toggleable Style Features (Color, Stroke, Shadow, Background)
  el.toggleColor.addEventListener("change", () => {
    state.style.useColor = el.toggleColor.checked;
    applyStyleControlsFromState();
    markDirty();
  });
  el.inputTextColor.addEventListener("input", () => {
    state.style.textColor = el.inputTextColor.value;
    renderLivePreview();
    markDirty();
  });

  el.toggleStroke.addEventListener("change", () => {
    state.style.useStroke = el.toggleStroke.checked;
    applyStyleControlsFromState();
    markDirty();
  });
  el.inputStrokeColor.addEventListener("input", () => {
    state.style.strokeColor = el.inputStrokeColor.value;
    renderLivePreview();
    markDirty();
  });
  el.inputStrokeWidth.addEventListener("input", () => {
    state.style.strokeWidth = Number(el.inputStrokeWidth.value);
    el.strokeWidthVal.textContent = `${state.style.strokeWidth}px`;
    renderLivePreview();
    markDirty();
  });

  el.toggleShadow.addEventListener("change", () => {
    state.style.useShadow = el.toggleShadow.checked;
    applyStyleControlsFromState();
    markDirty();
  });
  el.inputShadowColor.addEventListener("input", () => {
    state.style.shadowColor = el.inputShadowColor.value;
    renderLivePreview();
    markDirty();
  });
  el.inputShadowBlur.addEventListener("input", () => {
    state.style.shadowBlur = Number(el.inputShadowBlur.value);
    el.shadowBlurVal.textContent = `${state.style.shadowBlur}px`;
    renderLivePreview();
    markDirty();
  });
  el.inputShadowOffset.addEventListener("input", () => {
    const v = Number(el.inputShadowOffset.value);
    state.style.shadowOffsetY = v;
    state.style.shadowOffsetX = Math.round(v * 0.5);
    el.shadowOffsetVal.textContent = `${v}px`;
    renderLivePreview();
    markDirty();
  });
  el.inputShadowOpacity.addEventListener("input", () => {
    state.style.shadowOpacity = Number(el.inputShadowOpacity.value);
    el.shadowOpacityVal.textContent = `${state.style.shadowOpacity}%`;
    renderLivePreview();
    markDirty();
  });

  el.toggleBg.addEventListener("change", () => {
    state.style.useBg = el.toggleBg.checked;
    applyStyleControlsFromState();
    markDirty();
  });
  el.inputBgColor.addEventListener("input", () => {
    state.style.bgColor = el.inputBgColor.value;
    renderLivePreview();
    markDirty();
  });
  el.inputBgOpacity.addEventListener("input", () => {
    state.style.bgOpacity = Number(el.inputBgOpacity.value);
    el.bgOpacityVal.textContent = `${state.style.bgOpacity}%`;
    renderLivePreview();
    markDirty();
  });
  el.inputBgRadius.addEventListener("input", () => {
    state.style.bgRadius = Number(el.inputBgRadius.value);
    el.bgRadiusVal.textContent = `${state.style.bgRadius}px`;
    renderLivePreview();
    markDirty();
  });

  // Color swatches
  document.querySelectorAll(".swatch").forEach((sw) => {
    sw.addEventListener("click", () => {
      const target = sw.dataset.target;
      const val = sw.dataset.val;
      if (!target || !val) return;
      state.style[target] = val;
      applyStyleControlsFromState();
      markDirty();
    });
  });

  // Save & Download
  el.btnSaveProject.addEventListener("click", saveCurrentProject);
  el.btnDownloadSrt.addEventListener("click", () => downloadSubtitleFile("srt"));
  el.btnDownloadAss.addEventListener("click", () => downloadSubtitleFile("ass"));

  // Sync & Delete All confirmation modal
  el.btnSyncNow.addEventListener("click", () => syncFromServer(false));
  el.btnDeleteAll.addEventListener("click", () => {
    el.modalDelDesc.textContent = `คุณต้องการลบข้อมูลที่บันทึกไว้ทั้งหมด ${state.projects.length} รายการ (พื้นที่ ${formatBytes(
      state.storageBytes
    )}) และประวัติการดาวน์โหลดทั้งหมดออกจากทุกอุปกรณ์ใช่หรือไม่? การกระทำนี้ไม่สามารถย้อนกลับได้`;
    el.modalDeleteAll.classList.remove("hidden");
  });
  el.btnCancelDeleteAll.addEventListener("click", () => el.modalDeleteAll.classList.add("hidden"));
  el.btnConfirmDeleteAll.addEventListener("click", confirmClearAllData);
  el.modalDeleteAll.addEventListener("click", (e) => {
    if (e.target === el.modalDeleteAll) el.modalDeleteAll.classList.add("hidden");
  });

  // Settings modal
  el.btnOpenSettings.addEventListener("click", openSettingsModal);
  el.btnCloseSettings.addEventListener("click", () => el.modalSettings.classList.add("hidden"));
  el.btnSaveSettings.addEventListener("click", saveSettingsFromModal);
  el.modalSettings.addEventListener("click", (e) => {
    if (e.target === el.modalSettings) el.modalSettings.classList.add("hidden");
  });

  // LAN / Cross-device modal
  el.btnOpenLan.addEventListener("click", () => el.modalLan.classList.remove("hidden"));
  el.btnCloseLan.addEventListener("click", () => el.modalLan.classList.add("hidden"));
  el.modalLan.addEventListener("click", (e) => {
    if (e.target === el.modalLan) el.modalLan.classList.add("hidden");
  });
  el.btnCopyLan.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(state.lanUrl);
      showToast("คัดลอกลิงก์แล้ว! นำไปเปิดบน iPad หรือมือถือได้เลย", "success");
    } catch {
      showToast("กรุณาคัดลอกลิงก์ด้วยตนเอง: " + state.lanUrl, "info");
    }
  });

  // Auto cross-device sync on window focus & periodic background refresh
  window.addEventListener("focus", () => syncFromServer(true));
  setInterval(() => syncFromServer(true), 15000);
}

// ===========================
// Init
// ===========================
bindEvents();
applyStyleControlsFromState();
renderSubtitleEditor();
updateSaveGuardUI();
syncFromServer(true);
