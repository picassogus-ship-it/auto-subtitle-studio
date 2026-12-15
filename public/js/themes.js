/**
 * Dynamic Thai & International Festival Theme Engine
 * Automatically switches Welcome Page design by date/festival (Asia/Bangkok)
 * Special permanent rule: January 23 every year = Creator's Birthday!
 */

const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

const THAI_WEEKDAYS = [
  "อาทิตย์",
  "จันทร์",
  "อังคาร",
  "พุธ",
  "พฤหัสบดี",
  "ศุกร์",
  "เสาร์",
];

// Accurate Lunar Dates (YYYY-MM-DD) for Chinese New Year & Loy Krathong (2025-2035)
const CHINESE_NEW_YEAR_DATES = {
  2025: "2025-01-29",
  2026: "2026-02-17",
  2027: "2027-02-06",
  2028: "2028-01-26",
  2029: "2029-02-13",
  2030: "2030-02-03",
  2031: "2031-01-23",
  2032: "2032-02-11",
  2033: "2033-01-31",
  2034: "2034-02-19",
  2035: "2035-02-08",
};

const LOY_KRATHONG_DATES = {
  2025: "2025-11-05",
  2026: "2026-11-24",
  2027: "2027-11-13",
  2028: "2028-11-01",
  2029: "2029-11-20",
  2030: "2030-11-09",
  2031: "2031-11-28",
  2032: "2032-11-16",
  2033: "2033-11-06",
  2034: "2034-11-25",
  2035: "2035-11-14",
};

