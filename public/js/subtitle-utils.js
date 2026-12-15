/**
 * Subtitle Utilities:
 * - Timecode formatting & parsing (SRT, ASS, Display)
 * - Accurate Thai + English word counting & 3-4 word auto-chunking (Intl.Segmenter)
 * - .SRT and CapCut-styled .ASS file generation
 */

export const DEFAULT_STYLE = {
  aspectRatio: "9:16", // "1:1" | "4:5" | "9:16" | "16:9"
  fontFamily: "Prompt",
  fontSize: 30,
  fontWeight: 700,
  position: "bottom", // "bottom" | "middle" | "top"
  useColor: true,
  textColor: "#FFFFFF",
  useStroke: true,
  strokeColor: "#000000",
  strokeWidth: 3,
  useShadow: true,
  shadowColor: "#000000",
  shadowBlur: 10,
  shadowOffsetX: 2,
  shadowOffsetY: 4,
  shadowOpacity: 75,
  useBg: false,
  bgColor: "#000000",
  bgOpacity: 65,
  bgRadius: 10,
};

export const CAPCUT_PRESETS = {
  "capcut-yellow": {
    label: "CapCut เหลืองเด่น",
    style: {
      fontFamily: "Kanit",
      fontSize: 34,
      useColor: true,
      textColor: "#FFE600",
      useStroke: true,
      strokeColor: "#000000",
      strokeWidth: 4,
      useShadow: true,
      shadowColor: "#000000",
      shadowBlur: 12,
      shadowOffsetX: 2,
      shadowOffsetY: 5,
      shadowOpacity: 85,
      useBg: false,
      bgColor: "#000000",
      bgOpacity: 60,
    },
  },
  "clean-box": {
    label: "กล่องดำมินิมอล",
    style: {
      fontFamily: "Prompt",
      fontSize: 28,
      useColor: true,
      textColor: "#FFFFFF",
      useStroke: false,
      strokeColor: "#000000",
      strokeWidth: 2,
      useShadow: false,
      shadowColor: "#000000",
      shadowBlur: 6,
      shadowOffsetX: 0,
      shadowOffsetY: 2,
      shadowOpacity: 60,
      useBg: true,
      bgColor: "#000000",
      bgOpacity: 72,
    },
  },
  "neon-pop": {
    label: "นีออนโซเชียล",
    style: {
      fontFamily: "Kanit",
      fontSize: 32,
      useColor: true,
      textColor: "#FFFFFF",
      useStroke: true,
      strokeColor: "#6366F1",
      strokeWidth: 4,
      useShadow: true,
      shadowColor: "#EC4899",
      shadowBlur: 18,
      shadowOffsetX: 0,
      shadowOffsetY: 4,
      shadowOpacity: 90,
      useBg: false,
      bgColor: "#111827",
      bgOpacity: 50,
    },
  },
  "cinema-clean": {
    label: "คลีนเงาธรรมชาติ",
    style: {
      fontFamily: "Noto Sans Thai",
      fontSize: 28,
      useColor: false,
      textColor: "#FFFFFF",
      useStroke: false,
      strokeColor: "#000000",
      strokeWidth: 2,
      useShadow: true,
      shadowColor: "#000000",
      shadowBlur: 14,
      shadowOffsetX: 0,
      shadowOffsetY: 3,
      shadowOpacity: 90,
      useBg: false,
      bgColor: "#000000",
      bgOpacity: 50,
    },
  },
};

export const ASPECT_RESOLUTIONS = {
  "1:1": { width: 1080, height: 1080, label: "1:1 (Square)" },
  "4:5": { width: 1080, height: 1350, label: "4:5 (IG Portrait)" },
  "9:16": { width: 1080, height: 1920, label: "9:16 (TikTok / Reels)" },
  "16:9": { width: 1920, height: 1080, label: "16:9 (YouTube)" },
};

export function pad2(n) {
  return String(Math.floor(Math.max(0, n))).padStart(2, "0");
}

