import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const AUDIO_DIR = path.join(ROOT, "apps/web/public/assets/audio");

function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function encodeWav(samples: Float32Array, sampleRate = 22050): Buffer {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  return buf;
}

function saveWav(relPath: string, samples: Float32Array, sampleRate = 22050): void {
  const abs = path.join(AUDIO_DIR, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, encodeWav(samples, sampleRate));
}

function synthNotes(
  notes: Array<{ freq: number; start: number; dur: number; wave: "square" | "triangle" | "sine" | "noise"; gain?: number }>,
  totalDur: number,
  sampleRate = 22050
): Float32Array {
  const len = Math.floor(totalDur * sampleRate);
  const out = new Float32Array(len);
  const rand = seededRand(42);

  for (const n of notes) {
    const startIdx = Math.floor(n.start * sampleRate);
    const durSamples = Math.floor(n.dur * sampleRate);
    const gain = n.gain ?? 0.35;
    for (let i = 0; i < durSamples; i++) {
      const idx = startIdx + i;
      if (idx < 0 || idx >= len) continue;
      const t = i / sampleRate;
      const progress = i / Math.max(1, durSamples);
      const env = Math.min(1, progress * 18) * Math.pow(1 - progress, 0.7);
      let v = 0;
      if (n.wave === "square") {
        v = Math.sin(2 * Math.PI * n.freq * t) >= 0 ? 1 : -1;
      } else if (n.wave === "triangle") {
        v = (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * n.freq * t));
      } else if (n.wave === "sine") {
        v = Math.sin(2 * Math.PI * n.freq * t);
      } else {
        v = rand() * 2 - 1;
      }
      out[idx] = (out[idx] ?? 0) + v * env * gain;
    }
  }
  return out;
}

function synthSweep(f0: number, f1: number, dur: number, wave: "square" | "triangle" | "sine", gain = 0.35): Float32Array {
  const sr = 22050;
  const len = Math.floor(dur * sr);
  const out = new Float32Array(len);
  let phase = 0;
  for (let i = 0; i < len; i++) {
    const p = i / Math.max(1, len);
    const freq = f0 + (f1 - f0) * p;
    phase += (2 * Math.PI * freq) / sr;
    const env = Math.min(1, p * 20) * (1 - p);
    const v =
      wave === "square"
        ? Math.sin(phase) >= 0
          ? 1
          : -1
        : wave === "triangle"
          ? (2 / Math.PI) * Math.asin(Math.sin(phase))
          : Math.sin(phase);
    out[i] = v * env * gain;
  }
  return out;
}