export const FESTIVAL_THEMES = {
  "creator-birthday": {
    id: "creator-birthday",
    category: "วันพิเศษประจำปี",
    themeName: "วันเกิดผู้สร้างระบบ (23 มกราคม)",
    themeDescription:
      "ธีมฉลองวันคล้ายวันเกิด 23 มกราคม ของผู้สร้างระบบ Auto Subtitle Studio",
    emoji: "🎂",
    eyebrow: "HAPPY BIRTHDAY CREATOR • 23 มกราคม",
    headline: "สุขสันต์วันเกิดนะผู้สร้างระบบ! 🎉",
    subheadline:
      "วันนี้ 23 มกราคม เป็นวันสุดพิเศษของคุณในฐานะคนสร้างระบบนี้ขึ้นมา ขอให้มีความสุขมาก ๆ สุขภาพแข็งแรง ไอเดียสร้างสรรค์พุ่งกระฉูด และผลงานปังทุกคลิปตลอดปีนี้เลยนะ!",
    ctaGlow: "linear-gradient(135deg, #f59e0b 0%, #ec4899 52%, #8b5cf6 100%)",
    bgGradient:
      "radial-gradient(circle at 20% 20%, #4c1d95 0%, transparent 45%), radial-gradient(circle at 82% 24%, #9d174d 0%, transparent 42%), radial-gradient(circle at 50% 85%, #78350f 0%, transparent 48%), linear-gradient(160deg, #120921 0%, #1c1030 50%, #140c1f 100%)",
    orb1: "rgba(251, 191, 36, 0.36)",
    orb2: "rgba(236, 72, 153, 0.34)",
    orb3: "rgba(139, 92, 246, 0.34)",
    accent: "#fbbf24",
    accentText: "#fde68a",
    particleType: "confetti",
    particleColors: ["#fbbf24", "#f472b6", "#a78bfa", "#34d399", "#38bdf8", "#ffffff"],
  },

  "new-year": {
    id: "new-year",
    category: "เทศกาลสำคัญ",
    themeName: "วันขึ้นปีใหม่ (Happy New Year)",
    themeDescription: "ธีมเฉลิมฉลองต้อนรับปีใหม่ พร้อมพลุแสงทองแห่งการเริ่มต้นใหม่",
    emoji: "🎆",
    eyebrow: "HAPPY NEW YEAR • สวัสดีปีใหม่",
    headline: "เริ่มต้นปีใหม่ ด้วยคอนเทนต์สุดปัง ✨",
    subheadline:
      "สวัสดีปีใหม่! พร้อมเปลี่ยนทุกไฟล์เสียงและวิดีโอให้เป็นซับไตเติลอ่านง่าย สวยคมระดับมืออาชีพแล้วหรือยัง?",
    ctaGlow: "linear-gradient(135deg, #fbbf24 0%, #f97316 50%, #6366f1 100%)",
    bgGradient:
      "radial-gradient(circle at 18% 22%, #312e81 0%, transparent 48%), radial-gradient(circle at 84% 18%, #78350f 0%, transparent 42%), linear-gradient(160deg, #070b1a 0%, #111834 55%, #0c1022 100%)",
    orb1: "rgba(251, 191, 36, 0.3)",
    orb2: "rgba(99, 102, 241, 0.34)",
    orb3: "rgba(249, 115, 22, 0.25)",
    accent: "#fbbf24",
    accentText: "#fef08a",
    particleType: "fireworks",
    particleColors: ["#fde047", "#fb923c", "#93c5fd", "#ffffff", "#f472b6"],
  },

  "chinese-new-year": {
    id: "chinese-new-year",
    category: "เทศกาลสำคัญ",
    themeName: "เทศกาลตรุษจีน (Chinese New Year)",
    themeDescription: "ธีมโคมไฟสีแดงมงคลและประกายทอง ต้อนรับความเฮงในเทศกาลตรุษจีน",
    emoji: "🏮",
    eyebrow: "ซินเจียยู่อี่ ซินนี้ฮวดไช้ • ตรุษจีน",
    headline: "เฮง ๆ ปัง ๆ ตลอดปีใหม่จีน 🏮",
    subheadline:
      "ขอให้คลิปไวรัล งานไหลมาเทมา ตัดต่อไวทันใจ พร้อมซับสวย ๆ ดึงดูดทุกสายตาตั้งแต่เฟรมแรก",
    ctaGlow: "linear-gradient(135deg, #ef4444 0%, #f59e0b 100%)",
    bgGradient:
      "radial-gradient(circle at 22% 18%, #991b1b 0%, transparent 48%), radial-gradient(circle at 82% 75%, #92400e 0%, transparent 46%), linear-gradient(155deg, #1f0507 0%, #3b080c 52%, #1c0507 100%)",
    orb1: "rgba(239, 68, 68, 0.35)",
    orb2: "rgba(245, 158, 11, 0.32)",
    orb3: "rgba(220, 38, 38, 0.25)",
    accent: "#fbbf24",
    accentText: "#fde68a",
    particleType: "lanterns",
    particleColors: ["#ef4444", "#fbbf24", "#f97316", "#fde047"],
  },

  valentine: {
    id: "valentine",
    category: "เทศกาลสำคัญ",
    themeName: "วันวาเลนไทน์ (Valentine's Day)",
    themeDescription: "ธีมกลีบกุหลาบและแสงสีชมพูอบอุ่น ต้อนรับเทศกาลแห่งความรัก 14 กุมภาพันธ์",
    emoji: "💖",
    eyebrow: "HAPPY VALENTINE'S DAY • 14 กุมภาพันธ์",
    headline: "ส่งต่อเรื่องราวสุดละมุน ด้วยซับที่ใช่ 💕",
    subheadline:
      "เทศกาลแห่งความรักปีนี้ ให้ทุกคำพูดในวิดีโอสื่ออารมณ์ได้ชัดและน่าดูยิ่งกว่าเดิม",
    ctaGlow: "linear-gradient(135deg, #ec4899 0%, #f43f5e 55%, #fb7185 100%)",
    bgGradient:
      "radial-gradient(circle at 16% 24%, #831843 0%, transparent 46%), radial-gradient(circle at 84% 72%, #881337 0%, transparent 45%), linear-gradient(160deg, #1b0814 0%, #2b0c1e 52%, #170712 100%)",
    orb1: "rgba(244, 114, 182, 0.34)",
    orb2: "rgba(251, 113, 133, 0.3)",
    orb3: "rgba(236, 72, 153, 0.26)",
    accent: "#f472b6",
    accentText: "#fbcfe8",
    particleType: "petals",
    particleColors: ["#f472b6", "#fb7185", "#fda4af", "#fbcfe8", "#ffffff"],
  },

  songkran: {
    id: "songkran",
    category: "เทศกาลไทย",
    themeName: "เทศกาลสงกรานต์ (Songkran Festival)",
    themeDescription: "ธีมละอองน้ำเย็นฉ่ำและโทนสีฟ้าสดใส ต้อนรับปีใหม่ไทย 13–15 เมษายน",
    emoji: "💦",
    eyebrow: "สุขสันต์วันสงกรานต์ • ปีใหม่ไทย",
    headline: "สดชื่นรับสงกรานต์ ทำซับไวลื่นปรื๊ด 💦",
    subheadline:
      "สุขสันต์วันปีใหม่ไทย! เปลี่ยนฟุตเทจเที่ยวสงกรานต์ให้กลายเป็นคลิปพร้อมซับสวย ๆ แชร์ลงโซเชียลได้ในไม่กี่วินาที",
    ctaGlow: "linear-gradient(135deg, #06b6d4 0%, #3b82f6 55%, #10b981 100%)",
    bgGradient:
      "radial-gradient(circle at 20% 20%, #0e7490 0%, transparent 46%), radial-gradient(circle at 82% 76%, #1d4ed8 0%, transparent 44%), linear-gradient(160deg, #051624 0%, #08263b 52%, #061826 100%)",
    orb1: "rgba(34, 211, 238, 0.34)",
    orb2: "rgba(59, 130, 246, 0.32)",
    orb3: "rgba(52, 211, 153, 0.25)",
    accent: "#38bdf8",
    accentText: "#bae6fd",
    particleType: "droplets",
    particleColors: ["#38bdf8", "#22d3ee", "#bae6fd", "#67e8f9", "#ffffff"],
  },

  "mothers-day": {
    id: "mothers-day",
    category: "วันสำคัญไทย",
    themeName: "วันแม่แห่งชาติ (12 สิงหาคม)",
    themeDescription: "ธีมสีฟ้าวันแม่และกลีบดอกมะลิขาวบริสุทธิ์ เนื่องในวันแม่แห่งชาติ 12 สิงหาคม",
    emoji: "🤍",
    eyebrow: "วันแม่แห่งชาติ • 12 สิงหาคม",
    headline: "เก็บทุกคำพูดอบอุ่น ไว้ในความทรงจำ 🤍",
    subheadline:
      "สร้างซับไตเติลที่นุ่มนวลและอ่านง่าย สำหรับวิดีโอเรื่องราวพิเศษของคุณในวันแม่ปีนี้",
    ctaGlow: "linear-gradient(135deg, #38bdf8 0%, #60a5fa 55%, #818cf8 100%)",
    bgGradient:
      "radial-gradient(circle at 22% 20%, #0369a1 0%, transparent 46%), radial-gradient(circle at 80% 78%, #1e40af 0%, transparent 44%), linear-gradient(160deg, #071426 0%, #0d2240 52%, #081528 100%)",
    orb1: "rgba(125, 211, 252, 0.34)",
    orb2: "rgba(255, 255, 255, 0.22)",
    orb3: "rgba(96, 165, 250, 0.28)",
    accent: "#7dd3fc",
    accentText: "#e0f2fe",
    particleType: "petals",
    particleColors: ["#ffffff", "#e0f2fe", "#7dd3fc", "#bae6fd"],
  },

  halloween: {
    id: "halloween",
    category: "เทศกาลสำคัญ",
    themeName: "เทศกาลฮาโลวีน (Halloween)",
    themeDescription: "ธีมค่ำคืนสีม่วงลึกลับและแสงส้มฟักทอง ต้อนรับค่ำคืนฮาโลวีน 31 ตุลาคม",
    emoji: "🎃",
    eyebrow: "HAPPY HALLOWEEN • 31 ตุลาคม",
    headline: "ค่ำคืนสุดหลอน แต่ทำซับง่ายไม่หลอน 🎃",
    subheadline:
      "จะคลิปเล่าเรื่องผีหรือคอนเทนต์ธีมฮาโลวีน ก็ใส่ซับสไตล์เท่ ๆ เงาคมชัดแบบ CapCut ได้ทันที",
    ctaGlow: "linear-gradient(135deg, #f97316 0%, #a855f7 100%)",
    bgGradient:
      "radial-gradient(circle at 20% 22%, #581c87 0%, transparent 46%), radial-gradient(circle at 82% 74%, #9a3412 0%, transparent 44%), linear-gradient(160deg, #10071a 0%, #1d0c2c 52%, #12081b 100%)",
    orb1: "rgba(249, 115, 22, 0.32)",
    orb2: "rgba(168, 85, 247, 0.34)",
    orb3: "rgba(234, 88, 12, 0.24)",
    accent: "#fb923c",
    accentText: "#fed7aa",
    particleType: "orbs",
    particleColors: ["#fb923c", "#c084fc", "#fde047", "#f97316"],
  },

  "loy-krathong": {
    id: "loy-krathong",
    category: "เทศกาลไทย",
    themeName: "เทศกาลลอยกระทง (Loy Krathong)",
    themeDescription: "ธีมโคมลอยแสงเทียนอุ่นบนท้องฟ้ายามคืนวันเพ็ญเดือนสิบสอง",
    emoji: "🪔",
    eyebrow: "สุขสันต์วันลอยกระทง • คืนเพ็ญเดือน 12",
    headline: "คืนจันทร์เต็มดวง กับไอเดียที่เปล่งประกาย 🪔",
    subheadline:
      "ลอยความยุ่งยากในการพิมพ์ซับเองทิ้งไป ให้ AI ช่วยถอดเสียงและแบ่งคำสวย ๆ ให้อัตโนมัติ",
    ctaGlow: "linear-gradient(135deg, #f59e0b 0%, #ea580c 55%, #6366f1 100%)",
    bgGradient:
      "radial-gradient(circle at 50% 15%, #78350f 0%, transparent 45%), radial-gradient(circle at 20% 80%, #1e1b4b 0%, transparent 48%), linear-gradient(160deg, #070b1e 0%, #131736 55%, #0c1024 100%)",
    orb1: "rgba(251, 191, 36, 0.34)",
    orb2: "rgba(249, 115, 22, 0.26)",
    orb3: "rgba(99, 102, 241, 0.3)",
    accent: "#fbbf24",
    accentText: "#fef3c7",
    particleType: "lanterns",
    particleColors: ["#fbbf24", "#f59e0b", "#fde68a", "#fb923c"],
  },

  "fathers-day": {
    id: "fathers-day",
    category: "วันสำคัญไทย",
    themeName: "วันพ่อแห่งชาติ (5 ธันวาคม)",
    themeDescription: "ธีมสีเหลืองทองอบอุ่น เนื่องในวันพ่อแห่งชาติ 5 ธันวาคม",
    emoji: "💛",
    eyebrow: "วันพ่อแห่งชาติ • 5 ธันวาคม",
    headline: "แสงทองอบอุ่น แห่งวันสำคัญ 💛",
    subheadline:
      "สร้างคำบรรยายวิดีโออย่างประณีต อ่านง่ายสบายตา พร้อมดาวน์โหลดใช้งานได้ทันทีทุกอุปกรณ์",
    ctaGlow: "linear-gradient(135deg, #eab308 0%, #f59e0b 55%, #fbbf24 100%)",
    bgGradient:
      "radial-gradient(circle at 24% 20%, #854d0e 0%, transparent 48%), radial-gradient(circle at 80% 78%, #713f12 0%, transparent 44%), linear-gradient(160deg, #141006 0%, #241b09 52%, #141007 100%)",
    orb1: "rgba(250, 204, 21, 0.34)",
    orb2: "rgba(245, 158, 11, 0.28)",
    orb3: "rgba(253, 224, 71, 0.22)",
    accent: "#facc15",
    accentText: "#fef08a",
    particleType: "sparks",
    particleColors: ["#facc15", "#fde047", "#fbbf24", "#ffffff"],
  },

  christmas: {
    id: "christmas",
    category: "เทศกาลสำคัญ",
    themeName: "เทศกาลคริสต์มาส (Christmas)",
    themeDescription: "ธีมหิมะโปรยปราย สีเขียวมรกต และแสงไฟคริสต์มาสสุดอบอุ่นส่งท้ายปี",
    emoji: "🎄",
    eyebrow: "MERRY CHRISTMAS • เทศกาลคริสต์มาส",
    headline: "สุขสันต์วันคริสต์มาส พร้อมลุยงานสร้างซับ! 🎄",
    subheadline:
      "หิมะโปรยปรายปลายปีแบบนี้ มาทำคลิปคริสต์มาสพร้อมซับไตเติลสวยเป๊ะแบบมือโปรกันเถอะ",
    ctaGlow: "linear-gradient(135deg, #ef4444 0%, #16a34a 55%, #f59e0b 100%)",
    bgGradient:
      "radial-gradient(circle at 20% 20%, #14532d 0%, transparent 48%), radial-gradient(circle at 82% 76%, #7f1d1d 0%, transparent 44%), linear-gradient(160deg, #071710 0%, #0f291c 52%, #180c0d 100%)",
    orb1: "rgba(34, 197, 94, 0.3)",
    orb2: "rgba(239, 68, 68, 0.3)",
    orb3: "rgba(251, 191, 36, 0.26)",
    accent: "#4ade80",
    accentText: "#bbf7d0",
    particleType: "snow",
    particleColors: ["#ffffff", "#e2e8f0", "#fef08a", "#bbf7d0"],
  },

  "year-end": {
    id: "year-end",
    category: "เทศกาลสำคัญ",
    themeName: "เทศกาลส่งท้ายปีเก่า (Year-End Countdown)",
    themeDescription: "ธีมประกายแชมเปญและแสงไฟนับถอยหลังส่งท้ายปีเก่าต้อนรับปีใหม่",
    emoji: "🥂",
    eyebrow: "YEAR-END COUNTDOWN • ส่งท้ายปีเก่า",
    headline: "ปิดจบปีนี้ด้วยคอนเทนต์ระดับท็อป 🥂",
    subheadline:
      "โค้งสุดท้ายของปีแล้ว มารวมคลิปไฮไลต์พร้อมซับสวย ๆ ให้เสร็จไวแบบไม่ต้องเหนื่อยพิมพ์เอง",
    ctaGlow: "linear-gradient(135deg, #fbbf24 0%, #a855f7 55%, #38bdf8 100%)",
    bgGradient:
      "radial-gradient(circle at 18% 22%, #4c1d95 0%, transparent 46%), radial-gradient(circle at 84% 72%, #78350f 0%, transparent 44%), linear-gradient(160deg, #090918 0%, #14132e 52%, #0d0c1d 100%)",
    orb1: "rgba(251, 191, 36, 0.3)",
    orb2: "rgba(168, 85, 247, 0.32)",
    orb3: "rgba(56, 189, 248, 0.26)",
    accent: "#fbbf24",
    accentText: "#fde68a",
    particleType: "fireworks",
    particleColors: ["#fde68a", "#c084fc", "#38bdf8", "#ffffff"],
  },

  // Daily dynamic living themes (for regular days)
  "daily-morning": {
    id: "daily-morning",
    category: "ธีมประจำวัน",
    themeName: "ยามเช้าสดใส (Morning Breeze)",
    themeDescription: "ธีมประจำวันช่วงเช้า โทนแสงอาทิตย์อ่อนและท้องฟ้าโปร่ง เพิ่มพลังก่อนเริ่มงาน",
    emoji: "🌅",
    eyebrow: "GOOD MORNING STUDIO • ยามเช้าสดใส",
    headline: "เช้านี้พร้อมเปลี่ยนเสียง เป็นซับสุดปัง ☀️",
    subheadline:
      "อัปโหลดไฟล์เสียงหรือวิดีโอ ปรับแต่งสไตล์แบบ CapCut แล้วดาวน์โหลด .SRT / .ASS ได้ครบในที่เดียว",
    ctaGlow: "linear-gradient(135deg, #f97316 0%, #ec4899 50%, #6366f1 100%)",
    bgGradient:
      "radial-gradient(circle at 18% 22%, #9a3412 0%, transparent 46%), radial-gradient(circle at 82% 24%, #1d4ed8 0%, transparent 46%), linear-gradient(160deg, #0d1324 0%, #18213a 52%, #13162a 100%)",
    orb1: "rgba(251, 146, 60, 0.32)",
    orb2: "rgba(56, 189, 248, 0.28)",
    orb3: "rgba(244, 114, 182, 0.24)",
    accent: "#fb923c",
    accentText: "#fed7aa",
    particleType: "sparks",
    particleColors: ["#fed7aa", "#bae6fd", "#ffffff", "#fbcfe8"],
  },

  "daily-afternoon": {
    id: "daily-afternoon",
    category: "ธีมประจำวัน",
    themeName: "ยามบ่ายสร้างสรรค์ (Creative Daylight)",
    themeDescription: "ธีมประจำวันช่วงบ่าย โทนฟ้าครามและมิ้นต์สดชื่น ช่วยให้โฟกัสกับงานตัดต่อได้เต็มที่",
    emoji: "✨",
    eyebrow: "CREATIVE DAYLIGHT • ยามบ่ายสร้างสรรค์",
    headline: "สร้าง Auto Subtitle ไวและสวยกว่าเดิม ✨",
    subheadline:
      "รองรับทั้ง .mp3 .mp4 .MOV .HEVC แบ่งคำ 3-4 คำอ่านง่าย พร้อมพรีวิวทุกขนาดโซเชียลมีเดีย",
    ctaGlow: "linear-gradient(135deg, #06b6d4 0%, #6366f1 55%, #8b5cf6 100%)",
    bgGradient:
      "radial-gradient(circle at 18% 22%, #0e7490 0%, transparent 46%), radial-gradient(circle at 82% 76%, #3730a3 0%, transparent 46%), linear-gradient(160deg, #081221 0%, #0f1f38 52%, #0c1428 100%)",
    orb1: "rgba(34, 211, 238, 0.3)",
    orb2: "rgba(99, 102, 241, 0.34)",
    orb3: "rgba(52, 211, 153, 0.24)",
    accent: "#38bdf8",
    accentText: "#bae6fd",
    particleType: "orbs",
    particleColors: ["#38bdf8", "#818cf8", "#34d399", "#ffffff"],
  },

  "daily-evening": {
    id: "daily-evening",
    category: "ธีมประจำวัน",
    themeName: "ยามเย็นสีทอง (Golden Sunset)",
    themeDescription: "ธีมประจำวันช่วงเย็น โทนแสงตะวันตกดินสีทองและม่วงอบอุ่น",
    emoji: "🌇",
    eyebrow: "GOLDEN HOUR • ยามเย็นสีทอง",
    headline: "ปั่นงานให้เสร็จไว ในแสงเย็นสุดชิล 🌇",
    subheadline:
      "ซิงก์งานข้ามเครื่องระหว่างคอมพิวเตอร์ iPad และโทรศัพท์ได้ทันที ไม่ต้องล็อกอินให้ยุ่งยาก",
    ctaGlow: "linear-gradient(135deg, #f59e0b 0%, #ec4899 55%, #8b5cf6 100%)",
    bgGradient:
      "radial-gradient(circle at 20% 24%, #9a3412 0%, transparent 46%), radial-gradient(circle at 82% 72%, #6b21a8 0%, transparent 46%), linear-gradient(160deg, #160c1d 0%, #24132e 52%, #170d1f 100%)",
    orb1: "rgba(251, 146, 60, 0.34)",
    orb2: "rgba(236, 72, 153, 0.3)",
    orb3: "rgba(139, 92, 246, 0.3)",
    accent: "#fb923c",
    accentText: "#fde68a",
    particleType: "sparks",
    particleColors: ["#fbbf24", "#f472b6", "#c084fc", "#ffffff"],
  },

  "daily-night": {
    id: "daily-night",
    category: "ธีมประจำวัน",
    themeName: "ค่ำคืนสตูดิโอ (Midnight Aurora)",
    themeDescription: "ธีมประจำวันช่วงค่ำ โทนออโรร่าสบายตาสำหรับสายครีเอเตอร์ที่ลุยงานยามดึก",
    emoji: "🌌",
    eyebrow: "MIDNIGHT STUDIO • ค่ำคืนสตูดิโอ",
    headline: "สตูดิโอสร้างซับคู่ใจ พร้อมลุยทุกโปรเจกต์ 🌌",
    subheadline:
      "เปลี่ยนเสียงพูดให้เป็นคำบรรยาย 3-4 คำอ่านลื่น ปรับขอบ เงา พื้นหลังสไตล์ CapCut ได้ดั่งใจ",
    ctaGlow: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #06b6d4 100%)",
    bgGradient:
      "radial-gradient(circle at 18% 22%, #312e81 0%, transparent 48%), radial-gradient(circle at 84% 74%, #155e75 0%, transparent 46%), linear-gradient(160deg, #070a14 0%, #0f1629 52%, #080c17 100%)",
    orb1: "rgba(99, 102, 241, 0.34)",
    orb2: "rgba(6, 182, 212, 0.28)",
    orb3: "rgba(168, 85, 247, 0.28)",
    accent: "#818cf8",
    accentText: "#c7d2fe",
    particleType: "orbs",
    particleColors: ["#818cf8", "#38bdf8", "#c084fc", "#ffffff"],
  },
};