export function pad3(n) {
  return String(Math.floor(Math.max(0, n))).padStart(3, "0");
}

export function formatSrtTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const totalMs = Math.round(safe * 1000);
  const hours = Math.floor(totalMs / 3600000);
  const minutes = Math.floor((totalMs % 3600000) / 60000);
  const seconds = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)},${pad3(ms)}`;
}

export function formatAssTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const totalCs = Math.round(safe * 100);
  const hours = Math.floor(totalCs / 360000);
  const minutes = Math.floor((totalCs % 360000) / 6000);
  const seconds = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${hours}:${pad2(minutes)}:${pad2(seconds)}.${pad2(cs)}`;
}

export function formatDisplayTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const totalCs = Math.round(safe * 100);
  const hours = Math.floor(totalCs / 360000);
  const minutes = Math.floor((totalCs % 360000) / 6000);
  const seconds = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  if (hours > 0) {
    return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}.${pad2(cs)}`;
  }
  return `${pad2(minutes)}:${pad2(seconds)}.${pad2(cs)}`;
}

export function parseTimeInput(str, fallback = 0) {
  const cleaned = String(str || "")
    .trim()
    .replace(",", ".");
  if (!cleaned) return fallback;
  if (/^\d+(\.\d+)?$/.test(cleaned)) {
    return Math.max(0, parseFloat(cleaned));
  }
  const parts = cleaned.split(":").map((p) => parseFloat(p));
  if (parts.some((p) => Number.isNaN(p))) return fallback;
  if (parts.length === 2) {
    return Math.max(0, parts[0] * 60 + parts[1]);
  }
  if (parts.length === 3) {
    return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  return fallback;
}

/**
 * Segment Thai & English text into words using native Intl.Segmenter
 */
const thaiSegmenter =
  typeof Intl !== "undefined" && Intl.Segmenter
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;

export function segmentWords(text) {
  const clean = String(text || "").trim();
  if (!clean) return [];
  if (thaiSegmenter) {
    const tokens = [];
    for (const seg of thaiSegmenter.segment(clean)) {
      if (seg.isWordLike) {
        tokens.push(seg.segment);
      }
    }
    return tokens;
  }
  return clean.split(/\s+/).filter(Boolean);
}

export function countWords(text) {
  return segmentWords(text).length;
}

/**
 * Re-split & regroup subtitle cues so every line is natural & max 2-5 words
 */
export function rebalanceSubtitles(subtitles, maxWords = 4) {
  const limit = Math.max(2, Math.min(5, Number(maxWords) || 4));
  const cleanCues = subtitles.filter((c) => String(c.text || "").trim().length > 0);
  if (cleanCues.length === 0) return [];

  // Step 1: Merge contiguous cues (small gap <= 0.45s) into speech phrases first
  // so increasing limit (e.g. 2 -> 5 words) regroups cleanly, and decreasing (5 -> 2) splits cleanly
  const phrases = [];
  for (const cue of cleanCues) {
    const start = Number(cue.start) || 0;
    const end = Math.max(start + 0.2, Number(cue.end) || start + 1.5);
    const text = String(cue.text || "").trim();
    const prev = phrases[phrases.length - 1];
    if (prev && start - prev.end <= 0.45) {
      const needsSpace = /[A-Za-z0-9]$/.test(prev.text) && /^[A-Za-z0-9]/.test(text);
      prev.text = prev.text + (needsSpace ? " " : " ") + text;
      prev.end = Math.max(prev.end, end);
    } else {
      phrases.push({ start, end, text });
    }
  }

  const result = [];
  let seq = 1;

  // Step 2: Split each phrase into natural chunks of up to `limit` words
  for (const phrase of phrases) {
    const cleanText = phrase.text.replace(/\s+/g, " ").trim();
    let chunks = [];

    if (thaiSegmenter) {
      const segments = Array.from(thaiSegmenter.segment(cleanText));
      let currentChunk = "";
      let currentWordCount = 0;

      for (const seg of segments) {
        if (seg.isWordLike) {
          if (currentWordCount >= limit && currentChunk.trim()) {
            chunks.push(currentChunk.trim());
            currentChunk = seg.segment;
            currentWordCount = 1;
          } else {
            currentChunk += seg.segment;
            currentWordCount += 1;
          }
        } else {
          currentChunk += seg.segment;
        }
      }
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
      }
      // Balance trailing 1-word orphan if limit >= 3
      if (limit >= 3 && chunks.length >= 2 && countWords(chunks[chunks.length - 1]) === 1) {
        const last = chunks.pop();
        const prev = chunks.pop();
        const combined = prev + (/[A-Za-z0-9]$/.test(prev) ? " " : "") + last;
        if (countWords(combined) <= limit) {
          chunks.push(combined);
        } else {
          chunks.push(prev, last);
        }
      }
    } else {
      const words = cleanText.split(/\s+/).filter(Boolean);
      for (let i = 0; i < words.length; i += limit) {
        chunks.push(words.slice(i, i + limit).join(" "));
      }
    }

    if (chunks.length <= 1) {
      result.push({
        id: `cue_${Date.now()}_${seq++}`,
        start: Number(phrase.start.toFixed(2)),
        end: Number(phrase.end.toFixed(2)),
        text: chunks[0] || cleanText,
      });
      continue;
    }

    const totalDuration = Math.max(0.4, phrase.end - phrase.start);
    const totalChars = chunks.reduce((acc, c) => acc + Math.max(1, c.length), 0);

    let cursor = phrase.start;
    chunks.forEach((chunk, idx) => {
      const ratio = Math.max(1, chunk.length) / totalChars;
      const chunkEnd =
        idx === chunks.length - 1 ? phrase.end : Number((cursor + totalDuration * ratio).toFixed(2));
      result.push({
        id: `cue_${Date.now()}_${seq++}`,
        start: Number(cursor.toFixed(2)),
        end: Math.max(Number((cursor + 0.2).toFixed(2)), chunkEnd),
        text: chunk,
      });
      cursor = chunkEnd;
    });
  }

  return result;
}

/**
 * Generate standard .SRT text
 */
export function generateSRT(subtitles) {
  return subtitles
    .filter((s) => String(s.text || "").trim().length > 0)
    .map((cue, idx) => {
      const start = formatSrtTime(cue.start);
      const end = formatSrtTime(Math.max(cue.end, cue.start + 0.2));
      return `${idx + 1}\n${start} --> ${end}\n${cue.text.trim()}`;
    })
    .join("\n\n") + "\n";
}

/**
 * Convert #RRGGBB + alpha(0..100 opacity) into ASS &HAABBGGRR format
 * Note: In ASS, 00 = fully opaque, FF = fully transparent
 */
export function hexToAssColor(hex, opacityPercent = 100) {
  const clean = String(hex || "#FFFFFF").replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "F").slice(0, 6);
  const r = full.slice(0, 2).toUpperCase();
  const g = full.slice(2, 4).toUpperCase();
  const b = full.slice(4, 6).toUpperCase();
  const clamped = Math.max(0, Math.min(100, Number(opacityPercent)));
  const alphaByte = Math.round(((100 - clamped) / 100) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();
  return `&H${alphaByte}${b}${g}${r}`;
}

/**
 * Generate styled .ASS (Advanced SubStation Alpha) preserving CapCut styles & frame resolution
 */
export function generateASS(subtitles, styleInput = {}, title = "Auto Subtitle Studio") {
  const st = { ...DEFAULT_STYLE, ...styleInput };
  const res = ASPECT_RESOLUTIONS[st.aspectRatio] || ASPECT_RESOLUTIONS["9:16"];

  // Scale preview font size cleanly to 1080p/1920p PlayRes (supports 0px)
  const scaleFactor = res.width / 360;
  const rawFontSize = st.fontSize === 0 ? 0 : Math.max(0, Number(st.fontSize) || 30);
  const assFontSize = Math.round(rawFontSize * scaleFactor * 0.85);

  const primaryColour = hexToAssColor(st.useColor ? st.textColor : "#FFFFFF", 100);
  const outlineColour = st.useBg
    ? hexToAssColor(st.bgColor, st.bgOpacity)
    : hexToAssColor(st.useStroke ? st.strokeColor : "#000000", 100);
  const backColour = st.useBg
    ? hexToAssColor(st.bgColor, st.bgOpacity)
    : hexToAssColor(st.useShadow ? st.shadowColor : "#000000", st.useShadow ? st.shadowOpacity : 0);

  // BorderStyle: 1 = Outline + Drop Shadow, 3 = Opaque/Translucent Background Box
  const borderStyle = st.useBg ? 3 : 1;
  const outlineWidth = st.useBg
    ? Math.max(6, Math.round(scaleFactor * 5))
    : st.useStroke
    ? Number((Number(st.strokeWidth || 3) * (scaleFactor * 0.55)).toFixed(1))
    : 0;
  const shadowDepth = st.useShadow
    ? Number((Math.max(1, Math.hypot(st.shadowOffsetX || 2, st.shadowOffsetY || 4)) * (scaleFactor * 0.45)).toFixed(1))
    : 0;

  const alignment = st.position === "top" ? 8 : st.position === "middle" ? 5 : 2;
  const marginV = Math.round(res.height * (st.position === "middle" ? 0.04 : 0.1));
  const marginH = Math.round(res.width * 0.06);

  const header = [
    "[Script Info]",
    `Title: ${title}`,
    "ScriptType: v4.00+",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    `PlayResX: ${res.width}`,
    `PlayResY: ${res.height}`,
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${st.fontFamily},${assFontSize},${primaryColour},&H000000FF,${outlineColour},${backColour},-1,0,0,0,100,100,0,0,${borderStyle},${outlineWidth},${shadowDepth},${alignment},${marginH},${marginH},${marginV},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ];

  const events = subtitles
    .filter((s) => String(s.text || "").trim().length > 0)
    .map((cue) => {
      const start = formatAssTime(cue.start);
      const end = formatAssTime(Math.max(cue.end, cue.start + 0.2));
      const safeText = cue.text.trim().replace(/\r?\n/g, "\\N");
      return `Dialogue: 0,${start},${end},Default,,0,0,0,,${safeText}`;
    });

  return [...header, ...events, ""].join("\n");
}

export function hexToRgba(hex, opacityPercent = 100) {
  const clean = String(hex || "#000000").replace("#", "");
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.padEnd(6, "0").slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  const a = Math.max(0, Math.min(1, Number(opacityPercent) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(2)})`;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatThaiDateTime(isoString) {
  if (!isoString) return "-";
  try {
    const d = new Date(isoString);
    return new Intl.DateTimeFormat("th-TH", {
      timeZone: "Asia/Bangkok",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(d);
  } catch {
    return isoString;
  }
}

export const SAMPLE_SUBTITLES = [
  { id: "sample_1", start: 0.0, end: 1.6, text: "สวัสดีครับทุกคน" },
  { id: "sample_2", start: 1.6, end: 3.3, text: "วันนี้เรามาทำซับ" },
  { id: "sample_3", start: 3.3, end: 5.1, text: "แบบอัตโนมัติง่าย ๆ กัน" },
  { id: "sample_4", start: 5.1, end: 6.9, text: "แบ่งคำสามสี่คำพอดี" },
  { id: "sample_5", start: 6.9, end: 8.8, text: "อ่านง่ายรู้เรื่องทันที" },
  { id: "sample_6", start: 8.8, end: 10.7, text: "ปรับสีขอบเงาเหมือน CapCut" },
  { id: "sample_7", start: 10.7, end: 12.6, text: "กดบันทึกแล้วโหลดเลย!" },
];