export function generateAllAudio(): void {
  // Retro Arcade SFX
  saveWav("flap.wav", synthSweep(280, 640, 0.09, "triangle", 0.42));
  saveWav(
    "score.wav",
    synthNotes(
      [
        { freq: 659.25, start: 0, dur: 0.08, wave: "square", gain: 0.25 },
        { freq: 987.77, start: 0.07, dur: 0.16, wave: "square", gain: 0.28 },
      ],
      0.24
    )
  );
  saveWav(
    "hit.wav",
    synthNotes(
      [
        { freq: 140, start: 0, dur: 0.14, wave: "noise", gain: 0.45 },
        { freq: 110, start: 0, dur: 0.16, wave: "square", gain: 0.35 },
      ],
      0.18
    )
  );
  saveWav("die.wav", synthSweep(380, 95, 0.35, "square", 0.3));
  saveWav(
    "coin.wav",
    synthNotes(
      [
        { freq: 987.77, start: 0, dur: 0.06, wave: "square", gain: 0.25 },
        { freq: 1318.51, start: 0.055, dur: 0.16, wave: "square", gain: 0.25 },
      ],
      0.22
    )
  );
  saveWav(
    "purchase.wav",
    synthNotes(
      [
        { freq: 523.25, start: 0, dur: 0.08, wave: "square", gain: 0.24 },
        { freq: 659.25, start: 0.07, dur: 0.08, wave: "square", gain: 0.24 },
        { freq: 783.99, start: 0.14, dur: 0.08, wave: "square", gain: 0.24 },
        { freq: 1046.5, start: 0.21, dur: 0.22, wave: "square", gain: 0.28 },
      ],
      0.45
    )
  );
  saveWav(
    "achievement.wav",
    synthNotes(
      [
        { freq: 523.25, start: 0, dur: 0.1, wave: "triangle", gain: 0.35 },
        { freq: 659.25, start: 0.09, dur: 0.1, wave: "triangle", gain: 0.35 },
        { freq: 783.99, start: 0.18, dur: 0.1, wave: "triangle", gain: 0.35 },
        { freq: 1046.5, start: 0.27, dur: 0.3, wave: "square", gain: 0.24 },
      ],
      0.6
    )
  );
  saveWav(
    "levelup.wav",
    synthNotes(
      [
        { freq: 440, start: 0, dur: 0.08, wave: "square", gain: 0.22 },
        { freq: 554.37, start: 0.08, dur: 0.08, wave: "square", gain: 0.22 },
        { freq: 659.25, start: 0.16, dur: 0.08, wave: "square", gain: 0.22 },
        { freq: 880, start: 0.24, dur: 0.12, wave: "square", gain: 0.26 },
        { freq: 1108.73, start: 0.36, dur: 0.28, wave: "square", gain: 0.28 },
      ],
      0.68
    )
  );
  saveWav("click.wav", synthSweep(520, 740, 0.045, "triangle", 0.25));
  saveWav("countdown.wav", synthSweep(440, 440, 0.11, "square", 0.22));
  saveWav("go.wav", synthSweep(660, 880, 0.18, "square", 0.26));

  // Upbeat 6.4s Looping Chiptune Arcade BGM
  const step = 0.2;
  const melody = [
    523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33,
    523.25, 659.25, 783.99, 1046.5, 880.0, 783.99, 659.25, 0,
    587.33, 698.46, 880.0, 698.46, 783.99, 659.25, 587.33, 523.25,
    493.88, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 0,
  ];
  const bass = [
    130.81, 130.81, 196.0, 196.0, 174.61, 174.61, 196.0, 196.0,
    130.81, 130.81, 196.0, 196.0, 174.61, 174.61, 130.81, 130.81,
    146.83, 146.83, 220.0, 220.0, 196.0, 196.0, 130.81, 130.81,
    123.47, 123.47, 196.0, 196.0, 196.0, 146.83, 130.81, 130.81,
  ];
  const bgmNotes: Array<{ freq: number; start: number; dur: number; wave: "square" | "triangle"; gain: number }> = [];
  for (let i = 0; i < melody.length; i++) {
    if (melody[i]! > 0) {
      bgmNotes.push({ freq: melody[i]!, start: i * step, dur: step * 0.82, wave: "square", gain: 0.11 });
    }
    bgmNotes.push({ freq: bass[i]!, start: i * step, dur: step * 0.9, wave: "triangle", gain: 0.16 });
  }
  saveWav("bgm-arcade.wav", synthNotes(bgmNotes, melody.length * step));

  // 12 Subtle Scene-Specific Looping Ambient Beds (2.5s seamless pads)
  const ambientConfigs: Array<{ file: string; baseFreq: number; chord: number[]; noiseLevel: number }> = [
    { file: "ambient-meadow.wav", baseFreq: 261.63, chord: [1, 1.25, 1.5], noiseLevel: 0.012 },
    { file: "ambient-valley.wav", baseFreq: 220.0, chord: [1, 1.2, 1.5], noiseLevel: 0.015 },
    { file: "ambient-city.wav", baseFreq: 146.83, chord: [1, 1.5, 1.875], noiseLevel: 0.02 },
    { file: "ambient-desert.wav", baseFreq: 196.0, chord: [1, 1.06, 1.5], noiseLevel: 0.03 },
    { file: "ambient-rain.wav", baseFreq: 174.61, chord: [1, 1.2, 1.5], noiseLevel: 0.065 },
    { file: "ambient-snow.wav", baseFreq: 293.66, chord: [1, 1.5, 2.0], noiseLevel: 0.025 },
    { file: "ambient-garden.wav", baseFreq: 246.94, chord: [1, 1.33, 1.5], noiseLevel: 0.01 },
    { file: "ambient-underwater.wav", baseFreq: 130.81, chord: [1, 1.25, 1.5], noiseLevel: 0.022 },
    { file: "ambient-haunted.wav", baseFreq: 110.0, chord: [1, 1.189, 1.414], noiseLevel: 0.024 },
    { file: "ambient-cyberpunk.wav", baseFreq: 123.47, chord: [1, 1.5, 2.0], noiseLevel: 0.018 },
    { file: "ambient-space.wav", baseFreq: 98.0, chord: [1, 1.5, 2.25], noiseLevel: 0.01 },
    { file: "ambient-volcanic.wav", baseFreq: 82.41, chord: [1, 1.2, 1.5], noiseLevel: 0.045 },
  ];

  const sr = 22050;
  const dur = 2.5;
  const len = Math.floor(sr * dur);
  for (let idx = 0; idx < ambientConfigs.length; idx++) {
    const cfg = ambientConfigs[idx]!;
    const out = new Float32Array(len);
    const rand = seededRand(500 + idx);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      let tone = 0;
      for (const ratio of cfg.chord) {
        const cycles = Math.max(1, Math.round(cfg.baseFreq * ratio * dur));
        tone += Math.sin((2 * Math.PI * cycles * i) / len) * 0.032;
      }
      const n = rand() * 2 - 1;
      lp = lp * 0.92 + n * 0.08;
      out[i] = tone + lp * cfg.noiseLevel;
    }
    saveWav(cfg.file, out, sr);
  }
}

const isDirect = process.argv[1]?.endsWith("generate-audio.ts");
if (isDirect) {
  console.log("Synthesizing SKYHOP WAV audio assets...");
  generateAllAudio();
  console.log("Audio synthesis complete!");
}