export function getBangkokDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = {};
  for (const p of fmt.formatToParts(date)) {
    parts[p.type] = p.value;
  }
  const year = parseInt(parts.year, 10);
  const month = parseInt(parts.month, 10);
  const day = parseInt(parts.day, 10);
  const hour = parseInt(parts.hour, 10) % 24;
  const minute = parseInt(parts.minute, 10);

  // Get weekday in Bangkok
  const bangkokNoon = new Date(Date.UTC(year, month - 1, day, 5, 0, 0));
  const weekdayIndex = bangkokNoon.getUTCDay();

  return {
    year,
    month,
    day,
    hour,
    minute,
    buddhistYear: year + 543,
    thaiDateText: `วัน${THAI_WEEKDAYS[weekdayIndex]}ที่ ${day} ${THAI_MONTHS[month - 1]} ${year + 543}`,
    isoDate: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

function dayDiff(isoA, isoB) {
  if (!isoA || !isoB) return 999;
  const a = new Date(`${isoA}T00:00:00Z`).getTime();
  const b = new Date(`${isoB}T00:00:00Z`).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

export function resolveThemeForDate(date = new Date(), overrideThemeId = null) {
  const parts = getBangkokDateParts(date);

  if (overrideThemeId && FESTIVAL_THEMES[overrideThemeId]) {
    return {
      theme: FESTIVAL_THEMES[overrideThemeId],
      dateParts: parts,
      isPreview: true,
    };
  }

  const { year, month, day, hour, isoDate } = parts;

  // 1. HIGHEST PRIORITY: January 23 every year = Creator's Birthday!
  if (month === 1 && day === 23) {
    return { theme: FESTIVAL_THEMES["creator-birthday"], dateParts: parts, isPreview: false };
  }

  // 2. Fixed Thai & International Festivals
  if (month === 1 && day >= 1 && day <= 5) {
    return { theme: FESTIVAL_THEMES["new-year"], dateParts: parts, isPreview: false };
  }
  if (month === 2 && day >= 12 && day <= 15) {
    return { theme: FESTIVAL_THEMES["valentine"], dateParts: parts, isPreview: false };
  }
  if (month === 4 && day >= 11 && day <= 17) {
    return { theme: FESTIVAL_THEMES["songkran"], dateParts: parts, isPreview: false };
  }
  if (month === 8 && day === 12) {
    return { theme: FESTIVAL_THEMES["mothers-day"], dateParts: parts, isPreview: false };
  }
  if (month === 10 && day >= 27 && day <= 31) {
    return { theme: FESTIVAL_THEMES["halloween"], dateParts: parts, isPreview: false };
  }
  if (month === 12 && day === 5) {
    return { theme: FESTIVAL_THEMES["fathers-day"], dateParts: parts, isPreview: false };
  }
  if (month === 12 && day >= 20 && day <= 27) {
    return { theme: FESTIVAL_THEMES["christmas"], dateParts: parts, isPreview: false };
  }
  if (month === 12 && day >= 28 && day <= 31) {
    return { theme: FESTIVAL_THEMES["year-end"], dateParts: parts, isPreview: false };
  }

  // 3. Lunar Festivals (Chinese New Year & Loy Krathong)
  const cny = CHINESE_NEW_YEAR_DATES[year];
  if (cny && Math.abs(dayDiff(isoDate, cny)) <= 2) {
    return { theme: FESTIVAL_THEMES["chinese-new-year"], dateParts: parts, isPreview: false };
  }
  const lk = LOY_KRATHONG_DATES[year];
  if (lk && Math.abs(dayDiff(isoDate, lk)) <= 1) {
    return { theme: FESTIVAL_THEMES["loy-krathong"], dateParts: parts, isPreview: false };
  }

  // 4. Living Daily Themes (Morning / Afternoon / Evening / Night)
  if (hour >= 5 && hour < 12) {
    return { theme: FESTIVAL_THEMES["daily-morning"], dateParts: parts, isPreview: false };
  }
  if (hour >= 12 && hour < 17) {
    return { theme: FESTIVAL_THEMES["daily-afternoon"], dateParts: parts, isPreview: false };
  }
  if (hour >= 17 && hour < 20) {
    return { theme: FESTIVAL_THEMES["daily-evening"], dateParts: parts, isPreview: false };
  }
  return { theme: FESTIVAL_THEMES["daily-night"], dateParts: parts, isPreview: false };
}
