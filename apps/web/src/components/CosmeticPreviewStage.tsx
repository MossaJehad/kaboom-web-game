import { useEffect, useRef } from "react";
import { ALL_COSMETICS_CATALOG, BIRD_FRAME_COUNT, SCENE_CONFIGS } from "@skyhop/shared";

interface CosmeticPreviewStageProps {
  birdSlug: string;
  sceneSlug: string;
  obstacleSlug?: string;
  groundSlug?: string;
  trailSlug?: string;
  width?: number;
  height?: number;
  className?: string;
}

const TRAIL_SPRITE_BY_STYLE: Record<string, string> = {
  breeze: "puff",
  feathers: "feather",
  frost: "frost",
  embers: "ember",
  rainbow: "rainbow",
  stars: "star",
};

/**
 * Interactive animated 2D canvas preview showcasing any combination of
 * 4-frame bird skin + scene parallax + unstretched obstacle pillar + ground texture + pixel particle trail.
 */
export function CosmeticPreviewStage({
  birdSlug,
  sceneSlug,
  obstacleSlug = "obstacle-scene-default",
  groundSlug = "ground-scene-default",
  trailSlug = "trail-classic",
  width = 320,
  height = 220,
  className = "",
}: CosmeticPreviewStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const scene = SCENE_CONFIGS[sceneSlug] ?? SCENE_CONFIGS["sunny-meadow"]!;
    const trailMeta = ALL_COSMETICS_CATALOG.find((c) => c.slug === trailSlug);
    const trailStyle = (trailMeta?.metadata?.style as string) ?? "breeze";
    const trailColors = (trailMeta?.metadata?.colors as string[]) ?? ["#ffffff"];
    const trailSpriteName = TRAIL_SPRITE_BY_STYLE[trailStyle] ?? "puff";

    const loadImg = (src: string) => {
      const img = new Image();
      img.src = src;
      return img;
    };

    const obsItem = ALL_COSMETICS_CATALOG.find((c) => c.slug === obstacleSlug);
    const obsUrl =
      obstacleSlug !== "obstacle-scene-default" && obsItem?.metadata?.texture
        ? (obsItem.metadata.texture as string)
        : scene.assets.obstacle;

    const gndItem = ALL_COSMETICS_CATALOG.find((c) => c.slug === groundSlug);
    const gndUrl =
      groundSlug !== "ground-scene-default" && gndItem?.metadata?.texture
        ? (gndItem.metadata.texture as string)
        : scene.assets.ground;

    const skyImg = loadImg(scene.assets.sky);
    const farImg = loadImg(scene.assets.far);
    const midImg = loadImg(scene.assets.mid);
    const groundImg = loadImg(gndUrl);
    const obsImg = loadImg(obsUrl);
    const birdImg = loadImg(`/assets/birds/${birdSlug}.png`);
    const particleImg = loadImg(`/assets/effects/particles/${trailSpriteName}.png`);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const groundH = Math.round(height * 0.22);
      const skyH = height - groundH;

      ctx.clearRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = false;

      if (skyImg.complete && skyImg.naturalWidth > 0) {
        ctx.drawImage(skyImg, 0, 0, width, skyH);
      } else {
        ctx.fillStyle = scene.skyTop;
        ctx.fillRect(0, 0, width, skyH);
      }

      if (farImg.complete && farImg.naturalWidth > 0) {
        const fx = Math.floor(-((t * 22) % width));
        ctx.drawImage(farImg, fx, 0, width, skyH);
        ctx.drawImage(farImg, fx + width, 0, width, skyH);
      }

      if (midImg.complete && midImg.naturalWidth > 0) {
        const mx = Math.floor(-((t * 48) % width));
        ctx.drawImage(midImg, mx, 0, width, skyH);
        ctx.drawImage(midImg, mx + width, 0, width, skyH);
      }

      // Unstretched scrolling obstacle pair (clips shaft cleanly instead of squashing cap!)
      if (obsImg.complete && obsImg.naturalWidth > 0) {
        const ox = Math.floor(width - ((t * 72) % (width + 90)));
        const drawW = 42;
        const scaleRatio = obsImg.naturalWidth / drawW;
        const topH = 44;
        const botH = 56;
        const topSrcH = Math.min(obsImg.naturalHeight, Math.round(topH * scaleRatio));
        const botSrcH = Math.min(obsImg.naturalHeight, Math.round(botH * scaleRatio));

        ctx.save();
        ctx.translate(ox, topH);
        ctx.scale(1, -1);
        ctx.drawImage(obsImg, 0, 0, obsImg.naturalWidth, topSrcH, 0, 0, drawW, topH);
        ctx.restore();

        ctx.drawImage(obsImg, 0, 0, obsImg.naturalWidth, botSrcH, ox, skyH - botH, drawW, botH);
      }

      // Ground scroll
      if (groundImg.complete && groundImg.naturalWidth > 0) {
        const gx = Math.floor(-((t * 72) % width));
        ctx.drawImage(groundImg, gx, skyH, width, groundH);
        ctx.drawImage(groundImg, gx + width, skyH, width, groundH);
      }

      const birdX = Math.round(width * 0.34);
      const birdY = Math.round(skyH * 0.48 + Math.sin(t * 4.5) * 9);

      // Pixel-art trail particles
      const hasParticle = particleImg.complete && particleImg.naturalWidth > 0;
      for (let i = 0; i < 6; i++) {
        const phase = (t * 1.8 + i * 0.17) % 1;
        const alpha = Math.max(0, 1 - phase);
        const px = Math.round(birdX - 20 - phase * 68);
        const py = Math.round(birdY + Math.sin(t * 6 + i) * 5);
        ctx.globalAlpha = alpha;
        if (hasParticle) {
          const sz = Math.max(8, Math.round(14 * (1 - phase * 0.4)));
          ctx.drawImage(particleImg, px - sz / 2, py - sz / 2, sz, sz);
        } else {
          ctx.fillStyle = trailColors[i % trailColors.length] ?? "#ffffff";
          ctx.fillRect(px, py, 5, 5);
        }
      }
      ctx.globalAlpha = 1;

      // Animated 4-frame bird sprite
      if (birdImg.complete && birdImg.naturalWidth > 0) {
        const frame = Math.floor(t * 10) % BIRD_FRAME_COUNT;
        const fw = birdImg.naturalWidth / BIRD_FRAME_COUNT;
        const fh = birdImg.naturalHeight;
        ctx.drawImage(birdImg, frame * fw, 0, fw, fh, birdX - 22, birdY - 18, 44, 36);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [birdSlug, sceneSlug, obstacleSlug, groundSlug, trailSlug, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={`Animated preview of ${birdSlug} in ${sceneSlug}`}
      className={`pixel-art border-[3px] border-[#120e1d] bg-[#1b162c] block ${className}`}
    />
  );
}
