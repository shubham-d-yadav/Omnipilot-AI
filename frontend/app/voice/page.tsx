"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Mic,
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  WS_BASE_URL,
  fetchExecutions,
  processVoiceInstruction,
} from "@/lib/api";
import type { ExecutionRecord } from "@/lib/types";
import type { VoiceOrbState } from "@/components/VoiceOrb";
import { VoiceField3D } from "@/components/three/VoiceField3D";
import { ExecutionTimeline } from "@/components/ExecutionTimeline";

interface ConversationTurn {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  timestamp: string;
  mode?: string;
}

const SAMPLE_COMMANDS = [
  {
    label: "Hinglish Critical Safety (SiteGuard)",
    text: "Bhai Block C doosri manzil par bijli ki nangi taar seedhi ke paas hai, critical safety incident register karo aur electrician bhejo.",
  },
  {
    label: "Tanglish Electrical Alert (SiteGuard)",
    text: "Block B third floor pakkathula electrical wire expose aayirukku, urgent electrician assign pannunga.",
  },
  {
    label: "Mid-Sentence Spoken Correction",
    text: "Block A first floor... sorry make that Block D fourth floor. Exposed electrical cables near staircase. Assign electrician.",
  },
  {
    label: "RouteSync Shipment Delay",
    text: "Shipment SHP-9021 is delayed by 90 minutes at Gate 3 receiving bay. Reassign delivery.",
  },
  {
    label: "Conversational Undo Last",
    text: "Undo last action",
  },
];

