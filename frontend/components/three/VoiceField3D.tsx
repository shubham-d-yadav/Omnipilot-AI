"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import {
  AlertTriangle,
  Bot,
  Check,
  Loader2,
  Mic,
  Square,
  Volume2,
} from "lucide-react";
import type { VoiceOrbState } from "@/components/VoiceOrb";

const STATE_CONFIG: Record<
  VoiceOrbState,
  { label: string; sublabel: string; hex: string; threeHex: number }
> = {
  idle: {
    label: "Ready for voice",
    sublabel: "Tap the orb or press Activate Mic",
    hex: "#2563EB",
    threeHex: 0x2563eb,
  },
  listening: {
    label: "Listening · 16 kHz audio",
    sublabel: "Microphone active - speak your operational instruction",
    hex: "#F06838",
    threeHex: 0xf06838,
  },
  processing: {
    label: "Supervisor analyzing",
    sublabel: "Extracting entities, location, and urgency",
    hex: "#1E4B7A",
    threeHex: 0x1e4b7a,
  },
  agent_execution: {
    label: "Specialist executing",
    sublabel: "Validating directory & staging verified plan",
    hex: "#D97706",
    threeHex: 0xd97706,
  },
  speaking: {
    label: "Speaking verified response",
    sublabel: "Delivering confirmed backend result - click to interrupt",
    hex: "#059669",
    threeHex: 0x059669,
  },
  completed: {
    label: "Verified & complete",
    sublabel: "Persisted and confirmed via backend read-back",
    hex: "#059669",
    threeHex: 0x059669,
  },
  error: {
    label: "Attention needed",
    sublabel: "Review error banner or use typed fallback",
    hex: "#DC2626",
    threeHex: 0xdc2626,
  },
};

