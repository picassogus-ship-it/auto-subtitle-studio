import { resolveThemeForDate } from "./themes.js";

const canvas = document.getElementById("living-canvas");
const ctx = canvas.getContext("2d");

let particles = [];
let currentTheme = null;
let animFrameId = null;
let pointer = { x: -9999, y: -9999 };

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function createParticles(theme) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isMobile = w < 640;
  const count =
    theme.particleType === "confetti"
      ? isMobile ? 48 : 85
      : theme.particleType === "snow"
      ? isMobile ? 45 : 80
      : isMobile ? 28 : 48;

  const colors = theme.particleColors || ["#818cf8", "#38bdf8", "#ffffff"];
  particles = Array.from({ length: count }, () => spawnParticle(theme.particleType, w, h, colors, true));
}

function spawnParticle(type, w, h, colors, randomY = false) {
  const color = colors[Math.floor(Math.random() * colors.length)];
  const base = {
    x: Math.random() * w,
    y: randomY ? Math.random() * h : type === "lanterns" ? h + 25 : -20,
    color,
    alpha: 0.35 + Math.random() * 0.6,
    phase: Math.random() * Math.PI * 2,
    rotation: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.08,
  };

  if (type === "confetti") {
    return {
      ...base,
      size: 6 + Math.random() * 7,
      vx: (Math.random() - 0.5) * 1.1,
      vy: 0.9 + Math.random() * 1.7,
      shape: Math.random() > 0.35 ? "rect" : "circle",
    };
  }
  if (type === "snow") {
    return {
      ...base,
      size: 2.2 + Math.random() * 4.2,
      vx: (Math.random() - 0.5) * 0.6,
      vy: 0.6 + Math.random() * 1.3,
    };
  }
  if (type === "lanterns") {
    return {
      ...base,
      size: 8 + Math.random() * 10,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -(0.35 + Math.random() * 0.75),
    };
  }
  if (type === "petals") {
    return {
      ...base,
      size: 5 + Math.random() * 7,
      vx: (Math.random() - 0.4) * 0.85,
      vy: 0.55 + Math.random() * 1.1,
    };
  }
  if (type === "droplets") {
    return {
      ...base,
      size: 3 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 0.45,
      vy: 1.4 + Math.random() * 2.2,
    };
  }
  if (type === "fireworks") {
    return {
      ...base,
      size: 2 + Math.random() * 3.5,
      vx: (Math.random() - 0.5) * 1.0,
      vy: -(0.3 + Math.random() * 1.1),
      twinkle: 0.03 + Math.random() * 0.05,
    };
  }
  // sparks / orbs
  return {
    ...base,
    size: type === "orbs" ? 4 + Math.random() * 8 : 2 + Math.random() * 3.2,
    vx: (Math.random() - 0.5) * 0.45,
    vy: (Math.random() - 0.5) * 0.45 - 0.12,
    twinkle: 0.02 + Math.random() * 0.03,
  };
}

