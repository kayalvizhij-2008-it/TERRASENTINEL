// @ts-nocheck
import { useEffect, useRef } from "react";
import { useReducedMotion } from "framer-motion";

interface LivingEarthAtmosphereProps {
  density?: "low" | "medium" | "high";
  className?: string;
}

/**
 * Reusable animated atmosphere used across the whole app.
 * Renders on a fixed canvas behind content, never blocks clicks.
 */
export default function LivingEarthAtmosphere({
  density = "medium",
  className = "",
}: LivingEarthAtmosphereProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf = 0;
    let mouseX = 0.5;
    let mouseY = 0.5;
    let targetX = 0.5;
    let targetY = 0.5;

    const densityFactor = density === "low" ? 0.45 : density === "high" ? 1.35 : 0.85;
    const particleCount = Math.round(90 * densityFactor);
    const nodeCount = Math.round(18 * densityFactor);

    interface Particle {
      x: number;
      y: number;
      z: number;
      vx: number;
      vy: number;
      size: number;
      hue: "lime" | "teal" | "gold" | "ivory";
      alpha: number;
    }
    interface Node {
      x: number;
      y: number;
      vx: number;
      vy: number;
      phase: number;
    }

    const particles: Particle[] = [];
    const nodes: Node[] = [];

    const palette = {
      lime: [185, 214, 107],
      teal: [86, 189, 170],
      gold: [197, 168, 117],
      ivory: [241, 240, 231],
    } as const;

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function init() {
      particles.length = 0;
      nodes.length = 0;
      for (let i = 0; i < particleCount; i += 1) {
        const r = Math.random();
        const hue: Particle["hue"] =
          r < 0.45 ? "lime" : r < 0.7 ? "teal" : r < 0.88 ? "gold" : "ivory";
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          z: Math.random() * 1 + 0.3,
          vx: (Math.random() - 0.5) * 0.12,
          vy: (Math.random() - 0.5) * 0.12,
          size: Math.random() * 1.6 + 0.4,
          hue,
          alpha: Math.random() * 0.5 + 0.25,
        });
      }
      for (let i = 0; i < nodeCount; i += 1) {
        nodes.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.08,
          vy: (Math.random() - 0.5) * 0.08,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    function onMove(event: MouseEvent) {
      targetX = event.clientX / Math.max(width, 1);
      targetY = event.clientY / Math.max(height, 1);
    }

    function onResize() {
      resize();
      init();
    }

    resize();
    init();
    window.addEventListener("resize", onResize);
    window.addEventListener("mousemove", onMove, { passive: true });

    const start = performance.now();

    function frame(now: number) {
      const t = (now - start) / 1000;
      // smooth mouse
      mouseX += (targetX - mouseX) * 0.06;
      mouseY += (targetY - mouseY) * 0.06;

      ctx.clearRect(0, 0, width, height);

      // atmospheric gradients
      const grad1 = ctx.createRadialGradient(
        width * (0.25 + mouseX * 0.1),
        height * (0.35 + mouseY * 0.1),
        0,
        width * 0.3,
        height * 0.4,
        Math.max(width, height) * 0.7,
      );
      grad1.addColorStop(0, "rgba(86,189,170,0.06)");
      grad1.addColorStop(0.5, "rgba(24,54,41,0.04)");
      grad1.addColorStop(1, "rgba(16,27,23,0)");
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, width, height);

      const grad2 = ctx.createRadialGradient(
        width * 0.75,
        height * 0.7,
        0,
        width * 0.75,
        height * 0.7,
        Math.max(width, height) * 0.5,
      );
      grad2.addColorStop(0, "rgba(197,168,117,0.05)");
      grad2.addColorStop(1, "rgba(16,27,23,0)");
      ctx.fillStyle = grad2;
      ctx.fillRect(0, 0, width, height);

      // nodes movement
      for (const node of nodes) {
        node.x += node.vx + Math.sin(t * 0.3 + node.phase) * 0.05;
        node.y += node.vy + Math.cos(t * 0.25 + node.phase) * 0.05;
        if (node.x < 0) node.x = width;
        if (node.x > width) node.x = 0;
        if (node.y < 0) node.y = height;
        if (node.y > height) node.y = 0;
      }

      // connecting lines between close nodes
      ctx.lineWidth = 0.6;
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const a = nodes[i];
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 180) {
            const alpha = (1 - dist / 180) * 0.18;
            ctx.strokeStyle = `rgba(120,150,106,${alpha})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // nodes themselves
      for (const node of nodes) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 1.2 + node.phase);
        ctx.fillStyle = `rgba(185,214,107,${0.25 + pulse * 0.25})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // particles
      for (const p of particles) {
        if (!reduced) {
          p.x += p.vx + Math.sin(t * 0.4 + p.z * 3) * 0.04;
          p.y += p.vy + Math.cos(t * 0.35 + p.z * 2) * 0.04;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;

        // parallax by depth
        const px = p.x + (mouseX - 0.5) * 20 * p.z;
        const py = p.y + (mouseY - 0.5) * 20 * p.z;

        const [r, g, b] = palette[p.hue];
        const alpha = p.alpha * (0.7 + 0.3 * Math.sin(t * 0.8 + p.z * 5));
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * p.z, 0, Math.PI * 2);
        ctx.fill();

        // subtle glow for gold particles
        if (p.hue === "gold") {
          ctx.fillStyle = `rgba(${r},${g},${b},${alpha * 0.25})`;
          ctx.beginPath();
          ctx.arc(px, py, p.size * p.z * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // cursor-responsive illumination
      const cx = mouseX * width;
      const cy = mouseY * height;
      const light = ctx.createRadialGradient(cx, cy, 0, cx, cy, 220);
      light.addColorStop(0, "rgba(185,214,107,0.07)");
      light.addColorStop(0.4, "rgba(86,189,170,0.04)");
      light.addColorStop(1, "rgba(16,27,23,0)");
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, width, height);

      raf = requestAnimationFrame(frame);
    }

    if (reduced) {
      // draw one static frame
      frame(performance.now());
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(frame);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("mousemove", onMove);
    };
  }, [density, reduced]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`pointer-events-none fixed inset-0 z-0 ${className}`}
      style={{ opacity: 0.9 }}
    />
  );
}