export function VoiceField3D({
  state,
  audioLevel,
  onToggleMic,
  onStopSpeaking,
  disabled,
}: {
  state: VoiceOrbState;
  audioLevel: number;
  onToggleMic: () => void;
  onStopSpeaking?: () => void;
  disabled?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<VoiceOrbState>(state);
  const audioRef = useRef<number>(audioLevel);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    audioRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 268;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(0, 0, 5.0);

    const group = new THREE.Group();
    scene.add(group);

    // 1. Fibonacci Point-Cloud Sphere (1,600 nodes)
    const count = 1600;
    const basePositions = new Float32Array(count * 3);
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const radius = 1.45;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = goldenAngle * i;
      const x = Math.cos(theta) * r * radius;
      const z = Math.sin(theta) * r * radius;
      const py = y * radius;

      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = py;
      basePositions[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = z;
      phases[i] = x * 1.7 + py * 2.3 + z * 1.9;
    }

    const pointGeom = new THREE.BufferGeometry();
    pointGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    const pointMat = new THREE.PointsMaterial({
      color: STATE_CONFIG[stateRef.current].threeHex,
      size: 0.036,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    group.add(new THREE.Points(pointGeom, pointMat));

    // 2. Inner Geodesic Wireframe Core
    const wireGeom = new THREE.IcosahedronGeometry(1.12, 2);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });
    const wireMesh = new THREE.Mesh(wireGeom, wireMat);
    group.add(wireMesh);

    // 3. Outer Orbital Rings
    const ring1Geom = new THREE.TorusGeometry(1.88, 0.008, 8, 96);
    const ring1Mat = new THREE.MeshBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.28,
    });
    const ring1 = new THREE.Mesh(ring1Geom, ring1Mat);
    ring1.rotation.x = Math.PI * 0.36;
    group.add(ring1);

    const ring2Geom = new THREE.TorusGeometry(2.06, 0.007, 8, 96);
    const ring2Mat = new THREE.MeshBasicMaterial({
      color: 0xf06838,
      transparent: true,
      opacity: 0.28,
    });
    const ring2 = new THREE.Mesh(ring2Geom, ring2Mat);
    ring2.rotation.y = Math.PI * 0.28;
    ring2.rotation.x = -Math.PI * 0.22;
    group.add(ring2);

    let rafId = 0;
    const clock = new THREE.Clock();
    let smoothedLevel = 0;
    const targetColor = new THREE.Color();

    const renderFrame = () => {
      rafId = requestAnimationFrame(renderFrame);
      const t = clock.getElapsedTime();
      const st = stateRef.current;
      const rawLevel = audioRef.current;
      smoothedLevel += (rawLevel - smoothedLevel) * 0.22;

      const cfg = STATE_CONFIG[st];
      targetColor.setHex(cfg.threeHex);
      pointMat.color.lerp(targetColor, 0.12);

      const isActiveAudio = st === "listening" || st === "speaking";
      const isWorking = st === "processing" || st === "agent_execution";

      const posAttr = pointGeom.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const amp = isActiveAudio
        ? smoothedLevel * 0.34
        : isWorking
        ? 0.045
        : 0.0;

      for (let i = 0; i < count; i++) {
        const bx = basePositions[i * 3];
        const by = basePositions[i * 3 + 1];
        const bz = basePositions[i * 3 + 2];
        if (amp > 0.001) {
          const wave =
            Math.sin(phases[i] * 2.2 + t * (isActiveAudio ? 7.5 : 3.2)) *
            Math.cos(by * 2.4 - t * 2.5);
          const scale = 1 + wave * amp;
          arr[i * 3] = bx * scale;
          arr[i * 3 + 1] = by * scale;
          arr[i * 3 + 2] = bz * scale;
        } else {
          arr[i * 3] = bx;
          arr[i * 3 + 1] = by;
          arr[i * 3 + 2] = bz;
        }
      }
      posAttr.needsUpdate = true;

      const rotSpeed = isWorking ? 0.55 : isActiveAudio ? 0.28 : 0.08;
      group.rotation.y += rotSpeed * 0.016;
      wireMesh.rotation.y -= rotSpeed * 0.012;
      wireMesh.rotation.x = Math.sin(t * 0.4) * 0.12;

      ring1.rotation.z += 0.003;
      ring2.rotation.z -= isWorking ? 0.012 : 0.004;
      ring2Mat.opacity = isActiveAudio ? 0.5 + smoothedLevel * 0.4 : isWorking ? 0.6 : 0.24;

      const coreScale = isActiveAudio ? 1 + smoothedLevel * 0.14 : 1;
      wireMesh.scale.setScalar(coreScale);

      renderer.render(scene, camera);
    };

    renderFrame();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 268;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
      pointGeom.dispose();
      pointMat.dispose();
      wireGeom.dispose();
      wireMat.dispose();
      ring1Geom.dispose();
      ring1Mat.dispose();
      ring2Geom.dispose();
      ring2Mat.dispose();
      renderer.dispose();
    };
  }, []);

  const meta = STATE_CONFIG[state];
  const isListening = state === "listening";
  const isSpeaking = state === "speaking";

  const handleAction = () => {
    if (disabled) return;
    if (isSpeaking && onStopSpeaking) {
      onStopSpeaking();
      return;
    }
    onToggleMic();
  };

  const isActiveAudio = state === "listening" || state === "speaking";
  const spectrumBars = Array.from({ length: 28 }, (_, i) => {
    const wave = isActiveAudio
      ? Math.max(
          0.18,
          Math.abs(Math.sin(i * 0.48 + audioLevel * 10)) * Math.min(1, 0.25 + audioLevel * 1.1)
        )
      : 0.14;
    return Math.round(wave * 100);
  });

  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-200/90 card-gradient text-[#0F172A]">
      {/* HUD Top Strip */}
      <div className="px-5 py-3 border-b border-slate-200/80 bg-gradient-to-r from-[#EEF4FF] to-[#F5F2FF] flex items-center justify-between text-[15px]">
        <span className="inline-flex items-center gap-2 text-[#0F172A] font-medium">
          <span
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: meta.hex }}
          />
          {meta.label}
        </span>
        <span className="text-[14px] font-medium text-[#475569]">
          Level {(audioLevel * 100).toFixed(0)}%
        </span>
      </div>

      {/* Three.js WebGL Acoustic Viewport */}
      <div className="relative h-[268px] mx-4 mt-3 rounded-xl overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#172554] to-[#2E1065] border border-indigo-200/70 flex items-center justify-center">
        <div
          ref={mountRef}
          onClick={handleAction}
          className="absolute inset-0 cursor-pointer"
          title="Click to toggle voice capture"
        />

        {/* Crisp Corner Brackets */}
        <div className="pointer-events-none absolute top-3 left-3 w-3 h-3 border-t border-l border-white/30" />
        <div className="pointer-events-none absolute top-3 right-3 w-3 h-3 border-t border-r border-white/30" />
        <div className="pointer-events-none absolute bottom-3 left-3 w-3 h-3 border-b border-l border-white/30" />
        <div className="pointer-events-none absolute bottom-3 right-3 w-3 h-3 border-b border-r border-white/30" />

        {/* Center Interactive Button */}
        <button
          type="button"
          onClick={handleAction}
          disabled={disabled}
          aria-label={
            isListening
              ? "Stop recording"
              : isSpeaking
              ? "Stop response"
              : "Start voice command"
          }
          className="relative z-10 w-18 h-18 rounded-full border border-white/30 bg-white/95 backdrop-blur-xs shadow-lg flex flex-col items-center justify-center hover:border-[#F97316] hover:scale-105 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          style={{
            boxShadow: isListening
              ? "0 0 0 5px rgba(249,115,67,0.35)"
              : isSpeaking
              ? "0 0 0 5px rgba(52,211,153,0.35)"
              : undefined,
          }}
        >
          {state === "idle" && <Mic className="w-5 h-5 text-[#2563EB]" />}
          {state === "listening" && (
            <Square className="w-4 h-4 text-[#EA580C] fill-current" />
          )}
          {state === "processing" && (
            <Loader2 className="w-5 h-5 text-[#2563EB] animate-spin" />
          )}
          {state === "agent_execution" && (
            <Bot className="w-5 h-5 text-[#D97706] animate-pulse" />
          )}
          {state === "speaking" && <Volume2 className="w-5 h-5 text-[#059669]" />}
          {state === "completed" && <Check className="w-5 h-5 text-[#059669]" />}
          {state === "error" && (
            <AlertTriangle className="w-5 h-5 text-[#DC2626]" />
          )}
          <span className="text-[12px] mt-0.5 text-[#0F172A] font-medium">
            {isListening
              ? "Stop"
              : isSpeaking
              ? "Mute"
              : state === "idle" || state === "completed" || state === "error"
              ? "Speak"
              : "Busy"}
          </span>
        </button>
      </div>

      {/* Live Acoustic Spectrum Strip */}
      <div className="px-5 py-2.5 mt-2 flex items-end justify-between gap-1 h-8">
        {spectrumBars.map((hPct, i) => (
          <div
            key={i}
            className="flex-1 rounded-full transition-all duration-75"
            style={{
              height: `${hPct}%`,
              backgroundColor: isActiveAudio ? meta.hex : "rgba(79, 70, 229, 0.16)",
            }}
          />
        ))}
      </div>

      {/* Bottom Telemetry Bar */}
      <div className="px-4 sm:px-5 py-3 border-t border-slate-200/80 bg-gradient-to-r from-[#F4F7FF] to-[#FFF6F1] flex flex-wrap items-center justify-between gap-2.5">
        <p className="text-[14px] sm:text-[15px] text-[#475569] leading-snug">{meta.sublabel}</p>
        <button
          type="button"
          onClick={handleAction}
          disabled={disabled}
          className="shrink-0 px-4 py-2 rounded-full text-[15px] sm:text-[16px] font-medium bg-gradient-action text-white cursor-pointer disabled:opacity-50 shadow-xs"
        >
          {isListening
            ? "Finish"
            : isSpeaking
            ? "Interrupt"
            : "Activate Mic"}
        </button>
      </div>
    </div>
  );
}
