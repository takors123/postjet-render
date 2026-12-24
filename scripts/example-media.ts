// Makes the pictures, clips and music of the examples, so none of them comes
// from anyone else. Run with: pnpm tsx scripts/example-media.ts
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import sharp from "sharp";

const OUT = path.resolve("examples/media");
const TMP = path.join(OUT, ".tmp");
/** HD colours, written and tagged. */
const BT709 = ["-vf", "scale=out_color_matrix=bt709:out_range=tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
const ffmpeg = (...args: string[]) => execFileSync(process.env.FFMPEG_PATH ?? "ffmpeg", ["-hide_banner", "-v", "error", "-y", ...args], { stdio: "inherit" });

/** Layered hills under a sun. */
async function hills(name: string, sky: [string, string], sun: string, land: string[]) {
  const layers = land.map((colour, i) => {
    const base = 1020 + i * 190;
    const points = Array.from({ length: 19 }, (_, k) => {
      const x = k * 60;
      return `${x},${Math.round(base + 95 * Math.sin(k / (2.3 + i * 0.7) + i * 1.9) + 40 * Math.sin(k / 1.3 + i))}`;
    });
    return `<polygon points="0,1920 ${points.join(" ")} 1080,1920" fill="${colour}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="0.7" stop-color="${sky[1]}"/></linearGradient></defs>
    <rect width="1080" height="1920" fill="url(#s)"/><circle cx="730" cy="830" r="150" fill="${sun}"/>${layers.join("")}</svg>`;
  await sharp(Buffer.from(svg)).jpeg({ quality: 86 }).toFile(path.join(OUT, `${name}.jpg`));
}

/** Fourteen seconds of music at 100 beats a minute: one quiet bar, then the drums. */
function beat() {
  const rate = 44_100;
  const length = 14.4;
  const samples = new Float64Array(Math.round(rate * length));
  const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [130.81, 196, 329.63], [196, 246.94, 293.66]];
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / rate;
    const loud = t >= 2.4 ? 1 : 0.25;
    const inBar = t % 2.4;
    const chord = chords[Math.floor(t / 2.4) % chords.length]!;
    let v = chord.reduce((sum, f) => sum + Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * t), 0) * 0.055 * Math.min(1, inBar * 8);
    if (t >= 2.4) {
      const kick = t % 0.6;
      v += 0.75 * Math.exp(-kick * 11) * Math.sin(2 * Math.PI * (48 * kick + 9 * (1 - Math.exp(-kick * 28))));
      const hat = (t + 0.3) % 0.6;
      v += 0.11 * Math.exp(-hat * 55) * (((i * 1_103_515_245 + 12_345) % 65_536) / 32_768 - 1);
    }
    samples[i] = v * loud;
  }
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32_000), 44 + i * 2));
  const file = path.join(TMP, "beat.wav");
  writeFileSync(file, wav);
  ffmpeg("-i", file, "-c:a", "aac", "-b:a", "96k", path.join(OUT, "beat.m4a"));
}

/** Slowly turning colours, 8 seconds. */
function glow() {
  ffmpeg("-f", "lavfi", "-i", "gradients=s=720x1280:r=30:d=8:c0=0x2B1055:c1=0xE0562B:n=2:x0=0:y0=0:x1=720:y1=1280:speed=0.012", ...BT709, "-c:v", "libx264", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(OUT, "glow.mp4"));
}

/** A robot nodding in front of a green screen, 6 seconds. */
async function robot() {
  const png = path.join(TMP, "robot.png");
  await sharp(path.resolve("assets/emoji/static/1f916.svg"), { density: 400 }).resize(520).png().toFile(png);
  ffmpeg(
    "-f", "lavfi", "-i", "color=c=0x00B140:s=720x1280:r=30:d=6",
    "-loop", "1", "-framerate", "30", "-i", png,
    "-filter_complex", "[1:v]format=rgba,rotate=0.12*sin(2*PI*t/1.2):c=none:ow=640:oh=640[r];[0:v][r]overlay=x=(W-w)/2+30*sin(2*PI*t/2.4):y=560+28*abs(sin(2*PI*t/1.2)):shortest=1,scale=out_color_matrix=bt709:out_range=tv",
    "-t", "6", ...BT709.slice(2), "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path.join(OUT, "robot-green.mp4"),
  );
}

mkdirSync(TMP, { recursive: true });
await hills("sunrise", ["#23407A", "#F6B48F"], "#FFE9B8", ["#8C5A78", "#5F4468", "#3B3052", "#1D1D38"]);
await hills("forest", ["#0F3D3E", "#CFE8C9"], "#F7F3C6", ["#5F9E85", "#3C7A68", "#22564C", "#0E3331"]);
beat();
glow();
await robot();
rmSync(TMP, { recursive: true });
