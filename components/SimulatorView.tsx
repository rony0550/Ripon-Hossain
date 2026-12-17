'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import {
  Send,
  RotateCcw,
  CheckCheck,
  Loader2,
  AlertCircle,
  SlidersHorizontal,
  ShoppingBag,
  Mic,
  X,
  Check,
} from 'lucide-react';
import type {
  AgentConfig,
  CapturedOrderDraft,
  CatalogProduct,
  ChatMessage,
  DashboardTab,
  ProductAttachment,
} from '@/lib/types';

const BAR_COUNT = 22;
const MAX_RECORD_SECONDS = 120;

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) return type;
  }
  return '';
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

interface SimulatorViewProps {
  config: AgentConfig;
  catalogProducts?: CatalogProduct[];
  uiLang?: 'en' | 'bn';
  onNavigate: (tab: DashboardTab) => void;
  onOrderCaptured?: (order: CapturedOrderDraft) => void;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function renderFormattedText(text: string) {
  // Safely render **bold** markdown segments without dangerouslySetInnerHTML
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function ProductCard({
  product,
  disabled,
  onOrder,
}: {
  product: ProductAttachment;
  disabled: boolean;
  onOrder: (title: string) => void;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(product.imageUrl) && !imgFailed;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
      {showImage ? (
        <img
          src={product.imageUrl}
          alt={product.title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-44 w-full object-cover bg-slate-100"
        />
      ) : (
        <div className="h-28 w-full bg-gradient-to-br from-emerald-50 to-slate-100 flex flex-col items-center justify-center text-slate-400">
          <ShoppingBag className="h-6 w-6 text-emerald-600/70" />
          <span className="mt-1 text-[11px] font-medium text-slate-500">
            No photo added yet
          </span>
        </div>
      )}
      <div className="p-2.5 flex items-center justify-between gap-2 bg-white">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-slate-900 truncate">
            {product.title}
          </p>
          {product.price && (
            <p className="text-xs font-mono text-emerald-700 mt-0.5">
              {product.price}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onOrder(product.title)}
          className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          Order this
        </button>
      </div>
    </div>
  );
}

export default function SimulatorView({
  config,
  catalogProducts = [],
  uiLang = 'en',
  onNavigate,
  onOrderCaptured,
}: SimulatorViewProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-1',
      role: 'assistant',
      text: config.welcomeMessage,
      timestamp: '10:00 AM',
    },
  ]);
  const [capturedOrdersByMsgId, setCapturedOrdersByMsgId] = useState<
    Record<string, CapturedOrderDraft>
  >({});
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BAR_COUNT).fill(0.18));
  const [livePhoneDisplay, setLivePhoneDisplay] = useState<string | null>(null);
  const [liveVerifiedName, setLiveVerifiedName] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const cancelledRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/whatsapp/profile')
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            configured?: boolean;
            displayPhoneNumber?: string | null;
            verifiedName?: string | null;
          } | null
        ) => {
          if (!active || !data?.configured) return;
          if (data.displayPhoneNumber) {
            setLivePhoneDisplay(data.displayPhoneNumber);
          }
          if (data.verifiedName) {
            setLiveVerifiedName(data.verifiedName);
          }
        }
      )
      .catch(() => {
        // Keep configured display number fallback
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  function cleanupAudioResources() {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  }

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore stop error on unmount
        }
      }
      cleanupAudioResources();
    };
  }, []);

  async function transcribeAudioBlob(blob: Blob) {
    setVoiceMode('transcribing');
    setErrorMsg(null);
    try {
      const formData = new FormData();
      const ext = blob.type.includes('mp4')
        ? 'm4a'
        : blob.type.includes('ogg')
        ? 'ogg'
        : 'webm';
      formData.append('audio', blob, `voice.${ext}`);

      const res = await fetch('/api/agent/transcribe', {
        method: 'POST',
        body: formData,
      });

      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Could not transcribe audio.');
      }

      const transcript = (data.text || '').trim();
      if (!transcript) {
        setErrorMsg(
          uiLang === 'bn'
            ? 'কোনো স্পষ্ট কথা শোনা যায়নি। আবার চেষ্টা করুন।'
            : 'No clear speech detected. Please try again.'
        );
      } else {
        setInput((prev) => {
          const base = prev.trim();
          return base ? `${base} ${transcript}` : transcript;
        });
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : uiLang === 'bn'
          ? 'ভয়েস ট্রান্সক্রিপ্ট করা যায়নি।'
          : 'Failed to transcribe voice.'
      );
    } finally {
      setVoiceMode('idle');
      setRecordSeconds(0);
      setLevels(Array(BAR_COUNT).fill(0.18));
    }
  }

  async function startVoiceRecording() {
    if (voiceMode !== 'idle' || sending) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorMsg(
        uiLang === 'bn'
          ? 'এই ব্রাউজারে অডিও রেকর্ডিং সাপোর্টেড নয়।'
          : 'Audio recording is not supported in this browser.'
      );
      return;
    }

    setErrorMsg(null);
    cancelledRef.current = false;
    audioChunksRef.current = [];
    setRecordSeconds(0);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldCancel = cancelledRef.current;
        const chunks = audioChunksRef.current;
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        cleanupAudioResources();

        if (shouldCancel || chunks.length === 0) {
          setVoiceMode('idle');
          setRecordSeconds(0);
          setLevels(Array(BAR_COUNT).fill(0.18));
          return;
        }

        const audioBlob = new Blob(chunks, { type: finalType });
        void transcribeAudioBlob(audioBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(200);
      setVoiceMode('recording');

      // Live audio waveform visualizer using Web Audio API AnalyserNode
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        audioContextRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(dataArray);
          const nextBars: number[] = [];
          const step = Math.max(1, Math.floor(dataArray.length / BAR_COUNT));
          for (let i = 0; i < BAR_COUNT; i += 1) {
            const val = dataArray[Math.min(i * step, dataArray.length - 1)] || 0;
            const normalized = Math.max(0.14, Math.min(1, val / 180));
            nextBars.push(normalized);
          }
          setLevels(nextBars);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }

      // Duration timer with 2-minute safety cap
      timerRef.current = setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev + 1 >= MAX_RECORD_SECONDS) {
            if (
              mediaRecorderRef.current &&
              mediaRecorderRef.current.state === 'recording'
            ) {
              mediaRecorderRef.current.stop();
            }
            return MAX_RECORD_SECONDS;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupAudioResources();
      setVoiceMode('idle');
      const isDenied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setErrorMsg(
        isDenied
          ? uiLang === 'bn'
            ? 'মাইক্রোফোন ব্যবহারের অনুমতি পাওয়া যায়নি। ব্রাউজার সেটিংস থেকে মাইক অনুমতি দিন।'
            : 'Microphone permission denied. Please allow microphone access in your browser.'
          : uiLang === 'bn'
          ? 'মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।'
          : 'Could not start microphone. Please try again.'
      );
    }
  }

  function cancelVoiceRecording() {
    cancelledRef.current = true;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    } else {
      cleanupAudioResources();
      setVoiceMode('idle');
      setRecordSeconds(0);
    }
  }

  function confirmVoiceRecording() {
    cancelledRef.current = false;
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.stop();
    }
  }

  async function sendMessage(rawText: string) {
    const text = rawText.trim();
    if (!text || sending) return;
    if (voiceMode === 'recording') cancelVoiceRecording();

    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
      timestamp: nowTimeLabel(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: text,
          history: messages
            .filter((m) => !m.error)
            .map((m) => ({ role: m.role, text: m.text })),
          config,
          catalogProducts,
        }),
      });

      const rawBody = await res.text();
      let data: {
        reply?: string;
        attachments?: ProductAttachment[];
        capturedOrder?: CapturedOrderDraft | null;
        latencyMs?: number;
        model?: string;
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = {
          error: `Unexpected server response (HTTP ${res.status}). Please retry.`,
        };
      }

      if (!res.ok || !data.reply) {
        const message =
          data.error ||
          `Could not get a reply from the server (HTTP ${res.status}).`;
        setErrorMsg(message);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: message,
            timestamp: nowTimeLabel(),
            error: true,
          },
        ]);
        return;
      }

      const replyId = `a-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: 'assistant',
          text: data.reply as string,
          attachments: Array.isArray(data.attachments)
            ? data.attachments
            : undefined,
          timestamp: nowTimeLabel(),
          latencyMs: data.latencyMs,
          model: data.model,
        },
      ]);

      if (data.capturedOrder && typeof data.capturedOrder === 'object') {
        const orderDraft = data.capturedOrder;
        setCapturedOrdersByMsgId((prev) => ({ ...prev, [replyId]: orderDraft }));
        onOrderCaptured?.(orderDraft);
      }
    } catch (err) {
      const fallbackErr =
        err instanceof DOMException && err.name === 'AbortError'
          ? 'The reply took too long (timed out). Please try again.'
          : err instanceof Error
          ? `Connection error: ${err.message}`
          : 'Network error while contacting /api/agent/chat.';
      setErrorMsg(fallbackErr);
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: fallbackErr,
          timestamp: nowTimeLabel(),
          error: true,
        },
      ]);
    } finally {
      clearTimeout(timeoutId);
      setSending(false);
    }
  }

  function handleReset() {
    setErrorMsg(null);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: config.welcomeMessage,
        timestamp: nowTimeLabel(),
      },
    ]);
  }

  const activeKb = config.knowledgeBase.filter((k) => k.enabled).length;
  const productsWithImages = config.knowledgeBase.filter(
    (k) => k.enabled && Boolean(k.imageUrl)
  ).length;

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {uiLang === 'bn' ? 'লাইভ হোয়াটসঅ্যাপ সিমুলেটর' : 'Live WhatsApp Simulator'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 hidden sm:block">
            Test how {config.agentName} responds with strict catalog &amp; knowledge memory ({productsWithImages + catalogProducts.filter((p) => Boolean(p.imageUrl)).length} items with photos).
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {uiLang === 'bn' ? 'চ্যাট রিসেট' : 'Reset chat'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* WhatsApp Chat Window */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col h-[calc(100dvh-15.5rem)] min-h-[430px] max-h-[620px] lg:h-[620px]">
          {/* WhatsApp Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-emerald-800 text-white shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold shrink-0">
                {(config.agentName || 'A').slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-tight truncate">
                  {liveVerifiedName || config.agentName} · {config.businessName}
                </p>
                <p className="text-xs text-emerald-100/90 truncate">
                  WhatsApp Business Preview ·{' '}
                  {livePhoneDisplay || config.whatsappDisplayNumber}
                </p>
              </div>
            </div>
          </div>

          {/* Messages canvas */}
          <div
            className="flex-1 overflow-y-auto waflow-scroll px-4 py-5 space-y-3"
            style={{ backgroundColor: '#EFEAE2' }}
          >
            <div className="flex justify-center">
              <span className="rounded-md bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-600 shadow-xs">
                Today · Live test session
              </span>
            </div>

            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[78%] rounded-xl px-3.5 py-2.5 shadow-xs space-y-2.5 ${
                      msg.error
                        ? 'bg-red-50 text-red-900 border border-red-200'
                        : isUser
                        ? 'bg-emerald-100 text-slate-900 rounded-tr-xs'
                        : 'bg-white text-slate-900 rounded-tl-xs'
                    }`}
                  >
                    {msg.error && (
                      <div className="flex items-center gap-1.5 text-xs font-medium text-red-700">
                        <AlertCircle className="h-3.5 w-3.5" />
                        Reply error
                      </div>
                    )}
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {renderFormattedText(msg.text)}
                    </p>

                    {/* Attached Product Image Cards */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div
                        className={`grid gap-2 pt-1 ${
                          msg.attachments.length > 1
                            ? 'grid-cols-1 sm:grid-cols-2'
                            : 'grid-cols-1 max-w-[260px]'
                        }`}
                      >
                        {msg.attachments.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            disabled={sending}
                            onOrder={(title) =>
                              void sendMessage(`I want to order ${title}`)
                            }
                          />
                        ))}
                      </div>
                    )}

                    {/* Inline Captured Order Receipt */}
                    {capturedOrdersByMsgId[msg.id] && (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-1.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-emerald-900">
                            {uiLang === 'bn'
                              ? 'অর্ডার সেভ হয়েছে'
                              : 'Order saved to Orders'}
                          </span>
                          <button
                            type="button"
                            onClick={() => onNavigate('orders')}
                            className="font-medium text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {uiLang === 'bn' ? 'অর্ডার দেখুন →' : 'View Orders →'}
                          </button>
                        </div>
                        <p className="text-slate-700">
                          {capturedOrdersByMsgId[msg.id].productName} ×{' '}
                          {capturedOrdersByMsgId[msg.id].quantity}
                          {capturedOrdersByMsgId[msg.id].price
                            ? ` · ${capturedOrdersByMsgId[msg.id].price}`
                            : ''}
                        </p>
                        <p className="text-slate-600">
                          {capturedOrdersByMsgId[msg.id].customerName || 'Customer'}
                          {capturedOrdersByMsgId[msg.id].phoneNumber
                            ? ` · ${capturedOrdersByMsgId[msg.id].phoneNumber}`
                            : ''}
                        </p>
                        {capturedOrdersByMsgId[msg.id].address && (
                          <p className="text-slate-500">
                            {capturedOrdersByMsgId[msg.id].address}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                      {msg.model && <span className="truncate max-w-[160px]">{msg.model} ·</span>}
                      {typeof msg.latencyMs === 'number' && (
                        <span>{msg.latencyMs}ms ·</span>
                      )}
                      <span>{msg.timestamp}</span>
                      {isUser && (
                        <CheckCheck className="h-3.5 w-3.5 text-sky-600" />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-xl rounded-tl-xs bg-white px-3.5 py-2.5 shadow-xs flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  {config.agentName} is typing…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {errorMsg && (
            <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          {/* Mobile Quick Test Prompt Strip */}
          {voiceMode === 'idle' && config.quickPrompts.length > 0 && (
            <div className="lg:hidden flex items-center gap-1.5 border-t border-slate-200 bg-white px-3 py-2 overflow-x-auto waflow-scroll shrink-0">
              {config.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(prompt)}
                  className="min-h-[34px] rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-900 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Composer (ChatGPT-style voice recorder + standard input) */}
          {voiceMode !== 'idle' ? (
            <div className="flex items-center gap-2.5 border-t border-slate-200 bg-slate-50 px-3 py-2.5 shrink-0">
              {voiceMode === 'recording' ? (
                <>
                  <button
                    type="button"
                    onClick={cancelVoiceRecording}
                    title={uiLang === 'bn' ? 'বাতিল করুন' : 'Cancel recording'}
                    aria-label="Cancel recording"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="flex-1 min-w-0 h-11 rounded-full border border-emerald-200 bg-white px-4 flex items-center gap-3 overflow-hidden">
                    <span className="inline-block h-2 w-2 rounded-full bg-red-500 animate-pulse shrink-0" />
                    <div
                      className="flex-1 flex items-center justify-center gap-[3px] h-6 overflow-hidden"
                      aria-hidden="true"
                    >
                      {levels.map((level, idx) => (
                        <span
                          key={idx}
                          className="w-[3px] rounded-full bg-emerald-600 transition-all duration-75"
                          style={{ height: `${Math.round(level * 22)}px` }}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-600 shrink-0">
                      {formatDuration(recordSeconds)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={confirmVoiceRecording}
                    title={
                      uiLang === 'bn'
                        ? 'শেষ করুন ও টেক্সটে রূপান্তর করুন'
                        : 'Stop & transcribe'
                    }
                    aria-label="Stop and transcribe"
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer shrink-0"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </>
              ) : (
                <div className="flex-1 h-11 rounded-full border border-emerald-200 bg-white px-4 flex items-center justify-center gap-2 text-xs font-medium text-emerald-800">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                  <span>
                    {uiLang === 'bn'
                      ? 'আপনার কথা টেক্সটে রূপান্তর হচ্ছে…'
                      : 'Transcribing your voice…'}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="flex items-center gap-2 border-t border-slate-200 bg-slate-50 p-2.5 sm:p-3 shrink-0"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  uiLang === 'bn'
                    ? 'মেসেজ লিখুন (বাংলা বা ইংরেজি)...'
                    : 'Type a customer message...'
                }
                disabled={sending}
                className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void startVoiceRecording()}
                disabled={sending}
                title={
                  uiLang === 'bn'
                    ? 'যেকোনো ভাষায় মুখে বলুন (AI ট্রান্সক্রিপশন)'
                    : 'Dictate in any language (AI transcription)'
                }
                aria-label="Start voice dictation"
                className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Mic className="h-4 w-4" />
              </button>
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 sm:px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          )}
        </div>

        {/* Right Side Panel */}
        <div className="lg:col-span-4 space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white p-5">
            <h2
              className="text-sm font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Quick test prompts
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Click any sample question to test the agent with product cards.
            </p>
            <div className="mt-3.5 space-y-2">
              {config.quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(prompt)}
                  className="w-full text-left rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-xs text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div>
              <h2
                className="text-sm font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Live context snapshot
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Add product photos inside Knowledge Base so the agent attaches image cards automatically.
              </p>
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Tone</dt>
                <dd className="font-medium text-slate-900 capitalize">{config.tone}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Language</dt>
                <dd className="font-medium text-slate-900 capitalize">
                  {config.replyLanguage === 'auto'
                    ? 'Auto-match customer'
                    : config.replyLanguage}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Knowledge &amp; catalog</dt>
                <dd className="font-medium text-slate-900 font-mono tabular-nums">
                  {activeKb} KB · {catalogProducts.length} catalog
                </dd>
              </div>
            </dl>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Add photos
              </button>
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Studio
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
