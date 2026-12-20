"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import AiMarkdownContent from "./AiMarkdownContent";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";

type Message = {
  role: "user" | "model";
  parts: { text: string }[];
  images?: string[];
};

type ImageItem = {
  id: string;
  url: string;
  base64: string;
  mimeType: string;
};

function RobotIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="3" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path d="M9 13v2" />
      <path d="M15 13v2" />
    </svg>
  );
}

const AI_BTN_MARGIN = 8;
const AI_BTN_HOLD_MS = 180;
const AI_BTN_DRAG_THRESHOLD = 8;

function clampAiButtonPosition(x: number, y: number, width: number, height: number) {
  if (typeof window === "undefined") return { x, y };
  const maxX = Math.max(AI_BTN_MARGIN, window.innerWidth - width - AI_BTN_MARGIN);
  const maxY = Math.max(AI_BTN_MARGIN, window.innerHeight - height - AI_BTN_MARGIN);
  return {
    x: Math.round(Math.min(Math.max(AI_BTN_MARGIN, x), maxX)),
    y: Math.round(Math.min(Math.max(AI_BTN_MARGIN, y), maxY)),
  };
}

export default function FloatingAiChatWidget() {
  const { activeLanguage } = useLanguageSetting();
  const [isOpen, setIsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [aiBtnPos, setAiBtnPos] = useState<{ x: number; y: number } | null>(null);
  const [isDraggingAiBtn, setIsDraggingAiBtn] = useState(false);

  const aiBtnRef = useRef<HTMLButtonElement>(null);
  const suppressAiClickRef = useRef(false);
  const aiDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
    btnW: number;
    btnH: number;
    active: boolean;
    moved: boolean;
    holdTimer: number | null;
  } | null>(null);

  useEffect(() => {
    const handleScroll = () => {
      setShowScrollTop(window.scrollY > 240);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToPageTop = () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Keep dragged Hỏi AI floating button clamped inside viewport on resize

  useEffect(() => {
    const handleResize = () => {
      setAiBtnPos((prev) => {
        if (!prev) return null;
        const rect = aiBtnRef.current?.getBoundingClientRect();
        const w = rect?.width || 108;
        const h = rect?.height || 44;
        return clampAiButtonPosition(prev.x, prev.y, w, h);
      });
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Clear pending hold timer on unmount
  useEffect(() => {
    return () => {
      if (aiDragRef.current?.holdTimer !== null && aiDragRef.current?.holdTimer !== undefined) {
        window.clearTimeout(aiDragRef.current.holdTimer);
      }
    };
  }, []);

  const handleAiBtnPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const btn = aiBtnRef.current;
    if (!btn) return;

    const rect = btn.getBoundingClientRect();
    try {
      btn.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture error on unsupported environments
    }

    const dragState = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      btnW: rect.width,
      btnH: rect.height,
      active: false,
      moved: false,
      holdTimer: null as number | null,
    };

    dragState.holdTimer = window.setTimeout(() => {
      if (!aiDragRef.current || aiDragRef.current.pointerId !== e.pointerId) return;
      aiDragRef.current.active = true;
      aiDragRef.current.moved = true;
      setIsDraggingAiBtn(true);
      setAiBtnPos(
        clampAiButtonPosition(
          aiDragRef.current.originX,
          aiDragRef.current.originY,
          aiDragRef.current.btnW,
          aiDragRef.current.btnH
        )
      );
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore vibrate error
        }
      }
    }, AI_BTN_HOLD_MS);

    aiDragRef.current = dragState;
  };

  const handleAiBtnPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = aiDragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;

    if (!state.active) {
      if (Math.hypot(dx, dy) < AI_BTN_DRAG_THRESHOLD) return;
      if (state.holdTimer !== null) {
        window.clearTimeout(state.holdTimer);
        state.holdTimer = null;
      }
      state.active = true;
      state.moved = true;
      setIsDraggingAiBtn(true);
    }

    const nextPos = clampAiButtonPosition(
      state.originX + dx,
      state.originY + dy,
      state.btnW,
      state.btnH
    );
    setAiBtnPos(nextPos);
  };

  const finishAiBtnDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    const state = aiDragRef.current;
    if (!state || state.pointerId !== e.pointerId) return;

    if (state.holdTimer !== null) {
      window.clearTimeout(state.holdTimer);
      state.holdTimer = null;
    }

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (state.moved || state.active) {
      suppressAiClickRef.current = true;
      window.setTimeout(() => {
        suppressAiClickRef.current = false;
      }, 80);
    }

    setIsDraggingAiBtn(false);
    aiDragRef.current = null;
  };

  const handleAiBtnClick = () => {
    if (suppressAiClickRef.current) {
      suppressAiClickRef.current = false;
      return;
    }
    setIsOpen(true);
  };

  // Lock background scroll on mobile while chat is open
  useEffect(() => {
    if (!isOpen || !isMobile) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen, isMobile]);

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [selectedImages, setSelectedImages] = useState<ImageItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [recognition, setRecognition] = useState<any>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoSpeakRef = useRef(false);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
  }, [autoSpeak]);

  // Clear chat history, input, and attachments on logout or session expiry
  useEffect(() => {
    const handleResetChat = () => {
      setMessages([]);
      setInput("");
      setSelectedImages([]);
      setIsOpen(false);
      setIsFullscreen(false);
      setIsLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    };
    window.addEventListener("user-logged-out", handleResetChat);
    window.addEventListener("auth-session-expired", handleResetChat);
    return () => {
      window.removeEventListener("user-logged-out", handleResetChat);
      window.removeEventListener("auth-session-expired", handleResetChat);
    };
  }, []);

  const ttsLang =
    activeLanguage.code === "de"
      ? "de-DE"
      : activeLanguage.code === "en"
      ? "en-US"
      : activeLanguage.code === "ko"
      ? "ko-KR"
      : activeLanguage.code === "zh"
      ? "zh-CN"
      : "ja-JP";

  const getGreeting = useCallback(() => {
    return activeLanguage.code === "de"
      ? "Hallo! Mình là Gia sư AI Tiếng Đức của Dland. Bạn có thể hỏi mình từ vựng, ngữ pháp, hoặc dán/chụp ảnh bài tập (Ctrl+V) để mình phân tích và giải thích nhé!"
      : activeLanguage.code === "en"
      ? "Hello! Mình là Gia sư AI Tiếng Anh của Dland. Bạn có thể hỏi từ vựng, ngữ pháp, bài đọc IELTS, hoặc dán/chụp ảnh tài liệu để mình giải đáp chi tiết!"
      : activeLanguage.code === "ko"
      ? "안녕하세요! Mình là Gia sư AI Tiếng Hàn của Dland. Hãy đặt câu hỏi về từ vựng, ngữ pháp TOPIK hoặc chia sẻ bài tập để mình hỗ trợ nhé!"
      : activeLanguage.code === "zh"
      ? "你好! Mình là Gia sư AI Tiếng Trung của Dland. Bạn có thể hỏi về chữ Hán, phát âm Pinyin, ngữ pháp HSK hoặc bài tập bất kỳ!"
      : "Chào bạn! Mình là Gia sư AI Tiếng Nhật của Dland. Bạn có thể hỏi tra cứu Hán tự, ngữ pháp JLPT, dịch thuật hoặc dán ảnh (Ctrl+V) bài tập để mình giải thích chi tiết nhé!";
  }, [activeLanguage.code]);

  // Initialize Greeting
  useEffect(() => {
    if (messages.length === 0) {
      setMessages([
        {
          role: "model",
          parts: [{ text: getGreeting() }],
        },
      ]);
    }
  }, [getGreeting, messages.length]);

  // Listen to Global Custom Event: 'open-ai-chat'
  useEffect(() => {
    const handleOpenChat = (event: Event) => {
      const customEvent = event as CustomEvent<{ prompt?: string; fullscreen?: boolean }>;
      setIsOpen(true);
      if (customEvent.detail?.fullscreen) {
        setIsFullscreen(true);
      }
      if (customEvent.detail?.prompt) {
        const promptText = customEvent.detail.prompt;
        setTimeout(() => {
          handleSend(promptText);
        }, 150);
      }
    };

    window.addEventListener("open-ai-chat", handleOpenChat);
    return () => {
      window.removeEventListener("open-ai-chat", handleOpenChat);
    };
  }, []);

  // Web Speech Recognition setup
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.continuous = false;
        rec.interimResults = false;
        rec.lang = ttsLang;

        rec.onstart = () => setIsListening(true);
        rec.onend = () => setIsListening(false);
        rec.onresult = (event: any) => {
          const transcript = event.results[0][0].transcript;
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        };
        setRecognition(rec);
      }
    }
  }, [ttsLang]);

  const toggleListening = () => {
    if (!recognition) {
      alert("Trình duyệt chưa hỗ trợ nhận diện giọng nói (Khuyến nghị dùng Google Chrome / Safari / Edge).");
      return;
    }
    if (isListening) {
      recognition.stop();
    } else {
      recognition.start();
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen]);

  const speak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*_#`~>\[\]()-]/g, "");
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = ttsLang;
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  };

  // Image Upload & Paste
  const processFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      alert("Vui lòng chọn tệp hình ảnh (PNG, JPG, WEBP, GIF).");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("Dung lượng hình ảnh tối đa là 10MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      if (result) {
        const mimeType = file.type || result.match(/^data:(image\/\w+);base64,/)?.[1] || "image/png";
        setSelectedImages((prev) => [
          ...prev,
          {
            id: `img-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
            url: result,
            base64: result,
            mimeType,
          },
        ]);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files) {
      Array.from(files).forEach(processFile);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    let hasImage = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        hasImage = true;
        const file = items[i].getAsFile();
        if (file) processFile(file);
      }
    }
    if (hasImage) {
      e.preventDefault();
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      Array.from(files).forEach((file) => {
        if (file.type.startsWith("image/")) {
          processFile(file);
        }
      });
    }
  };

  const handleClearChat = () => {
    if (window.confirm("Bắt đầu cuộc trò chuyện mới với Gia sư AI?")) {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setSelectedImages([]);
      setMessages([
        {
          role: "model",
          parts: [{ text: getGreeting() }],
        },
      ]);
    }
  };

  const handleCopy = (text: string, idx: number) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2000);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const text = textToSend !== undefined ? textToSend : input;
    const currentImages = selectedImages;

    if ((!text.trim() && currentImages.length === 0) || isLoading) return;

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const promptText = text.trim() || "Phân tích và giải thích chi tiết nội dung trong hình ảnh này giúp tôi.";
    const imageUrls = currentImages.map((img) => img.url);

    const userMsg: Message = {
      role: "user",
      parts: [{ text: promptText }],
      images: imageUrls.length > 0 ? imageUrls : undefined,
    };
    const modelMsg: Message = { role: "model", parts: [{ text: "" }] };

    setMessages((prev) => [...prev, userMsg, modelMsg]);
    setInput("");
    setSelectedImages([]);
    setIsLoading(true);

    try {
      const historyToSend = messages.slice(1).map((msg) => ({
        role: msg.role,
        parts: msg.parts,
      }));

      const payloadImages = currentImages.map((img) => ({
        data: img.base64,
        mimeType: img.mimeType,
      }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Silent-Loading": "1",
        },
        body: JSON.stringify({
          history: historyToSend,
          message: promptText,
          images: payloadImages.length > 0 ? payloadImages : undefined,
          lang: activeLanguage.code,
        }),
      });

      if (!res.ok) throw new Error("Lỗi kết nối máy chủ");
      if (!res.body) throw new Error("Không nhận được dữ liệu phản hồi");

      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let fullResponseText = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        fullResponseText += chunk;

        setMessages((prev) => {
          const newMessages = [...prev];
          const lastIndex = newMessages.length - 1;
          const lastMsg = { ...newMessages[lastIndex] };
          lastMsg.parts = [{ text: lastMsg.parts[0].text + chunk }];
          newMessages[lastIndex] = lastMsg;
          return newMessages;
        });
      }

      if (autoSpeakRef.current) {
        speak(fullResponseText);
      }
    } catch (err: any) {
      console.error("Chat error:", err);
      setMessages((prev) => {
        const newMessages = [...prev];
        const lastIndex = newMessages.length - 1;
        newMessages[lastIndex] = {
          role: "model",
          parts: [{ text: "⚠️ Xin lỗi, đã xảy ra sự cố khi kết nối với máy chủ AI. Vui lòng thử lại sau giây lát." }],
        };
        return newMessages;
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* Floating Scroll-to-Top Button (stays cleanly anchored bottom-right) */}
      {!isOpen && showScrollTop && (
        <button
          type="button"
          onClick={scrollToPageTop}
          style={{
            bottom: aiBtnPos
              ? isMobile
                ? "calc(4rem + env(safe-area-inset-bottom, 0px))"
                : "1.5rem"
              : isMobile
              ? "calc(7.25rem + env(safe-area-inset-bottom, 0px))"
              : "5.25rem",
          }}
          className="fixed right-4 sm:right-6 z-[99] flex items-center gap-1.5 px-3.5 py-2 bg-white/95 hover:bg-[#FFF1F3] text-[#111827] hover:text-[#C81E45] rounded-full shadow-md hover:shadow-lg active:scale-95 transition-all duration-200 cursor-pointer border border-[#EAECEF] hover:border-[#FBD5DC] text-xs font-extrabold tracking-wide backdrop-blur-xs"
          title="Lên đầu trang"
          aria-label="Lên đầu trang"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-3.5 h-3.5 shrink-0"
            aria-hidden="true"
          >
            <path d="m18 15-6-6-6 6" />
          </svg>
          <span>TOP</span>
        </button>
      )}

      {/* Draggable Floating Hỏi AI Button (Press & hold to move anywhere around the UI) */}
      {!isOpen && (
        <button
          ref={aiBtnRef}
          type="button"
          onPointerDown={handleAiBtnPointerDown}
          onPointerMove={handleAiBtnPointerMove}
          onPointerUp={finishAiBtnDrag}
          onPointerCancel={finishAiBtnDrag}
          onContextMenu={(e) => e.preventDefault()}
          onClick={handleAiBtnClick}
          style={
            aiBtnPos
              ? { left: `${aiBtnPos.x}px`, top: `${aiBtnPos.y}px` }
              : {
                  bottom: isMobile
                    ? "calc(4rem + env(safe-area-inset-bottom, 0px))"
                    : "1.5rem",
                  right: isMobile ? "1rem" : "1.5rem",
                }
          }
          className={`fixed z-[100] flex items-center gap-2 px-4 py-2.5 bg-[#111827] hover:bg-[#1F2937] text-white rounded-full border text-xs sm:text-sm font-semibold touch-none select-none ${
            isDraggingAiBtn
              ? "cursor-grabbing scale-105 shadow-2xl border-[#F43F5E]/80 ring-4 ring-[#C81E45]/25"
              : "cursor-pointer shadow-lg hover:shadow-xl active:scale-95 transition-shadow transition-colors duration-200 border-white/10"
          }`}
          title="Chạm để hỏi Gia sư AI · Chạm giữ để di chuyển"
        >
          <span className="relative flex items-center justify-center shrink-0">
            <RobotIcon className="w-4 h-4 text-white" />
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#111827]" />
          </span>
          <span>Hỏi AI</span>
        </button>
      )}

      {/* Floating Chat Modal / Panel */}
      {isOpen && (
        <div
          style={isMobile || isFullscreen ? { height: "100dvh" } : undefined}
          className={`fixed z-[110] flex flex-col bg-white overflow-hidden transition-all duration-300 ${
            isMobile || isFullscreen
              ? "inset-0 w-full rounded-none m-0 shadow-none border-none"
              : "bottom-6 right-6 w-[500px] h-[640px] max-h-[85vh] rounded-3xl shadow-2xl border border-gray-200"
          }`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onPaste={handlePaste}
        >
          {/* Header Bar */}
          <div className="px-4 py-3 sm:px-5 sm:py-3.5 bg-[#111827] text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative shrink-0">
                <div className="w-8 h-8 rounded-xl bg-[#C81E45] flex items-center justify-center text-white">
                  <RobotIcon className="w-4 h-4" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 border-2 border-[#111827] rounded-full"></span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-xs sm:text-sm font-bold truncate">Gia Sư AI</h3>
                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-white/10 text-gray-200 border border-white/15">
                    {activeLanguage.code.toUpperCase()}
                  </span>
                </div>
                <p className="text-[10px] text-gray-400 truncate">
                  Giải đáp từ vựng, ngữ pháp & đọc ảnh bài tập
                </p>
              </div>
            </div>

            {/* Header Action Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              {/* Reset Chat */}
              <button
                type="button"
                onClick={handleClearChat}
                className="p-1.5 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer text-xs"
                title="Bắt đầu cuộc trò chuyện mới"
              >
                🔄
              </button>

              {/* Auto Speak Toggle */}
              <button
                type="button"
                onClick={() => setAutoSpeak(!autoSpeak)}
                className={`p-1.5 rounded-xl transition-colors cursor-pointer text-xs ${
                  autoSpeak
                    ? "bg-[#C81E45] text-white"
                    : "hover:bg-white/10 text-gray-400 hover:text-white"
                }`}
                title={autoSpeak ? "Đang bật tự động đọc câu trả lời" : "Bật tự động đọc giọng nói (Auto-Speak)"}
              >
                {autoSpeak ? "🔊" : "🔇"}
              </button>

              {/* Fullscreen Toggle */}
              <button
                type="button"
                onClick={() => setIsFullscreen(!isFullscreen)}
                className="p-1.5 rounded-xl hover:bg-white/10 text-gray-300 hover:text-white transition-colors cursor-pointer text-xs"
                title={isFullscreen ? "Thu nhỏ về dạng popup" : "Phóng to toàn màn hình"}
              >
                {isFullscreen ? "🗗" : "🗖"}
              </button>

              {/* Minimize / Close */}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-xl hover:bg-rose-500/20 hover:text-rose-300 text-gray-300 transition-colors cursor-pointer text-sm font-bold ml-0.5"
                title="Đóng khung chat"
              >
                ✕
              </button>
            </div>
          </div>

          {/* Drag Overlay Warning */}
          {isDragging && (
            <div className="absolute inset-0 z-50 bg-[#881337]/80 backdrop-blur-xs flex flex-col items-center justify-center text-white border-2 border-dashed border-[#FBD5DC] m-2 rounded-2xl animate-in fade-in duration-150">
              <span className="text-4xl mb-2">📸</span>
              <p className="font-extrabold text-sm">Thả hình ảnh vào đây để tải lên</p>
              <p className="text-xs text-[#FFE4E8] mt-1">Hỗ trợ PNG, JPG, WEBP lên đến 10MB</p>
            </div>
          )}

          {/* Messages Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/50">
            {messages.map((msg, idx) => {
              if (msg.role === "model" && !msg.parts[0]?.text) return null;
              return (
              <div
                key={idx}
                className={`flex gap-2.5 sm:gap-3 ${
                  msg.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {msg.role === "model" && (
                  <div className="w-7 h-7 rounded-full bg-[#111827] text-white flex items-center justify-center font-bold text-[10px] shrink-0 mt-1">
                    AI
                  </div>
                )}

                <div
                  className={`max-w-[85%] sm:max-w-[78%] rounded-2xl p-3.5 sm:p-4 text-xs sm:text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-[#C81E45] text-white rounded-tr-xs"
                      : "bg-white text-gray-900 border border-[#EAECEF] rounded-tl-xs"
                  }`}
                >
                  {/* Uploaded Images */}
                  {msg.images && msg.images.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {msg.images.map((imgUrl, iIdx) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={iIdx}
                          src={imgUrl}
                          alt="Đính kèm"
                          className="max-h-48 rounded-xl object-contain border border-white/20 shadow-xs"
                        />
                      ))}
                    </div>
                  )}

                  {/* Message Markdown Content */}
                  <AiMarkdownContent content={msg.parts[0]?.text || ""} isUser={msg.role === "user"} />

                  {/* AI Message Action Bar */}
                  {msg.role === "model" && msg.parts[0]?.text && (
                    <div className="mt-2.5 pt-2 border-t border-gray-100 flex items-center justify-end gap-2 text-gray-400">
                      <button
                        type="button"
                        onClick={() => speak(msg.parts[0].text)}
                        className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-[#C81E45] transition-colors cursor-pointer text-xs flex items-center gap-1"
                        title="Nghe phát âm"
                      >
                        <span>🔊</span>
                        <span className="text-[10px] font-bold">Nghe</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopy(msg.parts[0].text, idx)}
                        className="p-1 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-[#C81E45] transition-colors cursor-pointer text-xs flex items-center gap-1"
                        title="Sao chép câu trả lời"
                      >
                        <span>{copiedIdx === idx ? "✓" : "📋"}</span>
                        <span className="text-[10px] font-bold">
                          {copiedIdx === idx ? "Đã chép" : "Chép"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
              );
            })}

            {isLoading && (
              <div className="flex gap-2.5 items-center text-gray-400 text-xs">
                <div className="w-8 h-8 rounded-full bg-[#FFF1F3] border border-[#FBD5DC] flex items-center justify-center text-[#C81E45] text-xs shrink-0">
                  🤖
                </div>
                <div className="px-4 py-2.5 bg-white border border-gray-200 rounded-2xl rounded-tl-xs flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#C81E45] animate-ping"></span>
                  <span className="font-semibold text-gray-600">Gia sư AI đang soạn phản hồi...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick Suggestion Chips (when only 1 greeting message) */}
          {messages.length === 1 && (
            <div className="px-4 py-2 bg-slate-50 border-t border-gray-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
              <span className="text-[11px] font-bold text-gray-400 shrink-0">Gợi ý:</span>
              {[
                "Giải thích ngữ pháp câu này",
                "Phân tích từ vựng & Hán tự",
                "Cách diễn đạt này có tự nhiên không?",
                "Tạo đoạn hội thoại mẫu",
              ].map((chip, cIdx) => (
                <button
                  key={cIdx}
                  type="button"
                  onClick={() => handleSend(chip)}
                  className="px-2.5 py-1 bg-white hover:bg-[#FFF1F3] text-[#C81E45] border border-[#FBD5DC] rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 shadow-3xs"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          {/* Attached Image Preview Row */}
          {selectedImages.length > 0 && (
            <div className="px-4 py-2 bg-[#FFF1F3]/60 border-t border-[#FBD5DC] flex items-center gap-2 overflow-x-auto shrink-0">
              <span className="text-[10px] font-bold text-[#C81E45] uppercase tracking-wider shrink-0">
                Ảnh đính kèm ({selectedImages.length}):
              </span>
              {selectedImages.map((img) => (
                <div key={img.id} className="relative shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt="Preview"
                    className="w-12 h-12 rounded-xl object-cover border border-[#FBD5DC] shadow-2xs"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedImages((prev) => prev.filter((i) => i.id !== img.id))}
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center hover:bg-rose-700 shadow-xs cursor-pointer"
                    title="Xóa ảnh này"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input & Control Box */}
          <div className="p-3 sm:p-4 bg-white border-t border-gray-100 shrink-0">
            <div className="flex items-end gap-2 bg-gray-50 border border-gray-200/90 rounded-2xl p-2 focus-within:border-[#C81E45] focus-within:ring-2 focus-within:ring-[#C81E45] transition-all">
              {/* Attach Image Button */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFileSelect}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2 rounded-xl hover:bg-gray-200/70 text-gray-500 hover:text-[#C81E45] transition-colors cursor-pointer shrink-0 text-base"
                title="Tải lên hoặc dán (Ctrl+V) ảnh bài tập"
              >
                📷
              </button>

              {/* Voice Mic Button */}
              <button
                type="button"
                onClick={toggleListening}
                className={`p-2 rounded-xl transition-all cursor-pointer shrink-0 text-base ${
                  isListening
                    ? "bg-rose-500 text-white animate-pulse"
                    : "hover:bg-gray-200/70 text-gray-500 hover:text-[#C81E45]"
                }`}
                title={isListening ? "Đang thu âm giọng nói..." : "Thu âm bằng giọng nói"}
              >
                🎙️
              </button>

              {/* Textarea */}
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Hỏi gia sư, dán văn bản / ảnh bài tập (Ctrl+V)..."
                className="flex-1 max-h-32 min-h-[38px] p-2 bg-transparent text-gray-800 text-xs sm:text-sm placeholder-gray-400 resize-none focus:outline-none leading-relaxed"
              />

              {/* Send Button */}
              <button
                type="button"
                disabled={(!input.trim() && selectedImages.length === 0) || isLoading}
                onClick={() => handleSend()}
                className="px-3 py-2 rounded-xl bg-[#C81E45] hover:bg-[#A61738] text-white disabled:opacity-40 transition-all cursor-pointer shrink-0 text-xs font-bold active:scale-95"
                title="Gửi câu hỏi (Enter)"
              >
                Gửi
              </button>
            </div>
            <div className="flex items-center justify-between text-[10px] text-gray-400 mt-1.5 px-1">
              <span>Enter để gửi, Shift+Enter xuống dòng</span>
              <span>Dán (Ctrl+V) ảnh bài tập trực tiếp</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
