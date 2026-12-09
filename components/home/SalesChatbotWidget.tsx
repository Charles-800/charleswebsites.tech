'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Bot,
  CalendarCheck2,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { buildWhatsAppUrl } from '@/lib/config/site';
import { useLanguage } from '@/lib/i18n/LanguageContext';

export interface OpenSalesChatDetail {
  prompt?: string;
  autoSend?: boolean;
}

interface SuggestedLink {
  label: string;
  href: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  suggestedLinks?: SuggestedLink[];
  offerLeadCapture?: boolean;
}

type VoiceState = 'IDLE' | 'LISTENING' | 'PROCESSING' | 'SPEAKING' | 'SANDBOX_READY';

const MAX_INPUT_LENGTH = 1200;
const SESSION_STORAGE_KEY = 'cw_sales_chat_history_v5';
const CLIENT_FETCH_TIMEOUT_MS = 28_000;

const SERVICE_OPTIONS = [
  'Website Design and Development',
  'Graphic Design',
  'AI Automation & AI Chatbot Development',
  'Custom Software & Mobile App Development',
  'Business Website Maintenance & Optimization',
  'E-Commerce & M-Pesa Integration',
  'Digital Solutions & SEO',
];

const BUDGET_OPTIONS = [
  'Starter Package (KES 39,890)',
  'Business Package (KES 52,660)',
  'Premium / Custom Quote (KES 65,000+)',
  'Not sure yet — Advise me',
];

