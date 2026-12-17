'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  CheckCheck,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type { UiLang } from '@/lib/i18n';
import type {
  AgentConfig,
  CapturedOrderDraft,
  CatalogProduct,
  CatalogSourceConfig,
  ChatMessage,
  DashboardTab,
  ProductAttachment,
} from '@/lib/types';

interface SimulatorViewProps {
  config: AgentConfig;
  catalogProducts: CatalogProduct[];
  catalogSource?: CatalogSourceConfig;
  uiLang?: UiLang;
  onNavigate: (tab: DashboardTab) => void;
  onOrderCaptured: (draft: CapturedOrderDraft) => void;
}

interface ChatApiResponse {
  reply?: string;
  attachments?: ProductAttachment[];
  capturedOrder?: CapturedOrderDraft | null;
  latencyMs?: number;
  model?: string;
  provider?: string;
  error?: string;
}

function formatNowLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function createInitialMessages(welcomeMessage: string): ChatMessage[] {
  const trimmed = welcomeMessage.trim();
  if (!trimmed) return [];
  return [
    {
      id: 'sim-welcome',
      role: 'assistant',
      text: trimmed,
      timestamp: formatNowLabel(),
    },
  ];
}

export default function SimulatorView({
  config,
  catalogProducts,
  catalogSource,
  uiLang = 'en',
  onNavigate,
  onOrderCaptured,
}: SimulatorViewProps) {
  const isBn = uiLang === 'bn';
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    createInitialMessages(config.welcomeMessage)
  );
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [capturedOrderBanner, setCapturedOrderBanner] =
    useState<CapturedOrderDraft | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== 'inactive'
      ) {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  function handleResetConversation() {
    setMessages(createInitialMessages(config.welcomeMessage));
    setErrorBanner(null);
    setCapturedOrderBanner(null);
    inputRef.current?.focus();
  }

  async function sendMessage(rawText: string) {
    const cleaned = rawText.trim();
    if (!cleaned || sending) return;

    setErrorBanner(null);
    setInputText('');

    const userMsg: ChatMessage = {
      id: `sim-u-${Date.now()}`,
      role: 'user',
      text: cleaned,
      timestamp: formatNowLabel(),
    };

    const historyPayload = messages
      .filter((m) => !m.error && m.id !== 'sim-welcome')
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: cleaned,
          history: historyPayload,
          config,
          catalogProducts,
          catalogSource,
        }),
      });

      const data = (await res.json()) as ChatApiResponse;
      if (!res.ok || !data.reply) {
        throw new Error(
          data.error ||
            (isBn
              ? 'এজেন্টের উত্তর তৈরি করা যায়নি।'
              : 'Unable to generate agent reply.')
        );
      }

      const aiMsg: ChatMessage = {
        id: `sim-a-${Date.now()}`,
        role: 'assistant',
        text: data.reply,
        timestamp: formatNowLabel(),
        latencyMs: data.latencyMs,
        model: data.model,
        attachments: Array.isArray(data.attachments)
          ? data.attachments
          : undefined,
      };

      setMessages((prev) => [...prev, aiMsg]);

      if (data.capturedOrder) {
        setCapturedOrderBanner(data.capturedOrder);
        onOrderCaptured(data.capturedOrder);
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isBn
          ? 'রিপ্লাই পাঠাতে সমস্যা হয়েছে।'
          : 'Failed to contact agent API.';
      setErrorBanner(message);
      setMessages((prev) => [
        ...prev,
        {
          id: `sim-err-${Date.now()}`,
          role: 'assistant',
          text: message,
          timestamp: formatNowLabel(),
          error: true,
        },
      ]);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  async function handleToggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setErrorBanner(
        isBn
          ? 'এই ব্রাউজারে ভয়েস রেকর্ডিং সমর্থিত নয়।'
          : 'Voice recording is not supported in this browser.'
      );
      return;
    }

    setErrorBanner(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;

        setTranscribing(true);
        try {
          const formData = new FormData();
          formData.append('audio', blob, 'voice-note.webm');
          const res = await fetch('/api/agent/transcribe', {
            method: 'POST',
            body: formData,
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) {
            throw new Error(data.error || 'Transcription failed.');
          }
          if (data.text && data.text.trim()) {
            setInputText((prev) =>
              prev.trim() ? `${prev.trim()} ${data.text!.trim()}` : data.text!.trim()
            );
            inputRef.current?.focus();
          }
        } catch (err) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : isBn
              ? 'ভয়েস ট্রান্সক্রাইব করা যায়নি।'
              : 'Could not transcribe voice note.'
          );
        } finally {
          setTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      setErrorBanner(
        isBn
          ? 'মাইক্রোফোন পারমিশন পাওয়া যায়নি।'
          : 'Microphone access was denied or unavailable.'
      );
    }
  }

  const enabledKbCount = config.knowledgeBase.filter((k) => k.enabled).length;

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isBn ? 'লাইভ হোয়াটসঅ্যাপ সিমুলেটর' : 'Live WhatsApp Simulator'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {isBn
              ? 'আপনার সংযুক্ত এক্সেল/গুগল শিট ডাটা, FAQ ও অটোমেশন রুল ব্যবহার করে বাংলা বা ইংরেজিতে রিয়েল-টাইম টেস্ট করুন।'
              : 'Test multi-turn customer replies in real time using your attached sheets, knowledge base, and automation rules.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('agent')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {isBn ? 'স্টুডিও' : 'Studio'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('knowledge')}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {isBn ? 'ডাটা ও FAQ' : 'Data Hub'}
          </button>
          <button
            type="button"
            onClick={handleResetConversation}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isBn ? 'রিসেট' : 'Reset'}
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      {capturedOrderBanner && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>
              {isBn
                ? `নতুন অর্ডার ক্যাপচার হয়েছে: ${capturedOrderBanner.productName} (${capturedOrderBanner.customerName || 'Customer'})`
                : `Captured order: ${capturedOrderBanner.productName} for ${capturedOrderBanner.customerName || 'Customer'}`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="font-semibold text-emerald-800 underline cursor-pointer"
          >
            {isBn ? 'অর্ডার দেখুন →' : 'View in Orders →'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Chat Canvas */}
        <section className="lg:col-span-8 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col h-[calc(100dvh-16rem)] min-h-[460px] max-h-[760px]">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-emerald-900 text-white shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-full bg-emerald-700 flex items-center justify-center shrink-0">
                <Bot className="h-4.5 w-4.5 text-emerald-100" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {config.agentName} · {config.businessName}
                </p>
                <p className="text-[11px] text-emerald-200 truncate">
                  {isBn
                    ? `হোয়াটসঅ্যাপ স্যান্ডবক্স · ${enabledKbCount} নলেজ · ${catalogSource?.sources?.length ?? (catalogProducts.length > 0 ? 1 : 0)} ডাটা শিট`
                    : `WhatsApp Sandbox · ${enabledKbCount} KB entries · ${catalogSource?.sources?.length ?? (catalogProducts.length > 0 ? 1 : 0)} data sheets`}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-emerald-200 shrink-0">
              {config.tone}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto waflow-scroll bg-slate-50/70 px-4 sm:px-5 py-4 space-y-3">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] sm:max-w-[75%] rounded-xl px-3.5 py-2.5 border ${
                      msg.error
                        ? 'bg-red-50 border-red-200 text-red-900 rounded-tl-xs'
                        : isUser
                        ? 'bg-emerald-700 border-emerald-700 text-white rounded-tr-xs'
                        : 'bg-white border-slate-200 text-slate-900 rounded-tl-xs'
                    }`}
                  >
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {msg.text}
                    </p>

                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mt-2.5 grid gap-2">
                        {msg.attachments.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-900"
                          >
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="h-10 w-10 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="h-10 w-10 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                                <ShoppingBag className="h-4 w-4" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate">
                                {item.title}
                              </p>
                              {item.price && (
                                <p className="text-[11px] font-mono tabular-nums text-emerald-700">
                                  {item.price}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div
                      className={`mt-1.5 flex items-center justify-end gap-1.5 text-[11px] font-mono tabular-nums ${
                        msg.error
                          ? 'text-red-600'
                          : isUser
                          ? 'text-white/75'
                          : 'text-slate-400'
                      }`}
                    >
                      {msg.model && <span className="truncate max-w-[140px]">{msg.model} ·</span>}
                      {typeof msg.latencyMs === 'number' && (
                        <span>{msg.latencyMs}ms ·</span>
                      )}
                      <span>{msg.timestamp}</span>
                      {isUser && <CheckCheck className="h-3.5 w-3.5" />}
                    </div>
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-500 inline-flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                  <span>
                    {isBn ? 'এজেন্ট টাইপ করছে...' : `${config.agentName} is typing...`}
                  </span>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(inputText);
            }}
            className="border-t border-slate-200 bg-white p-2.5 sm:p-3 flex items-center gap-2 shrink-0"
          >
            <button
              type="button"
              onClick={() => void handleToggleRecording()}
              disabled={sending || transcribing}
              title={
                recording
                  ? isBn
                    ? 'রেকর্ডিং থামান'
                    : 'Stop recording'
                  : isBn
                  ? 'ভয়েস মেসেজ'
                  : 'Record voice message'
              }
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 ${
                recording
                  ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {transcribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : recording ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            <input
              ref={inputRef}
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              disabled={sending}
              placeholder={
                isBn
                  ? 'কাস্টমারের মতো একটি মেসেজ লিখুন...'
                  : 'Type a customer message to test...'
              }
              className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
            />

            <button
              type="submit"
              disabled={sending || !inputText.trim()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-45 cursor-pointer shrink-0"
            >
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">
                {isBn ? 'পাঠান' : 'Send'}
              </span>
            </button>
          </form>
        </section>

        {/* Quick Prompts & Active Grounding Context */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-emerald-600" />
              <h2
                className="text-sm font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'কুইক টেস্ট প্রম্পট' : 'Quick test prompts'}
              </h2>
            </div>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'এক ক্লিকে কাস্টমারের সাধারণ প্রশ্নগুলো টেস্ট করুন।'
                : 'Click any prompt to simulate a customer inquiry immediately.'}
            </p>
            <div className="space-y-2">
              {config.quickPrompts.map((prompt, idx) => (
                <button
                  key={`${idx}-${prompt}`}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(prompt)}
                  className="w-full text-left rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-900 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-2.5 text-xs text-slate-600">
            <h3
              className="text-sm font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn ? 'অ্যাক্টিভ গ্রাউন্ডিং কনটেক্সট' : 'Active grounding context'}
            </h3>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span>{isBn ? 'নলেজ এন্ট্রি' : 'Knowledge entries'}</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {enabledKbCount}
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span>{isBn ? 'সংযুক্ত শিট সোর্স' : 'Data sheet sources'}</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {catalogSource?.sources?.length ?? (catalogProducts.length > 0 ? 1 : 0)}
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span>{isBn ? 'ভাষা মোড' : 'Reply language'}</span>
              <span className="font-mono font-semibold text-slate-900 capitalize">
                {config.replyLanguage}
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