function drawParticles() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);

  if (!currentTheme) return;
  const type = currentTheme.particleType;
  const colors = currentTheme.particleColors;

  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.phase += 0.025;
    p.rotation += p.rotSpeed;

    // Subtle wind/sway
    const sway = Math.sin(p.phase) * (type === "lanterns" || type === "petals" ? 0.55 : 0.25);
    p.x += p.vx + sway;
    p.y += p.vy;

    // Gentle cursor repulsion
    const dx = p.x - pointer.x;
    const dy = p.y - pointer.y;
    const distSq = dx * dx + dy * dy;
    if (distSq < 12000 && distSq > 1) {
      const push = 0.55 / Math.sqrt(distSq);
      p.x += dx * push * 2.4;
      p.y += dy * push * 2.4;
    }

    // Wrap around edges
    if (type === "lanterns" || type === "fireworks") {
      if (p.y < -30) particles[i] = spawnParticle(type, w, h, colors, false);
    } else if (type === "orbs" || type === "sparks") {
      if (p.y < -25) p.y = h + 20;
      if (p.y > h + 25) p.y = -20;
      if (p.x < -25) p.x = w + 20;
      if (p.x > w + 25) p.x = -20;
    } else {
      if (p.y > h + 30) particles[i] = spawnParticle(type, w, h, colors, false);
    }

    ctx.save();
    ctx.globalAlpha =
      p.twinkle != null ? Math.max(0.15, p.alpha * (0.55 + 0.45 * Math.sin(p.phase * 2))) : p.alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (type === "confetti") {
      ctx.fillStyle = p.color;
      if (p.shape === "rect") {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.58);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (type === "lanterns") {
      const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, p.size * 1.4);
      grad.addColorStop(0, "#fffbeb");
      grad.addColorStop(0.45, p.color);
      grad.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 0.72, p.size, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "petals") {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size * 0.55, p.size, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (type === "droplets") {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -p.size);
      ctx.quadraticCurveTo(p.size * 0.75, 0, 0, p.size);
      ctx.quadraticCurveTo(-p.size * 0.75, 0, 0, -p.size);
      ctx.fill();
    } else if (type === "orbs") {
      const grad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, p.size);
      grad.addColorStop(0, p.color);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  animFrameId = requestAnimationFrame(drawParticles);
}

function applyTheme(overrideId = null) {
  const { theme, dateParts, isPreview } = resolveThemeForDate(new Date(), overrideId);
  currentTheme = theme;

  document.documentElement.style.setProperty("--theme-accent", theme.accent);
  document.documentElement.style.setProperty("--theme-accent-text", theme.accentText);
  document.documentElement.style.setProperty("--theme-cta", theme.ctaGlow);

  document.getElementById("bg-layer").style.background = theme.bgGradient;
  document.getElementById("orb-1").style.background = theme.orb1;
  document.getElementById("orb-2").style.background = theme.orb2;
  document.getElementById("orb-3").style.background = theme.orb3;

  document.getElementById("date-text").textContent = dateParts.thaiDateText;
  document.getElementById("hero-emblem").textContent = theme.emoji;
  document.getElementById("hero-eyebrow").textContent = theme.eyebrow;
  document.getElementById("hero-title").textContent = theme.headline;
  document.getElementById("hero-subtitle").textContent = theme.subheadline;

  // Small caption telling the user exactly what today's theme or holiday is
  document.getElementById("theme-info-emoji").textContent = theme.emoji;
  document.getElementById("theme-info-title").textContent = `${
    isPreview ? "โหมดตัวอย่าง • " : ""
  }${theme.category}: ${theme.themeName}`;
  document.getElementById("theme-info-desc").textContent = theme.themeDescription;

  const resetBtn = document.getElementById("btn-reset-today");
  if (isPreview) {
    resetBtn.classList.remove("hidden");
  } else {
    resetBtn.classList.add("hidden");
  }

  createParticles(theme);
}

// Init
resizeCanvas();
applyTheme(null);
animFrameId = requestAnimationFrame(drawParticles);

window.addEventListener("resize", () => {
  resizeCanvas();
  if (currentTheme) createParticles(currentTheme);
});

window.addEventListener("pointermove", (e) => {
  pointer.x = e.clientX;
  pointer.y = e.clientY;
});

window.addEventListener("pointerleave", () => {
  pointer.x = -9999;
  pointer.y = -9999;
});

// Preview switcher so user can inspect Jan 23 Birthday or any festival anytime
const themeSelect = document.getElementById("theme-preview-select");
const resetBtn = document.getElementById("btn-reset-today");

themeSelect.addEventListener("change", () => {
  const val = themeSelect.value;
  applyTheme(val === "auto" ? null : val);
});

resetBtn.addEventListener("click", () => {
  themeSelect.value = "auto";
  applyTheme(null);
});