function renderInlineText(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((segment, index) => {
    if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
      return (
        <strong key={index} className="font-bold text-[#151515]">
          {segment.slice(2, -2)}
        </strong>
      );
    }

    const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(segment);
    if (linkMatch) {
      const label = linkMatch[1];
      const rawUrl = linkMatch[2].trim();
      if (rawUrl.startsWith('/')) {
        return (
          <Link
            key={index}
            href={rawUrl}
            className="font-bold text-[#7137D8] underline decoration-[#7137D8]/40 underline-offset-2 hover:text-[#E5092F]"
          >
            {label}
          </Link>
        );
      }
      if (/^https?:\/\//i.test(rawUrl)) {
        return (
          <a
            key={index}
            href={rawUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-[#7137D8] underline decoration-[#7137D8]/40 underline-offset-2 hover:text-[#E5092F]"
          >
            {label}
          </a>
        );
      }
      return <React.Fragment key={index}>{label}</React.Fragment>;
    }

    return <React.Fragment key={index}>{segment}</React.Fragment>;
  });
}

function SafeAssistantMessage({ content }: { content: string }) {
  const blocks = content.split(/\n{2,}/).filter((b) => b.trim().length > 0);

  return (
    <div className="space-y-2.5 text-[13.5px] leading-relaxed text-[#27272A]">
      {blocks.map((block, bIdx) => {
        const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
        const isBulletList =
          lines.length > 0 && lines.every((line) => /^[-*•]\s+/.test(line));
        const isNumberedList =
          lines.length > 0 && lines.every((line) => /^\d+\.\s+/.test(line));
        const isHeading = lines.length === 1 && /^#{1,4}\s+/.test(lines[0]);

        if (isHeading) {
          return (
            <h4
              key={bIdx}
              className="font-[family-name:var(--font-jakarta)] text-[13.5px] font-extrabold text-[#151515]"
            >
              {renderInlineText(lines[0].replace(/^#{1,4}\s+/, ''))}
            </h4>
          );
        }

        if (isBulletList) {
          return (
            <ul key={bIdx} className="space-y-1.5 pl-4 list-disc marker:text-[#7137D8]">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInlineText(line.replace(/^[-*•]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }

        if (isNumberedList) {
          return (
            <ol key={bIdx} className="space-y-1.5 pl-4 list-decimal marker:font-bold marker:text-[#7137D8]">
              {lines.map((line, lIdx) => (
                <li key={lIdx}>{renderInlineText(line.replace(/^\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        }

        return (
          <p key={bIdx} className="whitespace-pre-line">
            {renderInlineText(block)}
          </p>
        );
      })}
    </div>
  );
}

export default function SalesChatbotWidget() {
  const { locale } = useLanguage();
  const isSw = locale === 'sw';

  const initialGreeting: ChatMessage = {
    id: 'welcome-greeting',
    role: 'assistant',
    content: isSw
      ? 'Karibu **Charles Websites**! Mimi ni **Msaidizi wa AI wa Charles Websites**. Washa **Voice Mode** hapa juu ili usikie AI ikizungumza majibu kwa sauti, au andika swali lako.'
      : 'Welcome to **Charles Websites**! I’m the **Charles Websites AI Assistant**. Switch ON **Voice Mode** above to hear AI speak responses aloud, or type your questions.',
    suggestedLinks: [
      {
        label: isSw ? 'Weka Miadi' : 'Book Consultation',
        href: '/book-appointment',
      },
      {
        label: isSw ? 'Tazama Bei' : 'Compare Packages',
        href: '/pricing',
      },
    ],
  };

  const quickPrompts = isSw
    ? [
        'Mnatoa huduma zipi?',
        'Tovuti inagharimu kiasi gani?',
        'Mnaweza kutengeneza tovuti ya kampuni ya mawakili?',
        'Nataka nukuu ya mradi wangu',
      ]
    : [
        'What services do you offer?',
        'How much does a website cost?',
        'Can you build a website for a law firm?',
        'Compare Starter & Business packages',
      ];

  const [isOpen, setIsOpen] = useState(false);
  const [showPromptTeaser, setShowPromptTeaser] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);

  // Voice Mode Master States
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('IDLE');
  const [continuousVoice, setContinuousVoice] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [activeAudioMessageId, setActiveAudioMessageId] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPausedAudio, setIsPausedAudio] = useState(false);
  const [sandboxVoiceNotice, setSandboxVoiceNotice] = useState(false);

  // Inline Quotation / Lead Capture Drawer inside widget
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadCustomerName, setLeadCustomerName] = useState('');
  const [leadBusinessName, setLeadBusinessName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadService, setLeadService] = useState(SERVICE_OPTIONS[0]);
  const [leadBudget, setLeadBudget] = useState('');
  const [leadDescription, setLeadDescription] = useState('');
  const [leadHoneypot, setLeadHoneypot] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const inFlightRef = useRef(false);
  const recognitionRef = useRef<any>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const restartTimerRef = useRef<any>(null);
  const sendMessageRef = useRef<any>(null);

  // Feature detection for Speech Recognition & Speech Synthesis
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (typeof window !== 'undefined') {
        const hasRecognition =
          'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
        const hasTts = 'speechSynthesis' in window;
        setSpeechSupported(hasRecognition);
        setTtsSupported(hasTts);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Hydrate conversation history per browser tab
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const valid = parsed.filter(
              (m): m is ChatMessage =>
                Boolean(m) &&
                typeof m.id === 'string' &&
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string'
            );
            if (valid.length > 0) {
              messagesRef.current = valid;
              setMessages(valid);
            }
          }
        }
      } catch {
        // Ignore storage access errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    messagesRef.current = messages;
    try {
      if (messages.length === 0) {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(messages.slice(-24)));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending, showLeadForm, voiceState]);

  const stopAllAudioAndListening = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {}
      mediaStreamRef.current = null;
    }
    setIsSpeaking(false);
    setActiveAudioMessageId(null);
    setIsPausedAudio(false);
    setVoiceState('IDLE');
  }, [ttsSupported]);

  // Cleanup on unmount or close
  useEffect(() => {
    return () => {
      stopAllAudioAndListening();
    };
  }, [stopAllAudioAndListening]);

  const speakText = useCallback(
    (textToSpeak: string, msgId: string, onFinish?: () => void) => {
      if (!ttsSupported || isMuted || !voiceModeActive) {
        if (onFinish) onFinish();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const cleanText = textToSpeak
          .replace(/\[[^\]]+\]\([^)]+\)/g, '')
          .replace(/[*#_`]/g, '')
          .trim();
        if (!cleanText) {
          if (onFinish) onFinish();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;
        utterance.lang = locale === 'sw' ? 'sw-KE' : 'en-US';

        utterance.onstart = () => {
          setVoiceState('SPEAKING');
          setIsSpeaking(true);
          setActiveAudioMessageId(msgId);
          setIsPausedAudio(false);
        };
        utterance.onend = () => {
          setIsSpeaking(false);
          setActiveAudioMessageId(null);
          setIsPausedAudio(false);
          if (onFinish) onFinish();
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          setActiveAudioMessageId(null);
          setIsPausedAudio(false);
          if (onFinish) onFinish();
        };

        window.speechSynthesis.speak(utterance);
      } catch {
        setIsSpeaking(false);
        setActiveAudioMessageId(null);
        if (onFinish) onFinish();
      }
    },
    [isMuted, locale, ttsSupported, voiceModeActive]
  );

  const togglePauseResumeAudio = () => {
    if (!ttsSupported) return;
    if (window.speechSynthesis.speaking) {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setIsPausedAudio(false);
        setVoiceState('SPEAKING');
        setIsSpeaking(true);
      } else {
        window.speechSynthesis.pause();
        setIsPausedAudio(true);
        setVoiceState('IDLE');
        setIsSpeaking(false);
      }
    }
  };

  const startListening = useCallback(() => {
    if (!voiceModeActive || inFlightRef.current || isSending) return;
    setSandboxVoiceNotice(false);

    if (!speechSupported) {
      setVoiceState('SANDBOX_READY');
      setSandboxVoiceNotice(true);
      return;
    }

    setErrorMessage(null);

    // Request getUserMedia gracefully; if blocked in iframe sandbox, switch seamlessly to Sandbox Voice/TTS Mode without showing permission errors
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        mediaStreamRef.current = stream;
        try {
          const SpeechRecognitionAPI =
            (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
          const recognition = new SpeechRecognitionAPI();
          recognitionRef.current = recognition;
          recognition.continuous = false;
          recognition.interimResults = true;
          recognition.lang = locale === 'sw' ? 'sw-KE' : 'en-US';

          recognition.onstart = () => {
            setVoiceState('LISTENING');
          };

          recognition.onresult = (event: any) => {
            let interim = '';
            let final = '';
            for (let i = event.resultIndex; i < event.results.length; ++i) {
              if (event.results[i].isFinal) {
                final += event.results[i][0].transcript;
              } else {
                interim += event.results[i][0].transcript;
              }
            }
            const spoken = (final || interim).trim();
            if (spoken) {
              setInputValue(spoken);
            }
          };

          recognition.onerror = () => {
            // Graceful fallback to sandbox ready mode if mic permission is restricted in preview frame
            setVoiceState('SANDBOX_READY');
            setSandboxVoiceNotice(true);
          };

          recognition.onend = () => {
            const currentInput = inputRef.current?.value || '';
            if (currentInput.trim().length > 0 && voiceModeActive) {
              void sendMessageRef.current?.(currentInput);
            } else if (voiceModeActive && voiceState === 'LISTENING') {
              setVoiceState('SANDBOX_READY');
            }
          };

          recognition.start();
        } catch {
          setVoiceState('SANDBOX_READY');
          setSandboxVoiceNotice(true);
        }
      })
      .catch(() => {
        // Graceful sandbox fallback: never show permission error banners, enable voice text-to-speech companion mode
        setVoiceState('SANDBOX_READY');
        setSandboxVoiceNotice(true);
      });
  }, [isSending, locale, speechSupported, voiceModeActive, voiceState]);

  const openLeadCaptureForm = useCallback(() => {
    const lastUserMessage = [...messagesRef.current]
      .reverse()
      .find((m) => m.role === 'user')?.content;
    if (lastUserMessage && !leadDescription.trim()) {
      setLeadDescription(lastUserMessage.slice(0, 400));
    }
    setLeadError(null);
    setShowLeadForm(true);
  }, [leadDescription]);

  const sendMessage = useCallback(
    async (textToSend: string, skipUserAppend = false) => {
      const trimmed = textToSend.trim().slice(0, MAX_INPUT_LENGTH);
      if (!trimmed || inFlightRef.current) return;

      inFlightRef.current = true;
      setErrorMessage(null);
      setLastFailedText(null);
      setShowLeadForm(false);
      setVoiceState('PROCESSING');

      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }

      let nextConversation = messagesRef.current;
      if (!skipUserAppend) {
        const userMessage: ChatMessage = {
          id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'user',
          content: trimmed,
        };
        nextConversation = [...messagesRef.current, userMessage];
        messagesRef.current = nextConversation;
        setMessages(nextConversation);
        setInputValue('');
      }

      setIsSending(true);

      const assistantId = `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      let appendedAssistant = false;
      let finalAssistantText = '';

      const appendOrUpdateAssistant = (
        textChunk: string,
        links?: SuggestedLink[],
        offerLeadCapture?: boolean
      ) => {
        if (textChunk) {
          finalAssistantText += textChunk;
        }
        setMessages((prev) => {
          const existingIdx = prev.findIndex((m) => m.id === assistantId);
          let updated: ChatMessage[];
          if (existingIdx >= 0) {
            updated = prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: textChunk ? m.content + textChunk : m.content,
                    suggestedLinks: links ?? m.suggestedLinks,
                    offerLeadCapture: offerLeadCapture ?? m.offerLeadCapture,
                  }
                : m
            );
          } else {
            updated = [
              ...prev,
              {
                id: assistantId,
                role: 'assistant',
                content: textChunk,
                suggestedLinks: links,
                offerLeadCapture,
              },
            ];
          }
          messagesRef.current = updated;
          return updated;
        });
        appendedAssistant = true;
      };

      const controller = new AbortController();
      const timeoutHandle = window.setTimeout(() => controller.abort(), CLIENT_FETCH_TIMEOUT_MS);

      try {
        const apiMessages = nextConversation.map((m) => ({
          role: m.role,
          content: m.content,
        }));

        const res = await fetch('/api/chat/sales-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            locale,
            stream: true,
            messages: apiMessages,
          }),
        });

        const contentType = (res.headers.get('content-type') || '').toLowerCase();

        if (res.ok && contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = '';

          const processEventBlock = (block: string) => {
            const lines = block.split('\n');
            let eventName = 'message';
            const dataLines: string[] = [];

            for (const rawLine of lines) {
              const line = rawLine.trimEnd();
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }

            if (dataLines.length === 0) return;
            const rawPayload = dataLines.join('\n');
            let parsed: {
              text?: string;
              suggestedLinks?: SuggestedLink[];
              offerLeadCapture?: boolean;
              error?: string;
            } | null = null;
            try {
              parsed = JSON.parse(rawPayload) as {
                text?: string;
                suggestedLinks?: SuggestedLink[];
                offerLeadCapture?: boolean;
                error?: string;
              };
            } catch {
              return;
            }

            if (eventName === 'chunk' && parsed?.text) {
              appendOrUpdateAssistant(parsed.text);
            } else if (eventName === 'done') {
              appendOrUpdateAssistant('', parsed?.suggestedLinks, parsed?.offerLeadCapture);
              if (finalAssistantText) {
                if (voiceModeActive && !isMuted) {
                  speakText(finalAssistantText, assistantId, () => {
                    if (voiceModeActive && continuousVoice && !sandboxVoiceNotice) {
                      restartTimerRef.current = window.setTimeout(() => {
                        startListening();
                      }, 700);
                    } else {
                      setVoiceState(sandboxVoiceNotice ? 'SANDBOX_READY' : 'IDLE');
                    }
                  });
                } else {
                  setVoiceState(sandboxVoiceNotice ? 'SANDBOX_READY' : 'IDLE');
                }
              }
            } else if (eventName === 'error') {
              let errText = parsed?.error || '';
              if (/GEMINI_API_KEY|API_KEY|Missing.*env/i.test(errText)) {
                errText = isSw
                  ? 'Msaidizi wa AI anashughulikia maombi mengi. Tafadhali jaribu tena au omba nukuu hapa chini.'
                  : 'The AI assistant is momentarily busy. Please click Retry, submit a quotation below, or message us on WhatsApp.';
              }
              throw new Error(
                errText ||
                  (isSw
                    ? 'Imeshindwa kupata jibu. Tafadhali jaribu tena.'
                    : 'Unable to get a response right now. Please try again.')
              );
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            sseBuffer += decoder.decode(value, { stream: true });
            const parts = sseBuffer.split('\n\n');
            sseBuffer = parts.pop() ?? '';
            for (const part of parts) {
              if (part.trim()) processEventBlock(part);
            }
          }

          if (sseBuffer.trim()) {
            processEventBlock(sseBuffer);
          }

          if (!appendedAssistant) {
            throw new Error(
              isSw
                ? 'Imeshindwa kupata jibu. Tafadhali jaribu tena.'
                : 'Unable to get a response right now. Please try again.'
            );
          }
          return;
        }

        const rawBody = await res.text();
        const trimmedBody = rawBody.trim();
        let data: {
          ok?: boolean;
          reply?: string;
          suggestedLinks?: SuggestedLink[];
          offerLeadCapture?: boolean;
          error?: string;
        } | null = null;

        if (trimmedBody.startsWith('{')) {
          try {
            data = JSON.parse(trimmedBody) as {
              ok?: boolean;
              reply?: string;
              suggestedLinks?: SuggestedLink[];
              offerLeadCapture?: boolean;
              error?: string;
            };
          } catch {
            data = null;
          }
        }

        if (!data) {
          throw new Error(
            isSw
              ? 'Huduma ya msaidizi haikupatikana kwa muda. Tafadhali bonyeza Jaribu tena au tutumie WhatsApp.'
              : 'The chat service returned an unexpected response. Please click Retry or message us on WhatsApp.'
          );
        }

        if (!res.ok || !data.ok || !data.reply) {
          let errText = data?.error || '';
          if (/GEMINI_API_KEY|API_KEY|Missing.*env/i.test(errText)) {
            errText = isSw
              ? 'Msaidizi wa AI anashughulikia maombi mengi. Tafadhali jaribu tena au omba nukuu hapa chini.'
              : 'The AI assistant is momentarily busy. Please click Retry, submit a quotation below, or message us on WhatsApp.';
          }
          throw new Error(
            errText ||
              (isSw
                ? 'Imeshindwa kupata jibu. Tafadhali jaribu tena.'
                : 'Unable to get a response right now. Please try again.')
          );
        }

        appendOrUpdateAssistant(
          data.reply,
          Array.isArray(data.suggestedLinks) ? data.suggestedLinks : undefined,
          Boolean(data.offerLeadCapture)
        );

        if (voiceModeActive && !isMuted) {
          speakText(data.reply, assistantId, () => {
            if (voiceModeActive && continuousVoice && !sandboxVoiceNotice) {
              restartTimerRef.current = window.setTimeout(() => {
                startListening();
              }, 700);
            } else {
              setVoiceState(sandboxVoiceNotice ? 'SANDBOX_READY' : 'IDLE');
            }
          });
        } else {
          setVoiceState(sandboxVoiceNotice ? 'SANDBOX_READY' : 'IDLE');
        }
      } catch (err) {
        let msg: string;
        if (err instanceof DOMException && err.name === 'AbortError') {
          msg = isSw
            ? 'Ombi limechukua muda mrefu sana. Tafadhali bonyeza Jaribu tena au tumia WhatsApp.'
            : 'The request timed out waiting for a reply. Please click Retry or message us on WhatsApp.';
        } else if (err instanceof Error && err.message) {
          msg = err.message;
        } else {
          msg = isSw
            ? 'Hitilafu ya mtandao imetokea. Jaribu tena.'
            : 'A network connection error occurred. Please try again.';
        }
        setErrorMessage(msg);
        setLastFailedText(trimmed);
        setVoiceState('IDLE');
      } finally {
        window.clearTimeout(timeoutHandle);
        inFlightRef.current = false;
        setIsSending(false);
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
    [continuousVoice, isMuted, isSw, locale, sandboxVoiceNotice, speakText, startListening, voiceModeActive]
  );

  useEffect(() => {
    sendMessageRef.current = sendMessage;
  }, [sendMessage]);

  useEffect(() => {
    const handleOpenEvent = (event: Event) => {
      const customEvent = event as CustomEvent<OpenSalesChatDetail>;
      const detail = customEvent.detail || {};
      setIsOpen(true);
      setShowPromptTeaser(false);

      if (detail.prompt && detail.prompt.trim()) {
        if (detail.autoSend) {
          void sendMessage(detail.prompt.trim());
        } else {
          setInputValue(detail.prompt.trim());
          setTimeout(() => inputRef.current?.focus(), 120);
        }
      } else {
        setTimeout(() => inputRef.current?.focus(), 120);
      }
    };

    window.addEventListener('cw:open-sales-chat', handleOpenEvent);
    return () => window.removeEventListener('cw:open-sales-chat', handleOpenEvent);
  }, [sendMessage]);

  const handleReset = () => {
    stopAllAudioAndListening();
    messagesRef.current = [];
    setMessages([]);
    setErrorMessage(null);
    setLastFailedText(null);
    setShowLeadForm(false);
    setSandboxVoiceNotice(false);
    setInputValue('');
    try {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(inputValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(inputValue);
    }
  };

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (leadSubmitting) return;
    setLeadError(null);

    if (leadCustomerName.trim().length < 2) {
      setLeadError(isSw ? 'Tafadhali weka jina lako.' : 'Please enter your full name.');
      return;
    }
    if (leadPhone.replace(/\D/g, '').length < 9) {
      setLeadError(
        isSw ? 'Tafadhali weka nambari sahihi ya simu/WhatsApp.' : 'Please enter a valid phone or WhatsApp number.'
      );
      return;
    }
    if (leadDescription.trim().length < 8) {
      setLeadError(
        isSw ? 'Eleza kwa ufupi mahitaji ya mradi wako.' : 'Please describe what you need built.'
      );
      return;
    }

    setLeadSubmitting(true);
    try {
      const conversationSummary = messagesRef.current
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'Visitor' : 'Assistant'}: ${m.content.slice(0, 260)}`)
        .join('\n');

      const res = await fetch('/api/chat/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: leadCustomerName.trim(),
          businessName: leadBusinessName.trim(),
          phone: leadPhone.trim(),
          email: leadEmail.trim(),
          serviceRequired: leadService,
          estimatedBudget: leadBudget,
          projectDescription: leadDescription.trim(),
          conversationSummary,
          locale,
          website: leadHoneypot,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.ok) {
        setLeadError(
          data.error ||
            (isSw ? 'Imeshindwa kutuma ombi lako.' : 'Unable to submit your request right now.')
        );
        return;
      }

      const refNum = data.lead?.referenceNumber || 'SUBMITTED';
      setShowLeadForm(false);
      setLeadCustomerName('');
      setLeadBusinessName('');
      setLeadPhone('');
      setLeadEmail('');
      setLeadBudget('');
      setLeadDescription('');

      setMessages((prev) => {
        const updated: ChatMessage[] = [
          ...prev,
          {
            id: `lead-confirm-${Date.now()}`,
            role: 'assistant',
            content: isSw
              ? `Asante! Ombi lako la nukuu (**${refNum}**) limepokelewa na timu ya **Charles Websites**. Tutawasiliana nawe kupitia simu/WhatsApp hivi punde.`
              : `Thank you! Your project quotation request (**${refNum}**) has been saved for the **Charles Websites** team. We will reach out shortly via phone/WhatsApp.`,
            suggestedLinks: [
              {
                label: isSw ? 'Weka Miadi ya Video' : 'Book Video Consultation',
                href: '/book-appointment',
              },
            ],
          },
        ];
        messagesRef.current = updated;
        return updated;
      });
    } catch {
      setLeadError(
        isSw
          ? 'Hitilafu ya mtandao. Jaribu tena au tumia WhatsApp.'
          : 'Network error while saving your request. Please retry or use WhatsApp.'
      );
    } finally {
      setLeadSubmitting(false);
    }
  };

  const hasUserMessages = messages.length > 0;
  const renderedMessages = [initialGreeting, ...messages];
  const whatsappFallbackHref = buildWhatsAppUrl(
    lastFailedText
      ? `Hello Charles Websites, I had a question: ${lastFailedText}`
      : 'Hello Charles Websites, I would like to discuss a website or software project.'
  );

  return (
    <div className="fixed bottom-[72px] left-2 sm:bottom-6 sm:left-6 z-50 flex flex-col items-start font-[family-name:var(--font-jakarta)]">
      <AnimatePresence>
        {isOpen && (
          <motion.section
            key="sales-chat-panel"
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            aria-label={isSw ? 'Msaidizi wa AI wa Charles Websites' : 'Charles Websites AI Assistant'}
            className="mb-2 sm:mb-3 flex h-[min(88vh,625px)] w-[calc(100vw-16px)] sm:w-[min(425px,calc(100vw-32px))] flex-col overflow-hidden rounded-2xl border border-[#E8E8EC] bg-white shadow-[0_24px_60px_rgba(10,10,14,0.32)]"
          >
            {/* Header */}
            <header className="relative flex flex-wrap items-center justify-between gap-1.5 bg-[#111111] px-3 py-2.5 sm:px-4 sm:py-3.5 text-white">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#E5092F] to-[#7137D8] text-white shadow-md relative">
                  <Bot className="h-4 w-4" />
                  {voiceState === 'SPEAKING' && (
                    <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#E5092F] opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#E5092F]"></span>
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <h3 className="truncate font-bold text-xs sm:text-sm tracking-tight text-white">
                      {isSw ? 'Charles AI Assistant' : 'Charles AI Assistant'}
                    </h3>
                    <Sparkles className="h-3 w-3 shrink-0 text-[#C4A5FF]" />
                  </div>
                  <p className="truncate text-[10px] sm:text-[11px] font-medium text-[#A1A1AA]">
                    {!voiceModeActive
                      ? (isSw ? 'Modi ya Maandishi' : 'Standard Text Mode')
                      : voiceState === 'LISTENING'
                      ? (isSw ? 'Maikrofoni inasikiliza...' : 'Listening...')
                      : voiceState === 'PROCESSING'
                      ? (isSw ? 'Inachakata na AI...' : 'AI Processing...')
                      : voiceState === 'SPEAKING'
                      ? (isSw ? 'AI inazungumza...' : 'AI Speaking...')
                      : sandboxVoiceNotice
                      ? (isSw ? 'Voice & TTS Imewashwa' : 'Voice & TTS Ready')
                      : (isSw ? 'Voice Mode Imewashwa' : 'Voice Mode Active')}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 ml-auto">
                {/* Voice Mode Toggle Switch */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !voiceModeActive;
                    setVoiceModeActive(next);
                    if (next) {
                      setSandboxVoiceNotice(false);
                      startListening();
                    } else {
                      stopAllAudioAndListening();
                    }
                  }}
                  title={
                    voiceModeActive
                      ? (isSw ? 'Zima Voice Mode' : 'Turn Voice Mode OFF')
                      : (isSw ? 'Washa Voice Mode' : 'Turn Voice Mode ON')
                  }
                  aria-label={voiceModeActive ? 'Turn Voice Mode OFF' : 'Turn Voice Mode ON'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] sm:text-[11px] font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    voiceModeActive
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                  }`}
                >
                  <Mic className="h-3 w-3" />
                  <span>{voiceModeActive ? 'Voice ON' : 'Voice OFF'}</span>
                </button>

                {/* Mute TTS Toggle */}
                {voiceModeActive && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !isMuted;
                      setIsMuted(nextMuted);
                      if (nextMuted) stopAllAudioAndListening();
                    }}
                    title={isMuted ? (isSw ? 'Washa sauti' : 'Unmute voice') : (isSw ? 'Nyamazisha sauti' : 'Mute voice')}
                    aria-label={isMuted ? 'Unmute voice' : 'Mute voice'}
                    className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    {isMuted ? <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-400" /> : <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-400" />}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (showLeadForm) {
                      setShowLeadForm(false);
                    } else {
                      openLeadCaptureForm();
                    }
                  }}
                  title={isSw ? 'Omba Nukuu' : 'Request Quotation'}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] sm:text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    showLeadForm
                      ? 'bg-[#7137D8] text-white'
                      : 'bg-white/10 text-zinc-200 hover:bg-white/20 hover:text-white'
                  }`}
                >
                  <ClipboardList className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  <span>{isSw ? 'Nukuu' : 'Quote'}</span>
                </button>

                {hasUserMessages && (
                  <button
                    type="button"
                    onClick={handleReset}
                    title={isSw ? 'Anza mazungumzo mapya' : 'Reset conversation'}
                    aria-label={isSw ? 'Anza mazungumzo mapya' : 'Reset conversation'}
                    className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    stopAllAudioAndListening();
                    setIsOpen(false);
                  }}
                  title={isSw ? 'Funga gumzo' : 'Close chat'}
                  aria-label={isSw ? 'Funga gumzo' : 'Close chat'}
                  className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>
            </header>

            {/* Voice State Banner & Audio Waveform Animation */}
            {voiceModeActive && (
              <div
                className={`px-4 py-2 text-white flex items-center justify-between text-xs font-bold transition-colors ${
                  voiceState === 'LISTENING'
                    ? 'bg-[#7137D8] animate-pulse'
                    : voiceState === 'PROCESSING'
                    ? 'bg-amber-600'
                    : voiceState === 'SPEAKING'
                    ? 'bg-[#E5092F]'
                    : sandboxVoiceNotice
                    ? 'bg-[#191922]'
                    : 'bg-zinc-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {voiceState === 'LISTENING' && (
                    <div className="flex items-center gap-1">
                      <span className="h-3 w-1 bg-white animate-bounce rounded-full"></span>
                      <span className="h-4 w-1 bg-white animate-bounce rounded-full [animation-delay:0.1s]"></span>
                      <span className="h-2.5 w-1 bg-white animate-bounce rounded-full [animation-delay:0.2s]"></span>
                      <span className="h-4 w-1 bg-white animate-bounce rounded-full [animation-delay:0.3s]"></span>
                    </div>
                  )}
                  {voiceState === 'SPEAKING' && (
                    <div className="flex items-center gap-1">
                      <span className="h-3.5 w-1 bg-white animate-pulse rounded-full"></span>
                      <span className="h-2 w-1 bg-white animate-pulse rounded-full"></span>
                      <span className="h-4 w-1 bg-white animate-pulse rounded-full"></span>
                    </div>
                  )}
                  <span>
                    {voiceState === 'LISTENING'
                      ? (isSw ? 'Maikrofoni inasikiliza... Zungumza swali lako' : 'Listening... Speak now')
                      : voiceState === 'PROCESSING'
                      ? (isSw ? 'AI inachakata neno lako...' : 'AI is thinking...')
                      : voiceState === 'SPEAKING'
                      ? (isSw ? 'AI inazungumza jibu...' : 'AI speaking response...')
                      : sandboxVoiceNotice
                      ? (isSw ? 'Voice & TTS Imewashwa (Andika hapa chini kusikia AI ikizungumza)' : 'Voice & TTS Ready (Type below to hear AI speak aloud)')
                      : (isSw ? 'Voice Mode Imewashwa' : 'Voice Mode Ready')}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !continuousVoice;
                      setContinuousVoice(next);
                    }}
                    title={isSw ? 'Mazungumzo endelevu' : 'Continuous back-and-forth'}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      continuousVoice ? 'bg-black/40 text-emerald-300' : 'bg-black/20 text-zinc-400'
                    }`}
                  >
                    {continuousVoice ? 'Continuous: ON' : 'Continuous: OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceState === 'LISTENING') {
                        stopAllAudioAndListening();
                      } else {
                        startListening();
                      }
                    }}
                    className="rounded-md bg-black/30 px-2 py-0.5 text-[11px] hover:bg-black/50"
                  >
                    {voiceState === 'LISTENING' ? (isSw ? 'Simamisha' : 'Stop') : (isSw ? 'Sikiliza' : 'Listen')}
                  </button>
                </div>
              </div>
            )}

            {/* Sandbox Notice Banner instead of error */}
            {sandboxVoiceNotice && voiceModeActive && (
              <div className="bg-[#7137D8]/10 border-b border-[#7137D8]/20 px-4 py-2 text-[11.5px] text-[#151515] flex items-center justify-between gap-2">
                <span className="leading-snug">
                  {isSw
                    ? '💡 Maikrofoni imefungwa kwenye dirisha hili. Andika ujumbe wako hapa chini na AI itazungumza jibu lake kwa sauti!'
                    : '💡 Microphone is restricted in this preview frame. Type your message below — Charles AI will speak its responses aloud!'}
                </span>
                <button
                  type="button"
                  onClick={() => setSandboxVoiceNotice(false)}
                  className="text-zinc-500 hover:text-zinc-800 shrink-0 font-bold"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Body: Inline Lead Capture Form OR Chat Thread */}
            {showLeadForm ? (
              <form
                onSubmit={handleLeadSubmit}
                className="flex-1 overflow-y-auto bg-[#F7F7F9] px-4 py-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-[family-name:var(--font-jakarta)] text-sm font-extrabold text-[#151515]">
                      {isSw ? 'Omba Nukuu ya Mradi' : 'Request a Project Quotation'}
                    </h4>
                    <p className="text-[11.5px] text-[#686868]">
                      {isSw
                        ? 'Shiriki maelezo yako ili timu yetu ikufikie haraka.'
                        : 'Share your contact & project needs and our team will prepare your quote.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowLeadForm(false)}
                    className="rounded-lg border border-[#E8E8EC] bg-white px-2.5 py-1 text-[11px] font-bold text-[#27272A] hover:bg-[#151515] hover:text-white"
                  >
                    {isSw ? 'Rudi Gumzo' : 'Back to Chat'}
                  </button>
                </div>

                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={leadHoneypot}
                  onChange={(e) => setLeadHoneypot(e.target.value)}
                  className="hidden"
                  aria-hidden="true"
                />

                {leadError && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#E5092F]/35 bg-[#E5092F]/10 p-2.5 text-xs text-[#151515]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5092F]" />
                    <span>{leadError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Jina Lako *' : 'Your Name *'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={leadCustomerName}
                      onChange={(e) => setLeadCustomerName(e.target.value)}
                      placeholder="e.g. Jane Wanjiku"
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Biashara / Kampuni' : 'Business / Company'}
                    </label>
                    <input
                      type="text"
                      maxLength={140}
                      value={leadBusinessName}
                      onChange={(e) => setLeadBusinessName(e.target.value)}
                      placeholder="Optional"
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Simu / WhatsApp *' : 'Phone / WhatsApp *'}
                    </label>
                    <input
                      type="tel"
                      required
                      maxLength={40}
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                      placeholder="07XX XXX XXX"
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Barua Pepe' : 'Email Address'}
                    </label>
                    <input
                      type="email"
                      maxLength={160}
                      value={leadEmail}
                      onChange={(e) => setLeadEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Huduma Unayohitaji *' : 'Service Needed *'}
                    </label>
                    <select
                      value={leadService}
                      onChange={(e) => setLeadService(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-2.5 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    >
                      {SERVICE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                      {isSw ? 'Kadirio la Bajeti' : 'Estimated Budget'}
                    </label>
                    <select
                      value={leadBudget}
                      onChange={(e) => setLeadBudget(e.target.value)}
                      className="w-full rounded-xl border border-[#E8E8EC] bg-white px-2.5 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                    >
                      <option value="">{isSw ? 'Chagua bajeti...' : 'Select budget...'}</option>
                      {BUDGET_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-bold text-[#27272A]">
                    {isSw ? 'Maelezo ya Mradi *' : 'Project Details *'}
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={2500}
                    value={leadDescription}
                    onChange={(e) => setLeadDescription(e.target.value)}
                    placeholder={
                      isSw
                        ? 'Eleza tovuti, mfumo, au vipengele unavyohitaji...'
                        : 'Briefly describe your business, goals, and key features...'
                    }
                    className="w-full rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs text-[#151515] focus:border-[#7137D8] focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#E5092F] px-4 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#c70728] disabled:opacity-55"
                >
                  {leadSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{isSw ? 'Inatuma...' : 'Submitting Request...'}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{isSw ? 'Tuma Ombi la Nukuu' : 'Submit Quotation Request'}</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <>
                {/* Message Thread */}
                <div className="flex-1 overflow-y-auto bg-[#F7F7F9] px-4 py-4 space-y-4">
                  {renderedMessages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isPlayingThis = activeAudioMessageId === msg.id && isSpeaking;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                            isUser
                              ? 'rounded-br-sm bg-[#7137D8] text-white shadow-sm'
                              : 'rounded-bl-sm border border-[#E8E8EC] bg-white text-[#151515] shadow-xs'
                          }`}
                        >
                          {isUser ? (
                            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">
                              {msg.content}
                            </p>
                          ) : (
                            <div className="space-y-2">
                              <SafeAssistantMessage content={msg.content} />
                              {ttsSupported && !isMuted && (
                                <div className="pt-1 flex items-center gap-2 border-t border-[#E8E8EC]/70 mt-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isPlayingThis) {
                                        togglePauseResumeAudio();
                                      } else {
                                        speakText(msg.content, msg.id);
                                      }
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#7137D8]/10 px-2 py-1 text-[11px] font-bold text-[#7137D8] hover:bg-[#7137D8]/20"
                                  >
                                    {isPlayingThis ? (
                                      <>
                                        <Pause className="h-3 w-3" />
                                        <span>{isPausedAudio ? 'Resume' : 'Pause'}</span>
                                      </>
                                    ) : (
                                      <>
                                        <Play className="h-3 w-3" />
                                        <span>{isSw ? 'Sikiliza Sauti' : 'Listen Aloud'}</span>
                                      </>
                                    )}
                                  </button>
                                  {isPlayingThis && (
                                    <button
                                      type="button"
                                      onClick={stopAllAudioAndListening}
                                      className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-500/20"
                                    >
                                      <span>Stop</span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {!isUser &&
                          ((msg.suggestedLinks && msg.suggestedLinks.length > 0) ||
                            msg.offerLeadCapture) && (
                            <div className="mt-2 flex flex-wrap gap-1.5 max-w-[92%]">
                              {msg.offerLeadCapture && (
                                <button
                                  type="button"
                                  onClick={openLeadCaptureForm}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#E5092F]/35 bg-[#E5092F]/8 px-2.5 py-1.5 text-[11px] font-bold text-[#E5092F] transition-all hover:bg-[#E5092F] hover:text-white whitespace-nowrap shrink-0 shadow-2xs"
                                >
                                  <ClipboardList className="h-3 w-3 shrink-0" />
                                  <span>{isSw ? 'Omba Nukuu' : 'Request Quotation'}</span>
                                </button>
                              )}
                              {msg.suggestedLinks?.map((item) => (
                                <Link
                                  key={`${msg.id}-${item.href}`}
                                  href={item.href}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#7137D8]/30 bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#7137D8] transition-all hover:border-[#7137D8] hover:bg-[#7137D8] hover:text-white whitespace-nowrap shrink-0 shadow-2xs"
                                >
                                  <span>{item.label}</span>
                                  <ArrowRight className="h-3 w-3 shrink-0" />
                                </Link>
                              ))}
                            </div>
                          )}
                      </div>
                    );
                  })}

                  {!hasUserMessages && !isSending && (
                    <div className="pt-1">
                      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#686868]">
                        {isSw ? 'Maswali ya Haraka' : 'Popular Questions'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {quickPrompts.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => void sendMessage(q)}
                            className="rounded-lg border border-[#E8E8EC] bg-white px-2.5 py-1.5 text-left text-xs font-semibold text-[#151515] transition-all hover:border-[#7137D8] hover:bg-[#7137D8]/5 hover:text-[#7137D8]"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isSending && (
                    <div className="flex items-start">
                      <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E8E8EC] bg-white px-3.5 py-2.5 text-xs font-medium text-[#686868] shadow-xs">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#7137D8]" />
                        <span>{isSw ? 'Inachakata jibu la sauti...' : 'Thinking & preparing voice...'}</span>
                      </div>
                    </div>
                  )}

                  {errorMessage && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#E5092F]/30 bg-[#E5092F]/8 p-3 text-xs text-[#151515]"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5092F]" />
                        <div className="flex-1 space-y-2">
                          <p className="leading-relaxed text-[#27272A]">{errorMessage}</p>
                          <div className="flex flex-wrap items-center gap-2">
                            {lastFailedText && (
                              <button
                                type="button"
                                onClick={() => void sendMessage(lastFailedText, true)}
                                className="inline-flex items-center gap-1 rounded-md bg-[#E5092F] px-2.5 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#c50728] whitespace-nowrap shrink-0"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>{isSw ? 'Jaribu tena' : 'Retry'}</span>
                              </button>
                            )}
                            <a
                              href={whatsappFallbackHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#151515]/20 bg-white px-2.5 py-1 text-[11px] font-bold text-[#151515] hover:bg-[#151515] hover:text-white whitespace-nowrap shrink-0"
                            >
                              <MessageCircle className="h-3 w-3" />
                              <span>WhatsApp</span>
                            </a>
                            <button
                              type="button"
                              onClick={openLeadCaptureForm}
                              className="inline-flex items-center gap-1 rounded-md border border-[#7137D8]/30 bg-white px-2.5 py-1 text-[11px] font-bold text-[#7137D8] hover:bg-[#7137D8] hover:text-white whitespace-nowrap shrink-0"
                            >
                              <ClipboardList className="h-3 w-3" />
                              <span>{isSw ? 'Omba Nukuu' : 'Request Quote'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>

                {/* Footer Input, Microphone & Send Bar */}
                <div className="border-t border-[#E8E8EC] bg-white p-3 space-y-2.5">
                  <form onSubmit={handleSubmit} className="flex items-end gap-2">
                    {speechSupported && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!voiceModeActive) {
                            setVoiceModeActive(true);
                            setSandboxVoiceNotice(false);
                            startListening();
                          } else if (voiceState === 'LISTENING') {
                            stopAllAudioAndListening();
                          } else {
                            startListening();
                          }
                        }}
                        title={
                          !voiceModeActive
                            ? (isSw ? 'Washa Voice Mode' : 'Turn Voice Mode ON')
                            : voiceState === 'LISTENING'
                            ? (isSw ? 'Simamisha maikrofoni' : 'Stop microphone')
                            : (isSw ? 'Zungumza' : 'Speak')
                        }
                        aria-label={!voiceModeActive ? 'Turn Voice Mode ON' : 'Speak'}
                        className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl transition-all cursor-pointer ${
                          voiceState === 'LISTENING'
                            ? 'bg-[#E5092F] text-white shadow-lg animate-pulse'
                            : voiceModeActive
                            ? 'bg-[#7137D8] text-white shadow-md'
                            : 'border border-[#E8E8EC] bg-[#F7F7F9] text-[#7137D8] hover:bg-[#7137D8] hover:text-white'
                        }`}
                      >
                        {voiceState === 'LISTENING' ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                      </button>
                    )}

                    <textarea
                      ref={inputRef}
                      value={inputValue}
                      onChange={(e) => setInputValue(e.target.value)}
                      onKeyDown={handleKeyDown}
                      maxLength={MAX_INPUT_LENGTH}
                      rows={1}
                      disabled={isSending}
                      placeholder={
                        voiceState === 'LISTENING'
                          ? (isSw ? 'Inasikiliza sauti yako...' : 'Listening to your voice...')
                          : isSw
                          ? 'Andika ujumbe au tumia Voice Mode...'
                          : 'Type a message or use Voice Mode...'
                      }
                      aria-label={
                        isSw ? 'Andika swali lako hapa' : 'Ask the Charles Websites AI Assistant'
                      }
                      className="max-h-28 min-h-[42px] flex-1 resize-none rounded-xl border border-[#E8E8EC] bg-[#F7F7F9] px-3.5 py-2.5 text-[13px] text-[#151515] placeholder:text-[#686868] focus:border-[#7137D8] focus:bg-white focus:outline-none disabled:opacity-60"
                    />

                    <button
                      type="submit"
                      disabled={isSending || inputValue.trim().length === 0}
                      aria-label={isSw ? 'Tuma ujumbe' : 'Send message'}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#E5092F] text-white transition-all hover:bg-[#c70728] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {isSending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </button>
                  </form>

                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#686868]">
                    <span className="text-[10px] font-bold text-zinc-500">
                      {!voiceModeActive
                        ? (isSw ? 'Modi: Maandishi Pekee' : 'Mode: Text Only')
                        : (isSw ? 'Voice Mode Imewashwa (AI inazungumza)' : 'Voice Mode ON (AI speaks aloud)')}
                    </span>
                    <Link
                      href="/book-appointment"
                      className="inline-flex items-center gap-1 font-bold text-[#7137D8] hover:text-[#E5092F] whitespace-nowrap shrink-0"
                    >
                      <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{isSw ? 'Weka Miadi' : 'Book Consultation'}</span>
                    </Link>
                  </div>
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      {/* Dismissible Proactive Teaser Bubble (closed state only) */}
      <AnimatePresence>
        {!isOpen && showPromptTeaser && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className="mb-2 hidden sm:flex items-center gap-2 rounded-xl border border-[#E8E8EC] bg-white px-3 py-2 text-xs font-medium text-[#151515] shadow-lg"
          >
            <button
              type="button"
              onClick={() => {
                setIsOpen(true);
                setShowPromptTeaser(false);
              }}
              className="flex items-center gap-2 text-left hover:text-[#7137D8]"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#7137D8]" />
              <span>
                {isSw
                  ? 'Ongea na AI kwa sauti au uliza kuhusu bei'
                  : 'Speak with AI voice or ask about pricing!'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setShowPromptTeaser(false)}
              aria-label={isSw ? 'Funga kidokezo' : 'Dismiss chat prompt'}
              className="rounded p-0.5 text-[#686868] hover:bg-[#F7F7F9] hover:text-[#151515]"
            >
              <X className="h-3 w-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Launcher Button */}
      <motion.button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setShowPromptTeaser(false);
        }}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        aria-expanded={isOpen}
        aria-label={isSw ? 'Fungua Msaidizi wa AI' : 'Open Charles Websites AI Assistant'}
        className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-[#111111] px-4 py-3 text-sm font-bold text-white shadow-[0_12px_30px_rgba(17,17,17,0.32)] transition-colors hover:border-[#7137D8] hover:bg-[#191922] whitespace-nowrap shrink-0"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-[#E5092F] to-[#7137D8]">
          {isOpen ? (
            <X className="h-3.5 w-3.5 text-white" />
          ) : (
            <Mic className="h-3.5 w-3.5 text-white" />
          )}
        </span>
        <span className="text-xs font-extrabold tracking-wide sm:text-sm">
          {isOpen
            ? isSw
              ? 'Funga'
              : 'Close Chat'
            : isSw
              ? 'Ongea na AI'
              : 'Voice & Text AI'}
        </span>
      </motion.button>
    </div>
  );
}
