/**
 * Render a 30s X.com-ready MP4 of the hydrogen orbital visualizer.
 *
 * Settings (user-specified):
 *   Density=2.4  Exposure=0.56  Clip=0.82  Quality=160
 *   Points×1k=400  (ISO unused — volume+points mode)
 *
 * Usage:
 *   node render_x_movie.mjs
 *   # requires: server on :8877, puppeteer-core, ffmpeg, Chrome
 */
import puppeteer from "puppeteer-core";
import { spawn, execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(__dirname, "film_frames");
const OUT_MP4 = path.join(__dirname, "hydrogen_orbitals_x_30s.mp4");
const URL = "http://127.0.0.1:8877/hydrogen_orbitals.html?film=1";
const CHROME =
  process.env.CHROME ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const FPS = 20; // smooth enough for X; 600 frames keeps render tractable
const DURATION = 30; // seconds
const TOTAL_FRAMES = FPS * DURATION; // 600

// Timeline: [t0, t1) in seconds → scene
// Covers n=1..6 with s, p, d examples + continuous 3D rotation + narration
const SCENES = [
  {
    t0: 0,
    t1: 3.5,
    n: 1,
    orb: "s",
    title: "The Hydrogen Atom",
    subtitle: "Electron orbitals from the exact Schrödinger solution — not cartoons.",
    narr:
      "What you are seeing is the true probability cloud of a single electron bound to a proton. " +
      "Color = phase of the wavefunction ψ (warm +, cool −). Brightness ∝ |ψ|².",
    meta: "n = 1 · 1s · ground state",
  },
  {
    t0: 3.5,
    t1: 7.5,
    n: 1,
    orb: "s",
    title: "1s — the ground state",
    subtitle: "Spherical. No nodes. Densest at the nucleus.",
    narr:
      "1s is the lowest-energy orbital (E = −13.6 eV). Probability falls smoothly with distance. " +
      "No preferred direction — full rotational symmetry.",
    meta: "n=1 · ℓ=0 · E=−13.6 eV · ⟨r⟩=1.5 a₀",
  },
  {
    t0: 7.5,
    t1: 12.0,
    n: 2,
    orb: "pz",
    title: "2p<sub>z</sub> — first angular structure",
    subtitle: "Two lobes, opposite phase, cut by a nodal plane.",
    narr:
      "With n=2 and ℓ=1 the electron prefers the z-axis. Warm and cool lobes mean ψ flips sign " +
      "across the dark nodal plane — that plane is where the electron is never found.",
    meta: "n=2 · 2p_z · ℓ=1 · angular nodes = 1",
  },
  {
    t0: 12.0,
    t1: 16.0,
    n: 3,
    orb: "s",
    title: "3s — radial nodes appear",
    subtitle: "Still spherical, but hollow shells of zero probability.",
    narr:
      "n−ℓ−1 = 2 radial nodes: two spherical shells where |ψ|² = 0. " +
      "Higher n spreads the cloud farther out — the box scales with n².",
    meta: "n=3 · 3s · radial nodes = 2 · E=−1.51 eV",
  },
  {
    t0: 16.0,
    t1: 20.5,
    n: 3,
    orb: "dz2",
    title: "3d<sub>z²</sub> — a d orbital",
    subtitle: "Lobes along z plus an equatorial torus.",
    narr:
      "ℓ=2 brings richer angular structure: conical nodes and a doughnut of opposite phase. " +
      "Clip plane peels the cloud open so you can see the interior.",
    meta: "n=3 · 3d_z² · ℓ=2 · degeneracy of n=3 is 9",
  },
  {
    t0: 20.5,
    t1: 24.5,
    n: 4,
    orb: "dx2y2",
    title: "4d<sub>x²−y²</sub> — cloverleaf",
    subtitle: "Four lobes along the x and y axes.",
    narr:
      "Same ℓ=2 family, different orientation. Chemistry’s familiar d-orbital shapes " +
      "are real linear combinations of the complex spherical harmonics Y_ℓᵐ.",
    meta: "n=4 · 4d · E=−0.85 eV · ⟨r⟩ grows ~ n²",
  },
  {
    t0: 24.5,
    t1: 28.0,
    n: 5,
    orb: "px",
    title: "5p<sub>x</sub> — high-n p cloud",
    subtitle: "Larger, more diffuse, still two-lobed.",
    narr:
      "As n rises the orbital balloons (size ~ n² a₀) while keeping its angular fingerprint. " +
      "Radial nodes multiply inside the lobes.",
    meta: "n=5 · 5p_x · radial nodes = 3 · angular nodes = 1",
  },
  {
    t0: 28.0,
    t1: 30.0,
    n: 6,
    orb: "dz2",
    title: "6d<sub>z²</sub> — and beyond",
    subtitle: "Analytic ψₙₗₘ · |ψ|² is real probability density.",
    narr:
      "All of this is the exact hydrogen solution — Laguerre × Legendre, no fitted blobs. " +
      "Upload-ready tour · atomic units a₀ = 1 · phase convention: warm = ψ>0, cool = ψ<0.",
    meta: "n=6 · 6d · level degeneracy n² = 36",
  },
];

function sceneAt(t) {
  for (const s of SCENES) {
    if (t >= s.t0 && t < s.t1) return s;
  }
  return SCENES[SCENES.length - 1];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log("=== Hydrogen orbital X film renderer ===");
  console.log(`Frames: ${TOTAL_FRAMES} @ ${FPS} fps → ${DURATION}s`);
  console.log(`Output: ${OUT_MP4}`);

  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: [
      "--use-gl=angle",
      "--enable-webgl",
      "--ignore-gpu-blocklist",
      "--no-sandbox",
      "--autoplay-policy=no-user-gesture-required",
      `--window-size=1280,720`,
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.error("PAGE", e.message));
  page.on("console", (m) => {
    if (m.type() === "log") console.log(" ", m.text());
  });

  console.log("Loading film mode…");
  await page.goto(URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForFunction(() => window.__H && window.__H.ready, {
    timeout: 60000,
  });
  await sleep(800);

  // Apply user settings
  await page.evaluate(() => {
    window.__H.setFilmMode(true);
    window.__H.setSettings({
      density: 2.4,
      exposure: 0.56,
      clip: 0.82,
      quality: 160,
      nPoints: 400,
      colorMode: "phase",
    });
  });

  let lastKey = "";
  const t0wall = Date.now();

  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = f / FPS;
    const scene = sceneAt(t);
    const key = `${scene.n}:${scene.orb}`;

    if (key !== lastKey) {
      console.log(
        `  t=${t.toFixed(1)}s  →  ${scene.n}${scene.orb}  “${scene.title.replace(/<[^>]+>/g, "")}”`
      );
      await page.evaluate(
        (n, orb, title, sub, narr, meta) => {
          window.__H.setOrbitalById(n, orb, true);
          window.__H.setCaption(title, sub, narr, meta);
          // ensure points rebuild with current nPoints
          window.__H.rebuildPoints();
        },
        scene.n,
        scene.orb,
        scene.title,
        scene.subtitle,
        scene.narr,
        scene.meta
      );
      // Allow Monte-Carlo rebuild + morph (400k points is heavy)
      await sleep(key === "1:s" && lastKey === "" ? 2500 : 1800);
      lastKey = key;
    }

    // Deterministic camera orbit (Z-up) so headless still rotates smoothly
    await page.evaluate((frame, fps) => {
      const cam = window.__H._camera;
      const ctrl = window.__H._controls;
      if (!cam || !ctrl) return;
      const st = window.__H.getState();
      const d = Math.max(6, (st.box || 8) * 2.4);
      const ang = (frame / fps) * 0.55; // ~0.55 rad/s ≈ full turn ~11s
      const elev = 0.32 + 0.08 * Math.sin(frame / fps * 0.7);
      cam.up.set(0, 0, 1);
      cam.position.set(
        d * Math.cos(ang) * Math.cos(elev),
        d * Math.sin(ang) * Math.cos(elev),
        d * Math.sin(elev)
      );
      ctrl.target.set(0, 0, 0);
      ctrl.update();
      cam.lookAt(0, 0, 0);
    }, f, FPS);

    // Let a few animation frames run (shader morph + bloom)
    await page.evaluate(
      () =>
        new Promise((r) => {
          requestAnimationFrame(() => requestAnimationFrame(r));
        })
    );

    const file = path.join(
      OUT_DIR,
      `frame_${String(f).padStart(5, "0")}.png`
    );
    await page.screenshot({ path: file, type: "png" });

    if (f % 24 === 0) {
      const elapsed = ((Date.now() - t0wall) / 1000).toFixed(0);
      console.log(
        `  captured ${f}/${TOTAL_FRAMES} (${((100 * f) / TOTAL_FRAMES).toFixed(0)}%)  elapsed ${elapsed}s`
      );
    }
  }

  await browser.close();
  console.log("Encoding MP4 with ffmpeg…");

  // X.com-friendly H.264 yuv420p, faststart
  const ff = [
    "-y",
    "-framerate",
    String(FPS),
    "-i",
    path.join(OUT_DIR, "frame_%05d.png"),
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-movflags",
    "+faststart",
    "-t",
    String(DURATION),
    OUT_MP4,
  ];
  execSync(`ffmpeg ${ff.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`, {
    stdio: "inherit",
  });

  const st = fs.statSync(OUT_MP4);
  console.log(`\nDONE → ${OUT_MP4}`);
  console.log(`Size: ${(st.size / 1024 / 1024).toFixed(1)} MB`);
  console.log("Ready to upload to X.com (MP4 H.264, 1280×720, 30s).");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
