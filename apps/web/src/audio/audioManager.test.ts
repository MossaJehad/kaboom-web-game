import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AudioManager } from "./audioManager.js";

interface MockSourceNode {
  buffer: AudioBuffer | null;
  loop: boolean;
  started: boolean;
  stopped: boolean;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

describe("AudioManager", () => {
  let activeSources: MockSourceNode[];
  let createdSources: MockSourceNode[];
  let pendingDecodes: Array<(buf: AudioBuffer) => void>;

  beforeEach(() => {
    activeSources = [];
    createdSources = [];
    pendingDecodes = [];

    class MockAudioContext {
      state = "running";
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createGain = vi.fn(() => ({
        gain: { value: 1 },
        connect: vi.fn(),
      }));
      createBufferSource = vi.fn(() => {
        const node: MockSourceNode = {
          buffer: null,
          loop: false,
          started: false,
          stopped: false,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(() => {
            node.started = true;
            activeSources.push(node);
          }),
          stop: vi.fn(() => {
            node.stopped = true;
            activeSources = activeSources.filter((s) => s !== node);
          }),
        };
        createdSources.push(node);
        return node;
      });
      decodeAudioData = vi.fn(
        () =>
          new Promise<AudioBuffer>((resolve) => {
            pendingDecodes.push(resolve);
          })
      );
    }

    vi.stubGlobal("window", {
      AudioContext: MockAudioContext,
      localStorage: {
        getItem: vi.fn(() => null),
        setItem: vi.fn(),
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const flushPendingDecodes = async () => {
    await new Promise((r) => setTimeout(r, 0));
    const resolvers = pendingDecodes.splice(0, pendingDecodes.length);
    for (const resolve of resolvers) {
      resolve({} as AudioBuffer);
    }
    await new Promise((r) => setTimeout(r, 0));
  };

  it("does not leak an orphaned ambient source when playSceneAmbient is called twice concurrently before load finishes", async () => {
    const mgr = new AudioManager();
    mgr.unlock();

    // Mirrors PlayPage toggleMusic + useEffect firing concurrently while WAV is still decoding
    const p1 = mgr.playSceneAmbient("ambient-meadow");
    const p2 = mgr.playSceneAmbient("ambient-meadow");

    await flushPendingDecodes();
    await Promise.all([p1, p2]);

    expect(createdSources).toHaveLength(1);
    expect(activeSources).toHaveLength(1);

    mgr.stopSceneAmbient();
    expect(activeSources).toHaveLength(0);
  });

  it("stops both BGM and ambient cleanly when toggled ON then OFF after decode", async () => {
    const mgr = new AudioManager();
    mgr.unlock();

    const bgmPromise = mgr.startMusic();
    const amb1 = mgr.playSceneAmbient("ambient-meadow");
    const amb2 = mgr.playSceneAmbient("ambient-meadow");

    await flushPendingDecodes();
    await Promise.all([bgmPromise, amb1, amb2]);

    expect(activeSources).toHaveLength(2);

    mgr.stopMusic();
    mgr.stopSceneAmbient();

    expect(activeSources).toHaveLength(0);
  });

  it("never starts audio if stopped before async buffer decode finishes", async () => {
    const mgr = new AudioManager();
    mgr.unlock();

    const bgmPromise = mgr.startMusic();
    const ambPromise = mgr.playSceneAmbient("ambient-meadow");

    // User turns BGM off immediately before fetch/decode completes
    mgr.stopMusic();
    mgr.stopSceneAmbient();

    await flushPendingDecodes();
    await Promise.all([bgmPromise, ambPromise]);

    expect(createdSources).toHaveLength(0);
    expect(activeSources).toHaveLength(0);
  });

  it("prevents duplicate sources on rapid ON -> OFF -> ON -> OFF toggles", async () => {
    const mgr = new AudioManager();
    mgr.unlock();

    const p1 = mgr.startMusic();
    const a1 = mgr.playSceneAmbient("ambient-meadow");
    mgr.stopMusic();
    mgr.stopSceneAmbient();
    const p2 = mgr.startMusic();
    const a2 = mgr.playSceneAmbient("ambient-meadow");

    await flushPendingDecodes();
    await Promise.all([p1, a1, p2, a2]);

    expect(activeSources).toHaveLength(2);

    mgr.stopMusic();
    mgr.stopSceneAmbient();

    expect(activeSources).toHaveLength(0);
  });
});
