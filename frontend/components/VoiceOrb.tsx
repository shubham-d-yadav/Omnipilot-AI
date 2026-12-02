"use client";

import {
  AlertTriangle,
  Bot,
  Check,
  Loader2,
  Mic,
  MicOff,
  Square,
  Volume2,
} from "lucide-react";

export type VoiceOrbState =
  | "idle"
  | "listening"
  | "processing"
  | "agent_execution"
  | "speaking"
  | "completed"
  | "error";

const STATE_META: Record<
  VoiceOrbState,
  {
    label: string;
    sublabel: string;
    ringColor: string;
    coreBg: string;
    coreText: string;
  }
> = {
  idle: {
    label: "Ready for Voice Command",
    sublabel: "Press microphone to speak or type below",
    ringColor: "#193B59",
    coreBg: "#FFFFFF",
    coreText: "#193B59",
  },
  listening: {
    label: "Listening",
    sublabel: "Live microphone capture active - speak naturally",
    ringColor: "#F07845",
    coreBg: "#F07845",
    coreText: "#FFFFFF",
  },
  processing: {
    label: "Processing Transcript",
    sublabel: "Supervisor Agent analyzing intent & entities",
    ringColor: "#193B59",
    coreBg: "#193B59",
    coreText: "#FFFFFF",
  },
  agent_execution: {
    label: "Specialist Agent Execution",
    sublabel: "Planning tools, checking directory & verifying state",
    ringColor: "#D99B37",
    coreBg: "#193B59",
    coreText: "#FFFFFF",
  },
  speaking: {
    label: "Speaking Response",
    sublabel: "Delivering verified outcome - click to interrupt",
    ringColor: "#27856A",
    coreBg: "#27856A",
    coreText: "#FFFFFF",
  },
  completed: {
    label: "Verified & Completed",
    sublabel: "Backend confirmed execution and updated dashboard",
    ringColor: "#27856A",
    coreBg: "#27856A",
    coreText: "#FFFFFF",
  },
  error: {
    label: "Voice Error",
    sublabel: "Review error message below or use text input",
    ringColor: "#C94D4D",
    coreBg: "#C94D4D",
    coreText: "#FFFFFF",
  },
};

export function VoiceOrb({
  state,
  audioLevel,
  onToggleMic,
  onStopSpeaking,
  disabled,
}: {
  state: VoiceOrbState;
  audioLevel: number; // 0..1 actual mic or playback energy
  onToggleMic: () => void;
  onStopSpeaking?: () => void;
  disabled?: boolean;
}) {
  const meta = STATE_META[state];
  const clamped = Math.max(0, Math.min(1, audioLevel));
  const isListening = state === "listening";
  const isSpeaking = state === "speaking";
  const isActiveAudio = isListening || isSpeaking;

  // Dynamic ring scale strictly tied to real audio energy (no idle fake pulse)
  const outerScale = isActiveAudio ? 1 + clamped * 0.28 : 1;
  const midScale = isActiveAudio ? 1 + clamped * 0.16 : 1;

  // 24 radial waveform bars driven by actual audioLevel
  const bars = Array.from({ length: 24 }, (_, idx) => {
    const angle = (idx / 24) * 360;
    const harmonic = isActiveAudio
      ? 0.35 + 0.65 * Math.abs(Math.sin((idx * 1.1 + clamped * 8) * Math.PI * 0.5)) * clamped
      : 0;
    const barHeight = isActiveAudio ? 6 + Math.round(harmonic * 20) : 4;
    return { angle, barHeight };
  });

  const handleClick = () => {
    if (disabled) return;
    if (isSpeaking && onStopSpeaking) {
      onStopSpeaking();
      return;
    }
    onToggleMic();
  };

  return (
    <div className="flex flex-col items-center justify-center py-4 select-none">
      <div className="relative w-56 h-56 flex items-center justify-center">
        {/* Outer reactive acoustic ring */}
        <div
          className="absolute inset-4 rounded-full border transition-transform duration-75"
          style={{
            borderColor: meta.ringColor,
            opacity: isActiveAudio ? 0.35 : 0.14,
            transform: `scale(${outerScale})`,
          }}
        />
        {/* Middle reactive ring */}
        <div
          className="absolute inset-9 rounded-full border transition-transform duration-75"
          style={{
            borderColor: meta.ringColor,
            opacity: isActiveAudio ? 0.55 : 0.22,
            transform: `scale(${midScale})`,
          }}
        />

        {/* Radial Audio Waveform Bars */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          {bars.map((b, i) => (
            <div
              key={i}
              className="absolute w-0.5 rounded-full transition-all duration-75"
              style={{
                height: `${b.barHeight}px`,
                backgroundColor: meta.ringColor,
                opacity: isActiveAudio ? 0.85 : 0.18,
                transform: `rotate(${b.angle}deg) translateY(-80px)`,
              }}
            />
          ))}
        </div>

        {/* Central Interactive Button */}
        <button
          type="button"
          onClick={handleClick}
          disabled={disabled}
          aria-label={isListening ? "Stop recording" : isSpeaking ? "Stop response" : "Start voice command"}
          className="relative z-10 w-28 h-28 rounded-full border-2 flex flex-col items-center justify-center shadow-sm transition-all duration-150 cursor-pointer hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
          style={{
            backgroundColor: meta.coreBg,
            borderColor: meta.ringColor,
            color: meta.coreText,
          }}
        >
          {state === "idle" && <Mic className="w-8 h-8" />}
          {state === "listening" && <Square className="w-7 h-7 fill-current" />}
          {state === "processing" && <Loader2 className="w-8 h-8 animate-spin" />}
          {state === "agent_execution" && <Bot className="w-8 h-8 animate-pulse" />}
          {state === "speaking" && <Volume2 className="w-8 h-8" />}
          {state === "completed" && <Check className="w-8 h-8" />}
          {state === "error" && <AlertTriangle className="w-8 h-8" />}
          <span className="text-[12px] font-medium uppercase tracking-wider mt-1.5">
            {isListening
              ? "Stop"
              : isSpeaking
              ? "Interrupt"
              : state === "idle" || state === "completed" || state === "error"
              ? "Speak"
              : "Active"}
          </span>
        </button>
      </div>

      {/* State Caption */}
      <div className="text-center mt-2 space-y-1 max-w-sm">
        <div className="inline-flex items-center gap-2">
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: meta.ringColor }}
          />
          <p className="text-[16px] font-medium text-[#0F172A]">{meta.label}</p>
        </div>
        <p className="text-[14px] text-[#475569]">{meta.sublabel}</p>
        {state === "error" && (
          <p className="inline-flex items-center gap-1 text-[11px] text-[#C94D4D]">
            <MicOff className="w-3 h-3" /> Check microphone permission or use typed input
          </p>
        )}
      </div>
    </div>
  );
}