// Minimal browser SpeechRecognition typing
interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string; confidence?: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function downsampleTo16kPcm16(
  input: Float32Array,
  inputRate: number
): Int16Array {
  const targetRate = 16000;
  if (inputRate <= targetRate) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / targetRate;
  const newLen = Math.round(input.length / ratio);
  const out = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    const sample = count > 0 ? sum / count : 0;
    const s = Math.max(-1, Math.min(1, sample));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export default function VoiceCommandCentrePage() {
  const { identity, health, liveRevision, addToast, refreshSystemState } = useApp();

  const [orbState, setOrbState] = useState<VoiceOrbState>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [runtimeOverride, setRuntimeOverride] = useState<{
    mode: "gemini_live_api" | "speech_and_text_fallback";
    note: string;
  } | null>(null);
  const [transcriptDraft, setTranscriptDraft] = useState("");
  const [liveInterim, setLiveInterim] = useState("");
  const [speechLang, setSpeechLang] = useState("en-IN");
  const [simulateNoise, setSimulateNoise] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationTurn[]>([]);
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [activeExecution, setActiveExecution] = useState<ExecutionRecord | null>(
    null
  );

  const { voiceMode, modeNote } = useMemo(() => {
    if (runtimeOverride) {
      return {
        voiceMode: runtimeOverride.mode,
        modeNote: runtimeOverride.note,
      };
    }
    if (health?.ai.live_api_available) {
      return {
        voiceMode: "gemini_live_api" as const,
        modeNote: `Gemini Live API ready (${health.ai.live_model})`,
      };
    }
    if (health) {
      return {
        voiceMode: "speech_and_text_fallback" as const,
        modeNote:
          "Gemini Live API credentials not configured — active mode: Browser Speech Recognition + Text Fallback",
      };
    }
    return {
      voiceMode: "speech_and_text_fallback" as const,
      modeNote: "Checking Gemini Live API availability...",
    };
  }, [health, runtimeOverride]);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const liveWsRef = useRef<WebSocket | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const playbackCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);
  const liveTranscriptRef = useRef<string>("");
  const asrConfidenceRef = useRef<number>(0.96);

  const loadExecutions = useCallback(async () => {
    try {
      const list = await fetchExecutions(identity, 15);
      setExecutions(list);
      if (list.length > 0) {
        setActiveExecution((prev) => {
          if (!prev) return list[0];
          return list.find((e) => e.execution_id === prev.execution_id) || list[0];
        });
      } else {
        setActiveExecution(null);
      }
    } catch {
      // handled by AppContext health banner
    }
  }, [identity]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const list = await fetchExecutions(identity, 15);
        if (!active) return;
        setExecutions(list);
        if (list.length > 0) {
          setActiveExecution((prev) => {
            if (!prev) return list[0];
            return list.find((e) => e.execution_id === prev.execution_id) || list[0];
          });
        } else {
          setActiveExecution(null);
        }
      } catch {
        // handled by AppContext health banner
      }
    })();
    return () => {
      active = false;
    };
  }, [identity, liveRevision]);

  const appendTurn = useCallback(
    (role: ConversationTurn["role"], text: string, mode?: string) => {
      setConversation((prev) => [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text,
          timestamp: new Date().toISOString(),
          mode,
        },
      ]);
    },
    []
  );

  const stopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (playbackCtxRef.current) {
      playbackCtxRef.current.close().catch(() => {});
      playbackCtxRef.current = null;
      nextPlayTimeRef.current = 0;
    }
    setAudioLevel(0);
    setOrbState("idle");
  }, []);

  const speakFallbackText = useCallback(
    (text: string) => {
      if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
        setOrbState("completed");
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.03;
      utter.onstart = () => {
        setOrbState("speaking");
        setAudioLevel(0.45);
      };
      utter.onend = () => {
        setAudioLevel(0);
        setOrbState("completed");
      };
      utter.onerror = () => {
        setAudioLevel(0);
        setOrbState("completed");
      };
      window.speechSynthesis.speak(utter);
    },
    [ttsEnabled]
  );

  const playPcm24kChunk = useCallback((base64Data: string, sampleRate = 24000) => {
    try {
      const binary = atob(base64Data);
      const len = binary.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
      const int16 = new Int16Array(bytes.buffer);
      const float32 = new Float32Array(int16.length);
      let energy = 0;
      for (let i = 0; i < int16.length; i++) {
        const s = int16[i] / 32768;
        float32[i] = s;
        energy += Math.abs(s);
      }
      setAudioLevel(Math.min(1, (energy / Math.max(1, int16.length)) * 5));

      if (!playbackCtxRef.current) {
        playbackCtxRef.current = new AudioContext({ sampleRate });
        nextPlayTimeRef.current = playbackCtxRef.current.currentTime;
      }
      const ctx = playbackCtxRef.current;
      const buffer = ctx.createBuffer(1, float32.length, sampleRate);
      buffer.copyToChannel(float32, 0);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
      src.start(startAt);
      nextPlayTimeRef.current = startAt + buffer.duration;
      setOrbState("speaking");
    } catch {
      // ignore malformed audio frame
    }
  }, []);

  const cleanupMic = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupMic();
      if (liveWsRef.current) liveWsRef.current.close();
      stopSpeaking();
    };
  }, [cleanupMic, stopSpeaking]);

  const submitTranscript = useCallback(
    async (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;
      setErrorMsg(null);
      liveTranscriptRef.current = "";
      setLiveInterim("");
      appendTurn("user", cleaned);
      setOrbState("processing");

      try {
        setTimeout(() => {
          setOrbState((cur) => (cur === "processing" ? "agent_execution" : cur));
        }, 350);

        const res = await processVoiceInstruction(identity, {
          transcript: cleaned,
          language_hint: speechLang,
          asr_confidence: simulateNoise ? 0.44 : asrConfidenceRef.current,
          noise_level_db: simulateNoise ? 84.0 : Math.round(38 + audioLevel * 35),
          previous_execution_id: activeExecution?.execution_id,
        });
        setActiveExecution(res.execution);
        setExecutions((prev) => [
          res.execution,
          ...prev.filter((e) => e.execution_id !== res.execution.execution_id),
        ]);
        appendTurn("assistant", res.spoken_response, res.ai_mode);
        await refreshSystemState();

        if (res.execution.status === "Failed") {
          setOrbState("error");
          setErrorMsg(res.execution.error_message || "Execution failed");
        } else {
          speakFallbackText(res.spoken_response);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Voice command failed";
        setErrorMsg(msg);
        setOrbState("error");
        appendTurn("system", `Error: ${msg}`);
        addToast({
          title: "Voice Processing Error",
          description: msg,
          variant: "error",
        });
      }
    },
    [
      identity,
      speechLang,
      simulateNoise,
      audioLevel,
      activeExecution,
      appendTurn,
      refreshSystemState,
      speakFallbackText,
      addToast,
    ]
  );

  const startEnergyMeter = useCallback((stream: MediaStream) => {
    const ctx = new AudioContext({ sampleRate: 16000 });
    audioCtxRef.current = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    analyserRef.current = analyser;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      setAudioLevel(Math.min(1, rms * 4.2));
      rafRef.current = requestAnimationFrame(tick);
    };
    tick();
    return { ctx, source };
  }, []);

  const stopRecording = useCallback(() => {
    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
      liveWsRef.current.send(JSON.stringify({ type: "audio_end" }));
    }
    cleanupMic();
    const captured = (liveTranscriptRef.current || liveInterim).trim();
    if (captured) {
      setTranscriptDraft("");
      submitTranscript(captured);
    } else {
      setOrbState("idle");
    }
  }, [cleanupMic, liveInterim, submitTranscript]);

  const startRecording = useCallback(async () => {
    setErrorMsg(null);
    stopSpeaking();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setOrbState("error");
      setErrorMsg(
        "Microphone API unavailable in this browser context. Use typed instruction input below."
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
    } catch (err) {
      setOrbState("error");
      setErrorMsg(
        err instanceof Error
          ? `Microphone permission denied or unavailable: ${err.message}`
          : "Microphone permission denied."
      );
      return;
    }

    micStreamRef.current = stream;
    setOrbState("listening");
    const { ctx, source } = startEnergyMeter(stream);

    // Attempt Gemini Live API WebSocket first when configured
    if (health?.ai.live_api_available) {
      const wsUrl = `${WS_BASE_URL}/ws/voice/live?org_id=${encodeURIComponent(
        identity.orgId
      )}&scope=${encodeURIComponent(identity.scope)}&user_id=${encodeURIComponent(
        identity.userId
      )}&user_name=${encodeURIComponent(identity.userName)}&user_role=${encodeURIComponent(
        identity.userRole
      )}`;
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "live.ready") {
            setRuntimeOverride({
              mode: "gemini_live_api",
              note: `Gemini Live API Connected (${msg.model})`,
            });

            // Stream 16kHz Int16 PCM chunks over WebSocket (with resampling if hardware uses 44.1/48kHz)
            const processor = ctx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;
            processor.onaudioprocess = (audioEv) => {
              if (ws.readyState !== WebSocket.OPEN) return;
              const input = audioEv.inputBuffer.getChannelData(0);
              const pcm16 = downsampleTo16kPcm16(input, ctx.sampleRate);
              const bytes = new Uint8Array(pcm16.buffer);
              let bin = "";
              for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
              ws.send(JSON.stringify({ type: "audio", data: btoa(bin) }));
            };
            source.connect(processor);
            processor.connect(ctx.destination);
          } else if (msg.type === "fallback_required") {
            setRuntimeOverride({
              mode: "speech_and_text_fallback",
              note: msg.reason || "Switched to Speech + Text Fallback",
            });
            ws.close();
            startBrowserSpeechRecognition();
          } else if (msg.type === "input_transcript") {
            const next = `${liveTranscriptRef.current} ${msg.text}`.trim();
            liveTranscriptRef.current = next;
            setLiveInterim(next);
          } else if (msg.type === "output_transcript") {
            appendTurn("assistant", msg.text, "gemini_live_api");
          } else if (msg.type === "audio") {
            playPcm24kChunk(msg.data, msg.sample_rate || 24000);
          } else if (msg.type === "agent_executing") {
            setOrbState("agent_execution");
            appendTurn("user", msg.instruction, "gemini_live_api");
          } else if (msg.type === "execution") {
            setActiveExecution(msg.execution);
            loadExecutions();
            refreshSystemState();
          } else if (msg.type === "interrupted") {
            stopSpeaking();
          } else if (msg.type === "turn_complete") {
            setAudioLevel(0);
            setOrbState("completed");
          }
        } catch {
          // ignore parse error
        }
      };

      ws.onerror = () => {
        setRuntimeOverride({
          mode: "speech_and_text_fallback",
          note: "Gemini Live WebSocket unavailable — switched to Speech + Text Fallback",
        });
        startBrowserSpeechRecognition();
      };
      return;
    }

    startBrowserSpeechRecognition();

    function startBrowserSpeechRecognition() {
      const win = window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      };
      const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechRec) {
        setRuntimeOverride({
          mode: "speech_and_text_fallback",
          note: "Microphone active (Web Speech API unsupported in this browser — type transcript below or stop to submit).",
        });
        return;
      }
      const rec = new SpeechRec();
      recognitionRef.current = rec;
      rec.lang = speechLang;
      rec.interimResults = true;
      rec.continuous = true;

      let finalBuffer = "";
      rec.onresult = (event) => {
        let interim = "";
        let latestConf = 0.94;
        for (let i = 0; i < event.results.length; i++) {
          const r = event.results[i];
          if (typeof r[0].confidence === "number" && r[0].confidence > 0) {
            latestConf = r[0].confidence;
          }
          if (r.isFinal) {
            finalBuffer += ` ${r[0].transcript}`;
          } else {
            interim += ` ${r[0].transcript}`;
          }
        }
        asrConfidenceRef.current = latestConf;
        const combined = `${finalBuffer} ${interim}`.trim();
        liveTranscriptRef.current = combined;
        setLiveInterim(combined);
        setTranscriptDraft(combined);
      };
      rec.onerror = (ev) => {
        if (ev.error !== "aborted" && ev.error !== "no-speech") {
          setErrorMsg(`Speech recognition error: ${ev.error}`);
        }
      };
      rec.onend = () => {
        recognitionRef.current = null;
      };
      rec.start();
    }
  }, [
    health,
    identity,
    speechLang,
    startEnergyMeter,
    stopSpeaking,
    appendTurn,
    playPcm24kChunk,
    loadExecutions,
    refreshSystemState,
  ]);

  const handleToggleMic = () => {
    if (orbState === "listening") {
      stopRecording();
    } else {
      startRecording();
    }
  };

  return (
    <div className="space-y-6">
      {/* Voice Mode Status Strip */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-2 h-2 rounded-full ${
              voiceMode === "gemini_live_api"
                ? "bg-[var(--status-success)]"
                : "bg-[var(--status-warning)]"
            }`}
          />
          <span className="text-xs font-semibold text-[var(--ink-primary)]">
            Active Voice Mode:{" "}
            <span className="font-mono-tech text-[var(--brand-primary)]">
              {voiceMode === "gemini_live_api"
                ? "Gemini Live Bidirectional Audio"
                : "Speech / Text Fallback -> Backend Orchestrator"}
            </span>
          </span>
        </div>
        <p className="text-xs text-[var(--ink-secondary)]">{modeNote}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Column: Voice Interaction Console */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
                Voice Interaction Console
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Voice recognition language"
                  value={speechLang}
                  onChange={(e) => setSpeechLang(e.target.value)}
                  className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md px-2 py-1 text-[11px] font-mono-tech text-[var(--ink-primary)] cursor-pointer"
                >
                  <option value="en-IN">en-IN (Hinglish/IN)</option>
                  <option value="hi-IN">hi-IN (Hindi)</option>
                  <option value="ta-IN">ta-IN (Tamil/Tanglish)</option>
                  <option value="en-US">en-US (English)</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSimulateNoise((v) => !v)}
                  className={`px-2 py-1 rounded-md border text-[11px] font-mono-tech cursor-pointer ${
                    simulateNoise
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "border-[var(--border-hairline)] text-[var(--ink-secondary)]"
                  }`}
                  title="Test low-confidence noisy field exception"
                >
                  {simulateNoise ? "Noise Sim: ON" : "Noise Sim"}
                </button>
                <button
                  type="button"
                  onClick={() => setTtsEnabled((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[var(--border-hairline)] text-xs text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer"
                  title="Toggle spoken responses"
                >
                  {ttsEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-[var(--status-success)]" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  {ttsEnabled ? "Audio On" : "Muted"}
                </button>
                {orbState === "speaking" && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--status-critical)] text-white text-xs cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                )}
              </div>
            </div>

            {/* Three.js Acoustic 3D Viewport */}
            <VoiceField3D
              state={orbState}
              audioLevel={audioLevel}
              onToggleMic={handleToggleMic}
              onStopSpeaking={stopSpeaking}
            />

            {liveInterim && (
              <div className="bg-[var(--surface-subtle)] border border-[var(--border-hairline)] rounded-md p-3 text-xs">
                <p className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)] mb-1">
                  Live Transcript
                </p>
                <p className="text-[var(--ink-primary)]">{liveInterim}</p>
              </div>
            )}

            {errorMsg && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-md p-3 text-xs text-[var(--status-critical)] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Text Input Fallback */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!transcriptDraft.trim()) return;
                const txt = transcriptDraft;
                setTranscriptDraft("");
                submitTranscript(txt);
              }}
              className="space-y-2 pt-2 border-t border-[var(--border-hairline)]"
            >
              <label className="block text-[11px] font-mono-tech uppercase text-[var(--ink-muted)]">
                Instruction Input / Fallback Transcript
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={transcriptDraft}
                  onChange={(e) => setTranscriptDraft(e.target.value)}
                  placeholder="Describe an operational incident or shipment delay..."
                  className="flex-1 bg-[var(--surface-app)] border border-[var(--border-hairline)] rounded-md px-3 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-muted)] focus:outline-none focus:border-[var(--brand-primary)]"
                />
                <button
                  type="submit"
                  disabled={!transcriptDraft.trim() || orbState === "processing"}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[var(--accent-action)] text-white text-xs font-medium hover:bg-[var(--accent-action-hover)] disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Run
                </button>
              </div>
            </form>

            {/* Sample Evaluator Commands */}
            <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
              <p className="text-[11px] font-mono-tech uppercase text-[var(--ink-muted)] flex items-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[var(--accent-action)]" />
                Quick Evaluator Test Prompts
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {SAMPLE_COMMANDS.map((cmd) => (
                  <button
                    key={cmd.label}
                    type="button"
                    onClick={() => submitTranscript(cmd.text)}
                    className="text-left border border-[var(--border-hairline)] rounded-md px-3 py-2 bg-[var(--surface-subtle)]/60 hover:bg-[var(--surface-hover)] hover:border-[var(--brand-primary)]/40 transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-medium text-[var(--brand-primary)]">
                      {cmd.label}
                    </p>
                    <p className="text-[11px] text-[var(--ink-secondary)] truncate">
                      {cmd.text}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Conversation History */}
          <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Session Transcript History
              </h3>
              <span className="font-mono-tech text-[11px] text-[var(--ink-muted)]">
                {conversation.length} turns
              </span>
            </div>
            {conversation.length === 0 ? (
              <p className="text-xs text-[var(--ink-secondary)] py-4 text-center">
                Speak via the 3D acoustic sphere or select a sample command to start.
              </p>
            ) : (
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {conversation.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-md border px-3 py-2 text-xs ${
                      turn.role === "user"
                        ? "bg-[var(--surface-subtle)] border-[var(--border-hairline)]"
                        : turn.role === "system"
                        ? "bg-red-500/10 border-red-500/30 text-[var(--status-critical)]"
                        : "bg-sky-500/8 border-sky-500/20"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono-tech text-[var(--ink-muted)] mb-1">
                      <span className="uppercase font-semibold">
                        {turn.role === "user" ? (
                          <span className="inline-flex items-center gap-1">
                            <Mic className="w-3 h-3" /> {identity.userName}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--brand-primary)]">
                            <Bot className="w-3 h-3" /> OmniPilot AI
                          </span>
                        )}
                      </span>
                      <span>{new Date(turn.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-[var(--ink-primary)] leading-relaxed">
                      {turn.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Execution Timeline & Approval */}
        <div className="lg:col-span-7 space-y-4">
          {activeExecution ? (
            <ExecutionTimeline
              execution={activeExecution}
              onUpdated={(updated) => {
                setActiveExecution(updated);
                loadExecutions();
                speakFallbackText(updated.assistant_response);
              }}
            />
          ) : (
            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-12 text-center space-y-2 shadow-sm">
              <Bot className="w-8 h-8 text-[var(--brand-primary)] mx-auto" />
              <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                No Execution Selected
              </h3>
              <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
                Issue a spoken or typed instruction on the left. Every Supervisor classification, specialist plan, approval gate, and backend verification step will stream here in real time.
              </p>
            </div>
          )}

          {/* Recent Executions Selector */}
          {executions.length > 0 && (
            <div className="bg-[var(--surface-card)] border border-[var(--border-hairline)] rounded-lg p-4 space-y-3 shadow-sm">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                Recent Voice &amp; Agent Executions
              </h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {executions.map((ex) => {
                  const selected = activeExecution?.execution_id === ex.execution_id;
                  return (
                    <button
                      key={ex.execution_id}
                      type="button"
                      onClick={() => setActiveExecution(ex)}
                      className={`w-full text-left flex items-center justify-between gap-3 px-3 py-2 rounded-md border text-xs cursor-pointer transition-colors ${
                        selected
                          ? "bg-sky-500/10 border-[var(--brand-primary)]"
                          : "bg-[var(--surface-subtle)]/40 border-[var(--border-hairline)] hover:bg-[var(--surface-hover)]"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tech font-medium text-[var(--brand-primary)]">
                            {ex.execution_id}
                          </span>
                          <span className="font-mono-tech text-[10px] uppercase text-[var(--ink-muted)]">
                            {ex.selected_agent}
                          </span>
                        </div>
                        <p className="text-[var(--ink-primary)] truncate mt-0.5">
                          {ex.transcript}
                        </p>
                      </div>
                      <span className="font-mono-tech text-[11px] shrink-0 text-[var(--ink-secondary)]">
                        {ex.status}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
