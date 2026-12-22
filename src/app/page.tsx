"use client";
import AuthGate from "./auth-gate";
import AdminDashboard from "./admin-dashboard";
import {
  isValidElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Feather,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  ImagePlus,
  Menu,
  MessageSquarePlus,
  Moon,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import type { Conversation, Message } from "@/lib/chat";
import type { ExtractedAttachment } from "@/lib/attachments";
import {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_TOTAL_ATTACHMENT_BYTES,
  attachmentMimeByExtension,
} from "@/lib/attachment-constants";
import type { ImageInput } from "@/lib/image";
import type { LibraryItem, LumenMode } from "@/lib/lumen";
import type {
  ChangeEvent,
  DragEvent,
  HTMLAttributes,
  KeyboardEvent,
  MouseEvent,
  ReactNode,
} from "react";
import { titleFrom } from "@/lib/chat";
import { ConversationSyncQueue } from "@/lib/conversation-sync";
import { deserializeMessageContent } from "@/lib/message-storage";
import { modes, searchLibrary } from "@/lib/lumen";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github.css";

type PendingAttachment = ExtractedAttachment & {
  id: string;
  status: "processing" | "ready" | "error";
  data?: string;
  preview?: string;
  error?: string;
};
type ConversationImage = ImageInput & { name: string; messageId: string };

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Could not read this file."));
    reader.onerror = () => reject(new Error("Could not read this file."));
    reader.readAsDataURL(file);
  });
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const starter: Conversation = {
  id: "",
  title: "New conversation",
  messages: [],
  updatedAt: Date.now(),
};
const prompts = [
  {
    icon: Code2,
    label: "Code something",
    text: "Help me write a clean, well-documented TypeScript function to debounce user input.",
  },
  {
    icon: GraduationCap,
    label: "Learn a concept",
    text: "Explain how neural networks learn, using a simple everyday analogy.",
  },
  {
    icon: Zap,
    label: "Plan my day",
    text: "Help me create a focused, realistic plan for a productive day.",
  },
  {
    icon: Feather,
    label: "Get creative",
    text: "Give me five original ideas for a short story about a forgotten constellation.",
  },
];
const promptCategories = {
  Education: [
    "Explain a difficult topic using a simple analogy.",
    "Quiz me on a topic and explain the answers.",
  ],
  Programming: [
    "Review this code for bugs and clarity.",
    "Help me plan a small TypeScript project.",
  ],
  Career: [
    "Help me improve a resume bullet point.",
    "Practice a behavioral interview question with me.",
  ],
  Creativity: [
    "Give me three original story ideas.",
    "Help me write a vivid opening paragraph.",
  ],
  Productivity: [
    "Turn my goals into a realistic weekly plan.",
    "Help me prioritize today's tasks.",
  ],
};
type SpeechResult = {
  results: ArrayLike<
    ArrayLike<{
      transcript: string;
    }>
  >;
};
type SpeechRecognitionLike = {
  lang: string;
  onresult: ((event: SpeechResult) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};
export default function Home() {
  const [access, setAccess] = useState<
    "loading" | "locked" | "ready" | "unconfigured"
  >("loading");
  const [accountDataLoaded, setAccountDataLoaded] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [attachmentMenu, setAttachmentMenu] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const [mode, setMode] = useState<LumenMode>("Auto"),
    [library, setLibrary] = useState<LibraryItem[]>([]),
    [libraryOpen, setLibraryOpen] = useState(false),
    [libraryQuery, setLibraryQuery] = useState(""),
    [promptCategory, setPromptCategory] =
      useState<keyof typeof promptCategories>("Education"),
    [tempNext, setTempNext] = useState(false),
    [voiceActive, setVoiceActive] = useState(false),
    [quoted, setQuoted] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]),
    [activeId, setActiveId] = useState(""),
    [input, setInput] = useState(""),
    [theme, setTheme] = useState("system"),
    [query, setQuery] = useState(""),
    [collapsed, setCollapsed] = useState(false),
    [mobileOpen, setMobileOpen] = useState(false),
    [settings, setSettings] = useState(false),
    [menuId, setMenuId] = useState(""),
    [streaming, setStreaming] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(""),
    [showScroll, setShowScroll] = useState(false);
  const bottom = useRef<HTMLDivElement | null>(null),
    scrollArea = useRef<HTMLDivElement | null>(null),
    abort = useRef<AbortController | null>(null),
    textarea = useRef<HTMLTextAreaElement | null>(null);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const imageInput = useRef<HTMLInputElement | null>(null);
  const imageContext = useRef<Map<string, ConversationImage[]>>(new Map());
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncQueue = useRef(new ConversationSyncQueue());
  const active = conversations.find((c) => c.id === activeId) || starter;
  useEffect(() => {
    fetch("/api/session")
      .then((r) => r.json())
      .then((d) =>
        setAccess(
          !d.configured ? "unconfigured" : d.authenticated ? "ready" : "locked",
        ),
      )
      .catch(() => setAccess("unconfigured"));
  }, []);
  useEffect(() => {
    const t = localStorage.getItem("lumen-theme") || "system";
    setTheme(t);
    applyTheme(t);
  }, []);
  useEffect(() => {
    if (access !== "ready") {
      syncQueue.current.reset();
      imageContext.current.clear();
      setAttachments([]);
      setAttachmentMenu(false);
      setAccountDataLoaded(false);
      return;
    }
    let live = true;
    setConversations([]);
    setLibrary([]);
    setActiveId("");
    setInstructions("");
    setAccountDataLoaded(false);
    fetch("/api/data")
      .then((r) =>
        r.ok
          ? r.json()
          : Promise.reject(new Error("Could not load your account data.")),
      )
      .then((d) => {
        if (!live) return;
        const data = d as {
          conversations?: Array<{
            id: string;
            title: string;
            pinned: boolean;
            updated_at: string;
            messages?: Array<{
              id: string;
              role: Message["role"];
              content: string;
              created_at: string;
            }>;
          }>;
          bookmarks?: Array<{
            id: string;
            kind: LibraryItem["kind"];
            content: string;
            created_at: string;
          }>;
          settings?: {
            theme?: string;
            instructions?: string;
          } | null;
        };
        setConversations(
          (data.conversations || []).map((c) => ({
            id: c.id,
            title: c.title,
            pinned: c.pinned,
            messages: (c.messages || []).map((m) => ({
              id: m.id,
              role: m.role,
              ...deserializeMessageContent(m.content),
              createdAt: Date.parse(m.created_at),
            })),
            updatedAt: Date.parse(c.updated_at),
          })),
        );
        setLibrary(
          (data.bookmarks || []).map((b) => ({
            id: b.id,
            kind: b.kind,
            text: b.content,
            createdAt: Date.parse(b.created_at),
          })),
        );
        if (data.settings) {
          setInstructions(data.settings.instructions || "");
          setTheme(data.settings.theme || "system");
          applyTheme(data.settings.theme || "system");
        }
        setAccountDataLoaded(true);
      })
      .catch(() => {
        if (live) setError("Could not load your account data.");
      });
    return () => {
      live = false;
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [access]);
  useEffect(() => {
    if (access === "ready" && accountDataLoaded)
      fetch("/api/data", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "settings",
          theme,
          instructions,
        }),
      }).catch(() => {});
  }, [instructions, theme, access, accountDataLoaded]);
  useEffect(() => {
    if (access !== "ready" || !accountDataLoaded) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      conversations
        .filter((c) => !c.temporary && c.messages.length)
        .forEach((conversation) =>
          syncQueue.current
            .save(conversation, () =>
              fetch("/api/data", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: "conversation", conversation }),
              }),
            )
            .catch(() => setError("Could not sync conversation.")),
        );
    }, 700);
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, [conversations, access, accountDataLoaded]);
  function applyTheme(t: string) {
    setTheme(t);
    localStorage.setItem("lumen-theme", t);
    document.documentElement.dataset.theme =
      t === "system"
        ? matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : t;
  }
  useEffect(() => {
    const el = scrollArea.current;
    if (!el) return;
    const listener = () =>
      setShowScroll(el.scrollHeight - el.scrollTop - el.clientHeight > 180);
    el.addEventListener("scroll", listener);
    return () => el.removeEventListener("scroll", listener);
  }, []);
  const update = (
    id: string,
    fn: (conversation: Conversation) => Conversation,
  ) => setConversations((prev) => prev.map((c) => (c.id === id ? fn(c) : c)));
  const newChat = (temporary = false) => {
    abort.current?.abort();
    setStreaming(false);
    setError("");
    setActiveId("");
    setTempNext(temporary);
    setInput("");
    setAttachments([]);
    setAttachmentMenu(false);
    setMobileOpen(false);
  };
  const start = useCallback(
    async (
      text: string,
      convId?: string,
      replaceLast = false,
      editIndex?: number,
    ) => {
      const readyAttachments = attachments.filter(
        (item) => item.status === "ready",
      );
      if (attachments.some((item) => item.status !== "ready")) {
        setError(
          "Wait for attachments to finish processing or remove any failed file.",
        );
        return;
      }
      const prompt1 =
        text.trim() ||
        (readyAttachments.length ? "Please analyze the attached files." : "");
      if (!prompt1 || streaming) return;
      const filesForRequest = replaceLast ? [] : readyAttachments;
      setInput("");
      setAttachments([]);
      setAttachmentMenu(false);
      setQuoted("");
      setError("");
      let id = convId || activeId;
      if (!id) {
        id = crypto.randomUUID();
        setActiveId(id);
        setConversations((p) => [
          {
            ...starter,
            id,
            title: titleFrom(prompt1),
            messages: [],
            updatedAt: Date.now(),
            temporary: tempNext,
          },
          ...p,
        ]);
      }
      const existingMessages =
        conversations.find((item) => item.id === id)?.messages ?? [];
      const sourceMessages =
        editIndex !== undefined
          ? existingMessages.slice(0, editIndex)
          : replaceLast
            ? existingMessages.slice(0, -1)
            : existingMessages;
      const userMessageId = crypto.randomUUID();
      const previousImages = (imageContext.current.get(id) ?? []).filter(
        (image) =>
          sourceMessages.some((message) => message.id === image.messageId),
      );
      const editedImages =
        editIndex !== undefined &&
        !filesForRequest.some((file) => file.kind === "image")
          ? (imageContext.current.get(id) ?? [])
              .filter(
                (image) => image.messageId === existingMessages[editIndex]?.id,
              )
              .map((image) => ({ ...image, messageId: userMessageId }))
          : [];
      const fileMetadata = filesForRequest.map(
        ({ name, mimeType, size, kind }) => ({
          name,
          mimeType,
          size,
          kind,
        }),
      );
      const documentContext = filesForRequest
        .filter((file) => file.kind === "document" && file.text)
        .map((file) => ({
          name: file.name,
          mimeType: file.mimeType,
          text: file.text!,
        }));
      const newImages = filesForRequest
        .filter((file) => file.kind === "image" && file.data)
        .map((file) => ({
          name: file.name,
          mimeType: file.mimeType,
          data: file.data!,
          messageId: userMessageId,
        }));
      const retainedEdit =
        editIndex !== undefined ? existingMessages[editIndex] : undefined;
      const savedAttachments = filesForRequest.length
        ? fileMetadata
        : retainedEdit?.attachments;
      const savedContext = filesForRequest.length
        ? documentContext
        : retainedEdit?.attachmentContext;
      const imagesForRequest = [
        ...previousImages,
        ...editedImages,
        ...newImages,
      ].slice(-MAX_ATTACHMENTS);
      if (imagesForRequest.length)
        imageContext.current.set(id, imagesForRequest);
      else imageContext.current.delete(id);
      const user: Message = {
        id: userMessageId,
        role: "user",
        content: quoted
          ? `Quoted context:\n${quoted}\n\nQuestion: ${prompt1}`
          : prompt1,
        createdAt: Date.now(),
        ...(savedAttachments?.length ? { attachments: savedAttachments } : {}),
        ...(savedContext?.length ? { attachmentContext: savedContext } : {}),
      };
      const assistant: Message = {
        id: crypto.randomUUID(),
        role: "assistant",
        content: "",
        createdAt: Date.now(),
      };
      update(id, (c) => ({
        ...c,
        title: c.messages.length === 0 ? titleFrom(prompt1) : c.title,
        messages:
          editIndex !== undefined
            ? [...c.messages.slice(0, editIndex), user, assistant]
            : replaceLast
              ? [
                  ...c.messages.filter((m) => m.id !== c.messages.at(-1)?.id),
                  assistant,
                ]
              : [...c.messages, user, assistant],
        updatedAt: Date.now(),
      }));
      setStreaming(true);
      const controller = new AbortController();
      abort.current = controller;
      try {
        const prior = sourceMessages
          .map((m) => ({
            role: m.role,
            content: m.content,
            attachmentContext: m.attachmentContext,
          }))
          .filter((m) => m.content);
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          signal: controller.signal,
          body: JSON.stringify({
            messages: replaceLast ? prior : [...prior, user],
            instructions,
            mode,
            images: imagesForRequest.map(({ name, mimeType, data }) => ({
              name,
              mimeType,
              data,
            })),
          }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error || `Request failed (${res.status})`);
        }
        if (!res.body)
          throw new Error("Streaming is unavailable in this browser.");
        const reader = res.body.getReader(),
          decoder = new TextDecoder();
        let content = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          content += decoder.decode(value, {
            stream: true,
          });
          if (content.includes("[ LUMEN_ERROR ]")) {
            const [before, err] = content.split("[ LUMEN_ERROR ]");
            content = before;
            setError(err.trim());
          }
          update(id, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.id === assistant.id
                ? {
                    ...m,
                    content,
                  }
                : m,
            ),
            updatedAt: Date.now(),
          }));
        }
      } catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError")) {
          const msg = e instanceof Error ? e.message : "Something went wrong.";
          setError(msg);
          update(id, (c) => ({
            ...c,
            messages: c.messages.filter((m) => m.id !== assistant.id),
          }));
        }
      } finally {
        setStreaming(false);
        abort.current = null;
      }
    },
    [
      activeId,
      conversations,
      streaming,
      instructions,
      mode,
      tempNext,
      quoted,
      attachments,
    ],
  );
  useEffect(() => {
    if (active.messages.length)
      bottom.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
  }, [active.messages]);
  const copy = async (id: string, txt: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopied(id);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      setError("Clipboard access is unavailable.");
    }
  };
  const regenerate = () => {
    const msgs = active.messages.filter((m) => m.content);
    const last = [...msgs].reverse().find((m) => m.role === "user");
    if (!last || streaming) return;
    start(last.content, active.id, true);
  };
  const shown = conversations
    .filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
    .sort(
      (a, b) =>
        Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
        b.updatedAt - a.updatedAt,
    );
  const exportChat = (c: Conversation) => {
    const contents = `# ${c.title}\n\n${c.messages
      .filter((m) => m.content)
      .map((m) => `## ${m.role === "user" ? "You" : "Lumen"}\n\n${m.content}`)
      .join("\n\n")}`;
    const blob = new Blob([contents], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `lumen-${c.id}.md`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMenuId("");
  };
  const saveItem = async (kind: LibraryItem["kind"], text: string) => {
    if (library.some((x) => x.kind === kind && x.text === text)) return;
    try {
      const r = await fetch("/api/data", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "bookmark",
          kind,
          content: text,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setLibrary((p) => [
        {
          id: d.bookmark.id,
          kind,
          text,
          createdAt: Date.parse(d.bookmark.created_at),
        },
        ...p,
      ]);
    } catch {
      setError("Could not save bookmark.");
    }
  };
  const speak = (text: string) => {
    if (!("speechSynthesis" in window)) {
      setError("Read aloud is unavailable in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    window.speechSynthesis.speak(utterance);
  };
  const toggleVoice = () => {
    if (recognition.current) {
      recognition.current.stop();
      recognition.current = null;
      setVoiceActive(false);
      return;
    }
    const speechWindow = window as SpeechWindow;
    const Speech =
      speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Speech) {
      setError("Voice input is unavailable in this browser.");
      return;
    }
    const instance = new Speech();
    instance.lang = navigator.language || "en-US";
    instance.onresult = (e: SpeechResult) =>
      setInput(
        (previous) =>
          `${previous}${previous ? " " : ""}${e.results[0][0].transcript}`,
      );
    instance.onerror = () => {
      setVoiceActive(false);
      setError(
        "Microphone access was unavailable or speech could not be recognized.",
      );
    };
    instance.onend = () => {
      setVoiceActive(false);
      recognition.current = null;
    };
    recognition.current = instance;
    try {
      instance.start();
      setVoiceActive(true);
    } catch {
      setError("Could not start voice input.");
      recognition.current = null;
    }
  };
  const action = (name: string, text: string) => {
    if (name === "Copy") {
      copy(crypto.randomUUID(), text);
      return;
    }
    if (name === "Bookmark") {
      saveItem("response", text);
      return;
    }
    if (name === "Read Aloud") {
      speak(text);
      return;
    }
    if (name === "Regenerate") {
      regenerate();
      return;
    }
    const language =
      name === "Translate"
        ? window.prompt("Translate to which language?", "Spanish")
        : null;
    if (
      name === "Translate" &&
      !(language === null || language === void 0 ? void 0 : language.trim())
    )
      return;
    const prompt1 =
      name === "Translate"
        ? `Translate this response into ${language!.trim()}. Preserve its meaning and formatting:\n\n${text}`
        : `${name} the following response. Preserve accuracy and useful formatting:\n\n${text}`;
    start(prompt1);
  };
  const chooseFiles = async (fileList: FileList | File[]) => {
    const selected = Array.from(fileList);
    if (!selected.length) return;
    const valid: Array<{ file: File; mimeType: string }> = [];
    for (const file of selected) {
      const extension = file.name.split(".").at(-1)?.toLowerCase() ?? "";
      const expectedMime = attachmentMimeByExtension[extension];
      if (!expectedMime) {
        setError(
          `${file.name}: choose PNG, JPG, WebP, PDF, DOCX, TXT, MD, CSV, or XLSX.`,
        );
        continue;
      }
      if (file.size <= 0 || file.size > MAX_ATTACHMENT_BYTES) {
        setError(`${file.name}: each attachment must be 2 MB or smaller.`);
        continue;
      }
      if (
        file.type &&
        file.type !== expectedMime &&
        !(
          extension === "md" &&
          ["text/plain", "text/x-markdown"].includes(file.type)
        ) &&
        !(
          extension === "csv" &&
          ["text/plain", "application/vnd.ms-excel"].includes(file.type)
        )
      ) {
        setError(`${file.name}: the file type does not match its extension.`);
        continue;
      }
      valid.push({ file, mimeType: file.type || expectedMime });
    }
    const currentSize = attachments.reduce((sum, file) => sum + file.size, 0);
    const incomingSize = valid.reduce((sum, item) => sum + item.file.size, 0);
    if (attachments.length + valid.length > MAX_ATTACHMENTS) {
      setError(`Attach at most ${MAX_ATTACHMENTS} files at a time.`);
      return;
    }
    if (currentSize + incomingSize > MAX_TOTAL_ATTACHMENT_BYTES) {
      setError("The combined attachment size must be 3 MB or smaller.");
      return;
    }
    if (!valid.length) return;

    const pending = valid.map(({ file, mimeType }) => ({
      id: crypto.randomUUID(),
      name: file.name,
      mimeType,
      size: file.size,
      kind: mimeType.startsWith("image/")
        ? ("image" as const)
        : ("document" as const),
      status: "processing" as const,
    }));
    setAttachments((current) => [...current, ...pending]);
    setAttachmentMenu(false);
    setError("");

    try {
      const payload = await Promise.all(
        valid.map(async ({ file, mimeType }) => {
          const preview = await readFileAsDataUrl(file);
          const data = preview.slice(preview.indexOf(",") + 1);
          if (!data) throw new Error(`${file.name}: the file was empty.`);
          return { name: file.name, mimeType, data, preview };
        }),
      );
      const response = await fetch("/api/attachments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          attachments: payload.map(({ name, mimeType, data }) => ({
            name,
            mimeType,
            data,
          })),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error || "The files could not be processed.");
      const extracted = result.attachments as ExtractedAttachment[];
      if (!Array.isArray(extracted) || extracted.length !== pending.length) {
        throw new Error("The attachment processor returned an invalid result.");
      }
      setAttachments((current) =>
        current.map((item) => {
          const index = pending.findIndex((next) => next.id === item.id);
          if (index < 0) return item;
          const info = extracted[index];
          return {
            ...item,
            name: info.name,
            mimeType: info.mimeType,
            size: info.size,
            kind: info.kind,
            text: info.text,
            status: "ready",
            ...(info.kind === "image"
              ? { data: payload[index].data, preview: payload[index].preview }
              : {}),
          };
        }),
      );
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "The files could not be processed.";
      setAttachments((current) =>
        current.map((item) =>
          pending.some((next) => next.id === item.id)
            ? { ...item, status: "error", error: message }
            : item,
        ),
      );
      setError(message);
    }
  };
  const editMessage = (index: number, message: Message) => {
    const revised = window.prompt("Edit your message", message.content);
    if (typeof revised === "string" && revised.trim())
      start(revised, active.id, false, index);
  };
  const logout = async () => {
    abort.current?.abort();
    if (syncTimer.current) clearTimeout(syncTimer.current);
    imageContext.current.clear();
    setAttachments([]);
    await fetch("/api/session", {
      method: "DELETE",
    });
    setConversations([]);
    setLibrary([]);
    setActiveId("");
    setInstructions("");
    setAccountDataLoaded(false);
    setAccess("locked");
    setSettings(false);
  };
  if (access !== "ready")
    return access === "loading" ? (
      <main className="access-screen">
        <section className="access-card">Loading Lumen…</section>
      </main>
    ) : access === "unconfigured" ? (
      <main className="access-screen">
        <section className="access-card">
          Supabase or Gemini configuration is missing.
        </section>
      </main>
    ) : (
      <AuthGate onAuthenticated={() => setAccess("ready")} />
    );
  return (
    <div className="shell">
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            className="mobile-scrim"
            initial={{
              opacity: 0,
            }}
            animate={{
              opacity: 1,
            }}
            exit={{
              opacity: 0,
            }}
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>
      <aside
        className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}
      >
        <div className="brand">
          <div className="logo">
            <span />
          </div>
          {!collapsed && (
            <div className="brand-copy">
              <b>lumen</b>
              <small>PERSONAL AI</small>
            </div>
          )}
          <button
            className="icon-button collapse-btn"
            aria-label="Collapse sidebar"
            onClick={() => {
              setCollapsed(!collapsed);
              setMobileOpen(false);
            }}
          >
            <ChevronLeft size={17} />
          </button>
        </div>
        <button className="new-chat" onClick={() => newChat()}>
          <MessageSquarePlus size={17} />
          {!collapsed && <span>New conversation</span>}
          <kbd>{!collapsed ? "⌘ K" : ""}</kbd>
        </button>
        {!collapsed && (
          <button className="foot-button" onClick={() => newChat(true)}>
            Temporary chat
          </button>
        )}
        {!collapsed && (
          <button className="foot-button" onClick={() => setLibraryOpen(true)}>
            Lumen Library
          </button>
        )}
        {!collapsed && (
          <>
            <label className="searchbox">
              <Search size={15} />
              <input
                placeholder="Search conversations"
                value={query}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  setQuery(e.target.value)
                }
              />
              <kbd>/</kbd>
            </label>
            <div className="history-label">RECENT</div>
          </>
        )}
        <nav className="history sidebar-history">
          {shown.map((c) => (
            <div
              className={`history-row ${activeId === c.id ? "selected" : ""}`}
              key={c.id}
            >
              <button
                className="history-item"
                onClick={() => {
                  setActiveId(c.id);
                  setMobileOpen(false);
                }}
              >
                <span className="history-dot" />
                <span>
                  {collapsed
                    ? c.title[0]
                    : `${c.pinned ? "📌 " : ""}${c.title}`}
                </span>
              </button>
              {!collapsed && (
                <button
                  className="tiny-icon"
                  aria-label="Conversation actions"
                  onClick={() => setMenuId(menuId === c.id ? "" : c.id)}
                >
                  <MoreHorizontal size={15} />
                </button>
              )}
              {menuId === c.id && (
                <div className="row-menu">
                  <button
                    onClick={() => {
                      const next = prompt("Rename conversation", c.title);
                      if (typeof next === "string" && next.trim())
                        update(c.id, (x) => ({
                          ...x,
                          title: next.trim().slice(0, 60),
                        }));
                      setMenuId("");
                    }}
                  >
                    <Pencil size={14} />
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      update(c.id, (x) => ({
                        ...x,
                        pinned: !x.pinned,
                      }));
                      setMenuId("");
                    }}
                  >
                    <Pin size={14} />
                    {c.pinned ? "Unpin" : "Pin"}
                  </button>
                  <button onClick={() => exportChat(c)}>
                    <ArrowDown size={14} />
                    Export Markdown
                  </button>
                  <button
                    className="danger"
                    onClick={() => {
                      if (confirm("Delete this conversation?")) {
                        if (syncTimer.current) clearTimeout(syncTimer.current);
                        syncQueue.current
                          .remove(c.id, () =>
                            fetch("/api/data", {
                              method: "DELETE",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                type: "conversation",
                                id: c.id,
                              }),
                            }),
                          )
                          .then((removed) => {
                            if (!removed) return;
                            imageContext.current.delete(c.id);
                            setConversations((p) =>
                              p.filter((x) => x.id !== c.id),
                            );
                            if (activeId === c.id) setActiveId("");
                          })
                          .catch(() =>
                            setError("Could not delete conversation."),
                          );
                      }
                      setMenuId("");
                    }}
                  >
                    <Trash2 size={14} />
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="foot-button" onClick={() => setSettings(true)}>
            <Settings2 size={17} />
            {!collapsed && "Settings"}
          </button>
          <div className="sidebar-brand-footer">
            {!collapsed && (
              <div className="logo small">
                <span />
              </div>
            )}
            {!collapsed && (
              <>
                <b>Lumen AI</b>
                <span>Illuminate your curiosity.</span>
                <small>Powered by Google Gemini</small>
                <span className="developer-credit">Crafted by Priyam Patil</span>
              </>
            )}
          </div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button
            className="icon-button mobile-menu"
            onClick={() => {
              setCollapsed(false);
              setMobileOpen(true);
            }}
            aria-label="Open menu"
          >
            <Menu size={19} />
          </button>
          <div className="crumb">
            <span>Lumen AI</span>
            <ChevronRight size={14} />
            <b>{active.title}</b>
            <ChevronDown size={14} />
          </div>
          <div className="top-actions">
            <select
              className="mode-select"
              aria-label="Lumen mode"
              value={mode}
              onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                setMode(e.target.value as LumenMode)
              }
            >
              {modes.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <span className="model-pill">
              <span /> Gemini Flash
            </span>
            <button
              className="icon-button"
              aria-label="Settings"
              onClick={() => setSettings(true)}
            >
              <Settings2 size={17} />
            </button>
          </div>
        </header>
        <section className="chat-scroll" ref={scrollArea}>
          {active.messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-mark">
                <div className="logo large">
                  <span />
                </div>
                <div className="spark spark-a">✦</div>
                <div className="spark spark-b">✧</div>
              </div>
              <div className="eyebrow">
                <span /> A LITTLE CLARITY, A LOT OF POSSIBILITY
              </div>
              <h1>
                What’s on your
                <br />
                <em>mind today?</em>
              </h1>
              <p className="welcome-sub">
                A curious mind deserves a thoughtful companion.
                <br />
                Ask anything, and let’s find the light in it.
              </p>
              <div className="prompt-grid">
                {prompts.map((param) => {
                  const { icon: Icon, label, text } = param;
                  return (
                    <button
                      className="prompt-card"
                      onClick={() => start(text)}
                      key={label}
                    >
                      <span className="prompt-icon">
                        <Icon size={17} />
                      </span>
                      <span>
                        <b>{label}</b>
                        <small>{text}</small>
                      </span>
                      <ArrowUp size={15} className="prompt-arrow" />
                    </button>
                  );
                })}
              </div>
              <div className="prompt-library">
                <div className="prompt-tabs">
                  {Object.keys(promptCategories).map((category) => (
                    <button
                      className={promptCategory === category ? "active" : ""}
                      onClick={() =>
                        setPromptCategory(
                          category as keyof typeof promptCategories,
                        )
                      }
                      key={category}
                    >
                      {category}
                    </button>
                  ))}
                </div>
                <div className="prompt-list">
                  {promptCategories[promptCategory].map((text) => (
                    <div key={text}>
                      <button onClick={() => setInput(text)}>{text}</button>
                      <button
                        aria-label="Save prompt"
                        onClick={() => saveItem("prompt", text)}
                      >
                        ☆
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="messages">
              {active.messages.map((m, i) => (
                <motion.article
                  className={`message ${m.role}`}
                  initial={{
                    opacity: 0,
                    y: 8,
                  }}
                  animate={{
                    opacity: 1,
                    y: 0,
                  }}
                  transition={{
                    duration: 0.2,
                  }}
                  key={m.id}
                >
                  <div className="msg-avatar">
                    {m.role === "assistant" ? (
                      <div className="mini-logo">
                        <span />
                      </div>
                    ) : (
                      "Y"
                    )}
                  </div>
                  <div
                    className="msg-body"
                    onMouseUp={() => {
                      if (m.role === "assistant") {
                        const selected = window
                          .getSelection()
                          ?.toString()
                          .trim();
                        if (selected) setQuoted(selected.slice(0, 1500));
                      }
                    }}
                  >
                    <div className="msg-heading">
                      {m.role === "assistant" ? "Lumen" : "You"}
                      {m.role === "assistant" && (
                        <span className="sparkle-label">
                          <Sparkles size={12} /> Thinking with you
                        </span>
                      )}
                    </div>
                    {m.content ? (
                      <div className="markdown">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm, remarkMath]}
                          rehypePlugins={[rehypeKatex, rehypeHighlight]}
                          components={{
                            pre(param: { children?: ReactNode }) {
                              const { children } = param;
                              const content = isValidElement(children)
                                ? String(
                                    (children.props as { children?: unknown })
                                      .children ?? "",
                                  )
                                : String(children);
                              return (
                                <div className="code-wrap">
                                  <button
                                    className="copy-code"
                                    onClick={() =>
                                      copy(crypto.randomUUID(), content)
                                    }
                                  >
                                    Copy code
                                  </button>
                                  <pre className="code-block">{children}</pre>
                                </div>
                              );
                            },
                            code(
                              param: HTMLAttributes<HTMLElement> & {
                                node?: unknown;
                              },
                            ) {
                              const { className, children, ...props } = param;
                              const inline = !className;
                              return inline ? (
                                <code className="inline-code" {...props}>
                                  {children}
                                </code>
                              ) : (
                                <code className={className} {...props}>
                                  {children}
                                </code>
                              );
                            },
                          }}
                        >
                          {m.content}
                        </ReactMarkdown>
                      </div>
                    ) : streaming && i === active.messages.length - 1 ? (
                      <div className="typing">
                        <span />
                        <span />
                        <span />
                      </div>
                    ) : null}
                    {m.role === "user" && m.attachments?.length ? (
                      <div
                        className="message-attachments"
                        aria-label="Attached files"
                      >
                        {m.attachments.map((file) => (
                          <span key={`${m.id}-${file.name}`}>
                            {file.kind === "image" ? (
                              <ImagePlus size={13} />
                            ) : file.mimeType.includes("spreadsheet") ||
                              file.mimeType === "text/csv" ? (
                              <FileSpreadsheet size={13} />
                            ) : (
                              <FileText size={13} />
                            )}
                            {file.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {m.role === "user" && m.content && !streaming && (
                      <div className="msg-tools">
                        <button onClick={() => editMessage(i, m)}>
                          <Pencil size={14} /> Edit and resend
                        </button>
                      </div>
                    )}
                    {m.role === "assistant" && m.content && (
                      <div className="msg-tools">
                        <button onClick={() => copy(m.id, m.content)}>
                          {copied === m.id ? (
                            <Check size={14} />
                          ) : (
                            <Copy size={14} />
                          )}{" "}
                          {copied === m.id ? "Copied" : "Copy"}
                        </button>
                        <select
                          aria-label="Response actions"
                          className="action-select"
                          value=""
                          onChange={(e: ChangeEvent<HTMLSelectElement>) =>
                            action(e.target.value, m.content)
                          }
                        >
                          <option value="">Actions…</option>
                          {[
                            "Simplify",
                            "Expand",
                            "Summarize",
                            "Translate",
                            "Copy",
                            "Bookmark",
                            "Read Aloud",
                            ...(i === active.messages.length - 1 && !streaming
                              ? ["Regenerate"]
                              : []),
                          ].map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </motion.article>
              ))}
              {error && (
                <div className="error-note">
                  <span>Something interrupted the light.</span> {error}
                </div>
              )}
              <div ref={bottom} />
            </div>
          )}
        </section>
        {showScroll && (
          <button
            className="scroll-bottom"
            onClick={() => {
              return bottom.current?.scrollIntoView({
                behavior: "smooth",
              });
            }}
            aria-label="Scroll to bottom"
          >
            <ArrowDown size={17} />
          </button>
        )}
        <footer
          className={`composer-wrap${dropActive ? " drop-active" : ""}`}
          onDragEnter={(event: DragEvent<HTMLElement>) => {
            if (event.dataTransfer.types.includes("Files")) setDropActive(true);
          }}
          onDragOver={(event: DragEvent<HTMLElement>) => event.preventDefault()}
          onDragLeave={(event: DragEvent<HTMLElement>) => {
            if (event.currentTarget === event.target) setDropActive(false);
          }}
          onDrop={(event: DragEvent<HTMLElement>) => {
            event.preventDefault();
            setDropActive(false);
            void chooseFiles(event.dataTransfer.files);
          }}
        >
          {dropActive && (
            <div className="drop-overlay">Drop files to attach</div>
          )}
          {quoted && (
            <div className="quote-chip">
              Ask from selection · {quoted.slice(0, 100)}
              <button
                onClick={() => setQuoted("")}
                aria-label="Remove selected quote"
              >
                ×
              </button>
            </div>
          )}
          {((tempNext && !activeId) || active.temporary) && (
            <div className="temp-note">
              Temporary chat · This conversation is not saved here. Gemini still
              processes messages you send.
            </div>
          )}
          <div className="composer">
            {attachments.length > 0 && (
              <div className="attachment-list" aria-live="polite">
                {attachments.map((file) => (
                  <div
                    className={`attachment-item ${file.status}`}
                    key={file.id}
                  >
                    {file.preview ? (
                      <Image
                        className="attachment-thumb"
                        src={file.preview}
                        alt={`Attached image preview: ${file.name}`}
                        width={44}
                        height={44}
                        unoptimized
                      />
                    ) : (
                      <span className="attachment-file-icon" aria-hidden="true">
                        {file.mimeType.includes("spreadsheet") ||
                        file.mimeType === "text/csv" ? (
                          <FileSpreadsheet size={18} />
                        ) : (
                          <FileText size={18} />
                        )}
                      </span>
                    )}
                    <span className="attachment-meta">
                      <b title={file.name}>{file.name}</b>
                      <small>
                        {formatFileSize(file.size)} ·{" "}
                        {file.status === "processing"
                          ? "Extracting text…"
                          : file.status === "error"
                            ? file.error || "Could not process"
                            : file.kind === "image"
                              ? "Ready to analyze"
                              : "Text extracted"}
                      </small>
                    </span>
                    <button
                      className="attachment-remove"
                      aria-label={`Remove ${file.name}`}
                      onClick={() =>
                        setAttachments((current) =>
                          current.filter((item) => item.id !== file.id),
                        )
                      }
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
                <p className="attachment-privacy">
                  Extracted document text is saved with this account’s
                  conversation for follow-ups. Raw file bytes are not saved;
                  image bytes stay in memory only.
                </p>
              </div>
            )}
            <textarea
              ref={textarea}
              value={input}
              placeholder="Ask Lumen anything…"
              rows={1}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
                setInput(e.target.value);
                e.target.style.height = "auto";
                e.target.style.height =
                  Math.min(e.target.scrollHeight, 180) + "px";
              }}
              onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  start(input);
                }
              }}
              onPaste={(event) => {
                const pastedFiles = Array.from(event.clipboardData.items)
                  .map((item) => item.getAsFile())
                  .filter((file): file is File => !!file);
                if (
                  pastedFiles.some((file) => file.type.startsWith("image/"))
                ) {
                  event.preventDefault();
                  void chooseFiles(pastedFiles);
                }
              }}
            />
            <div className="composer-bottom">
              <span>
                <Sparkles size={13} /> Your thoughts are yours
              </span>
              <div>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.xlsx,.csv,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  multiple
                  hidden
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    void chooseFiles(e.target.files ?? []);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={imageInput}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    void chooseFiles(e.target.files ?? []);
                    e.target.value = "";
                  }}
                />
                <div className="attach-menu-wrap">
                  <button
                    className="icon-button attach-trigger"
                    aria-label="Add attachment"
                    aria-expanded={attachmentMenu}
                    aria-haspopup="menu"
                    onClick={() => setAttachmentMenu((open) => !open)}
                    onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
                      if (event.key === "Escape") setAttachmentMenu(false);
                    }}
                  >
                    <Plus size={18} />
                  </button>
                  {attachmentMenu && (
                    <div
                      className="attach-menu"
                      role="menu"
                      aria-label="Add attachment"
                    >
                      <button
                        role="menuitem"
                        onClick={() => {
                          setAttachmentMenu(false);
                          fileInput.current?.click();
                        }}
                      >
                        <FileText size={16} /> Upload files
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => {
                          setAttachmentMenu(false);
                          imageInput.current?.click();
                        }}
                      >
                        <ImagePlus size={16} /> Upload images
                      </button>
                    </div>
                  )}
                </div>
                <button
                  className="voice-button"
                  onClick={toggleVoice}
                  aria-label={
                    voiceActive ? "Stop voice input" : "Start voice input"
                  }
                >
                  {voiceActive ? "Stop mic" : "Voice"}
                </button>
                <span className="enter-hint">Shift + Enter for a new line</span>
                {streaming ? (
                  <button
                    className="send-button stop"
                    onClick={() => abort.current?.abort()}
                  >
                    <span className="stop-square" /> Stop
                  </button>
                ) : (
                  <button
                    className="send-button"
                    disabled={
                      attachments.some((file) => file.status !== "ready") ||
                      (!input.trim() && !attachments.length)
                    }
                    onClick={() => start(input)}
                    aria-label="Send message"
                  >
                    <ArrowUp size={18} />
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="disclaimer">
            Lumen can make mistakes. A little curiosity and verification go a
            long way.
          </div>
        </footer>
      </main>
      <AnimatePresence>
        {libraryOpen && (
          <motion.div
            className="modal-backdrop"
            initial={{
              opacity: 0,
            }}
            animate={{
              opacity: 1,
            }}
            exit={{
              opacity: 0,
            }}
            onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
              if (e.target === e.currentTarget) setLibraryOpen(false);
            }}
          >
            <div className="settings-panel library-panel">
              <div className="settings-head">
                <h2>Lumen Library</h2>
                <button
                  className="icon-button"
                  aria-label="Close library"
                  onClick={() => setLibraryOpen(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <input
                className="library-search"
                aria-label="Search library"
                placeholder="Search saved items"
                value={libraryQuery}
                onChange={(e: ChangeEvent<HTMLInputElement>) =>
                  setLibraryQuery(e.target.value)
                }
              />
              <div className="library-items">
                {searchLibrary(library, libraryQuery).map((item) => (
                  <div className="library-item" key={item.id}>
                    <small>{item.kind}</small>
                    <p>{item.text}</p>
                    <div>
                      <button onClick={() => copy(item.id, item.text)}>
                        Copy
                      </button>
                      {item.kind === "prompt" && (
                        <button
                          onClick={() => {
                            setInput(item.text);
                            setLibraryOpen(false);
                          }}
                        >
                          Use prompt
                        </button>
                      )}
                      <button
                        onClick={() => {
                          fetch("/api/data", {
                            method: "DELETE",
                            headers: {
                              "Content-Type": "application/json",
                            },
                            body: JSON.stringify({
                              type: "bookmark",
                              id: item.id,
                            }),
                          });
                          setLibrary((p) => p.filter((x) => x.id !== item.id));
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
                {library.length === 0 && (
                  <p>
                    No saved items yet. Bookmark a response or save a prompt.
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {settings && (
          <motion.div
            className="modal-backdrop"
            initial={{
              opacity: 0,
            }}
            animate={{
              opacity: 1,
            }}
            exit={{
              opacity: 0,
            }}
            onMouseDown={(e: MouseEvent<HTMLDivElement>) => {
              if (e.target === e.currentTarget) setSettings(false);
            }}
          >
            <motion.div
              className="settings-panel"
              initial={{
                opacity: 0,
                y: 12,
                scale: 0.98,
              }}
              animate={{
                opacity: 1,
                y: 0,
                scale: 1,
              }}
              exit={{
                opacity: 0,
                y: 8,
              }}
            >
              <div className="settings-head">
                <div>
                  <span className="settings-icon">
                    <Settings2 size={17} />
                  </span>
                  <h2>Settings</h2>
                </div>
                <button
                  className="icon-button"
                  onClick={() => setSettings(false)}
                  aria-label="Close settings"
                >
                  <X size={18} />
                </button>
              </div>
              <p className="settings-description">
                Make Lumen feel a little more like yours.
              </p>
              <div className="settings-section">
                <div className="section-title">APPEARANCE</div>
                <h3>Choose your atmosphere</h3>
                <p>Set the tone that feels right for you.</p>
                <div className="theme-options">
                  {[
                    {
                      id: "light",
                      name: "Milky Light",
                      icon: Sun,
                    },
                    {
                      id: "dark",
                      name: "Elegant Dark",
                      icon: Moon,
                    },
                    {
                      id: "system",
                      name: "System Default",
                      icon: Settings2,
                    },
                  ].map((param) => {
                    const { id, name, icon: Icon } = param;
                    return (
                      <button
                        className={`theme-option ${theme === id ? "chosen" : ""}`}
                        onClick={() => applyTheme(id)}
                        key={id}
                      >
                        <span className={`theme-preview ${id}`}>
                          <span />
                          <span />
                          <span />
                        </span>
                        <span className="theme-name">
                          <Icon size={15} />
                          {name}
                        </span>
                        {theme === id && (
                          <Check size={15} className="theme-check" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="settings-section custom-instructions">
                <div className="section-title">ASSISTANT</div>
                <h3>Custom instructions</h3>
                <p>Tell Lumen how you prefer it to respond.</p>
                <textarea
                  aria-label="Custom instructions"
                  maxLength={2000}
                  value={instructions}
                  onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                    setInstructions(e.target.value)
                  }
                  placeholder="For example, keep answers concise and explain new terms."
                />
              </div>
              <div className="settings-section about">
                <div className="section-title">ABOUT LUMEN</div>
                <div className="about-row">
                  <div className="logo small">
                    <span />
                  </div>
                  <div>
                    <b>Lumen AI</b>
                    <small>Illuminate your curiosity.</small>
                  </div>
                  <span className="version">v1.0</span>
                </div>
                <p>Thoughtful assistance, powered by Google Gemini.</p>
              </div>
              <button className="foot-button" onClick={logout}>
                Sign out
              </button>
              <button
                className="done-button"
                onClick={() => setSettings(false)}
              >
                All set <ArrowUp size={15} />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AdminDashboard />
    </div>
  );
}
