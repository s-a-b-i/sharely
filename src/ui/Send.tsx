import {
  Check,
  CloudUpload,
  File as FileIcon,
  FolderUp,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  Send as SendIcon,
  X,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { OutItem } from "../core/engine";
import { formatBytes, formatEta, formatSpeed } from "../core/format";
import type { EngineState, Transfer } from "../core/types";
import { useClient } from "./client";
import { itemsFromDrop, itemsFromInput, textFromDrop } from "./files";
import { DeviceIcon, deviceLabel } from "./bits";
import { SendSheet } from "./SendSheet";
import {
  FOCUS,
  Hint,
  IconButton,
  Panel,
  PrimaryButton,
  ProgressBar,
  TextButton,
} from "./components";

// iPhones and iPads cannot pick folders from a web page.
const IOS =
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
const keyOf = (i: OutItem) =>
  `${i.dir}/${i.file.name}|${i.file.size}|${i.file.lastModified}`;
const ext = (name: string) =>
  (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? "").toUpperCase();
const ACTIVE = ["queued", "offered", "active", "paused"];

/** Square preview: the picture or the video's first frame; the file type for anything else. */
function Preview({
  file,
  name,
  type,
}: {
  file?: File;
  name: string;
  type: string;
}) {
  const kind = type.startsWith("image/")
    ? "image"
    : type.startsWith("video/")
      ? "video"
      : "other";
  const ref = useRef<HTMLImageElement & HTMLVideoElement>(null);
  // The object URL is set on the element directly and freed when the preview goes away.
  useEffect(() => {
    const el = ref.current;
    if (!el || !file || kind === "other") return;
    const u = URL.createObjectURL(file);
    el.src = kind === "video" ? `${u}#t=0.1` : u;
    return () => URL.revokeObjectURL(u);
  }, [file, kind]);
  return (
    <div className="absolute inset-0 grid place-items-center bg-alt text-muted">
      <div className="flex flex-col items-center gap-1">
        <FileIcon size={22} strokeWidth={1.6} />
        {ext(name) && (
          <span className="text-[10px] font-semibold tracking-wide text-muted">
            {ext(name)}
          </span>
        )}
      </div>
      {/* If the browser cannot show it, hide the preview and keep the file-type icon underneath. */}
      {file && kind === "image" && (
        <img
          ref={ref}
          alt=""
          onError={(e) => (e.currentTarget.style.display = "none")}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {file && kind === "video" && (
        <video
          ref={ref}
          muted
          playsInline
          preload="metadata"
          onError={(e) => (e.currentTarget.style.display = "none")}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
    </div>
  );
}

function Tile({
  file,
  name,
  size,
  type,
  progress,
  state,
  onRemove,
}: {
  file?: File;
  name: string;
  size: number;
  type: string;
  progress?: number;
  state?: "next" | "moving" | "done" | "stopped";
  onRemove?: () => void;
}) {
  return (
    <li className="min-w-0">
      <div className="card3d relative aspect-square overflow-hidden !rounded-[18px]">
        <Preview file={file} name={name} type={type} />
        {state === "done" && (
          <span
            className="absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-emerald-500 text-white"
            aria-label="Sent"
          >
            <Check size={14} strokeWidth={3} />
          </span>
        )}
        {state === "next" && (
          <span className="absolute inset-0 bg-surface/40" aria-hidden="true" />
        )}
        {onRemove && (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            onClick={onRemove}
            className={`absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80 ${FOCUS}`}
          >
            <X size={14} strokeWidth={2.5} />
          </button>
        )}
        {state === "moving" && progress !== undefined && (
          <div className="absolute inset-x-0 bottom-0 bg-surface/90 p-1.5">
            <ProgressBar value={progress} />
          </div>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs font-medium text-fg" title={name}>
        {name}
      </div>
      <div className="text-[11px] text-muted">
        {state === "moving" && progress !== undefined
          ? `${Math.floor(progress * 100)}% of ${formatBytes(size)}`
          : state === "next"
            ? `Up next, ${formatBytes(size)}`
            : state === "stopped"
              ? "Not sent"
              : formatBytes(size)}
      </div>
    </li>
  );
}

// Tiles of about 100px or more, as many as fit the column (it is narrow beside Devices, wide on a phone).
const GRID =
  "grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-x-3 gap-y-4";

/** One outgoing transfer: a summary line and a tile per file. */
function Outgoing({ t, files }: { t: Transfer; files?: OutItem[] }) {
  const client = useClient();
  const finished = !ACTIVE.includes(t.status);
  const n = t.fileCount ?? t.files.length;
  const head =
    t.status === "done"
      ? `Sent ${n} file${n === 1 ? "" : "s"} to ${t.peerName}`
      : t.status === "active"
        ? `Sending to ${t.peerName}`
        : t.status === "queued"
          ? `Waiting for ${t.peerName} to come online`
          : t.status === "offered"
            ? `Waiting for ${t.peerName} to accept`
            : t.status === "paused"
              ? "Paused until the connection is back"
              : t.error || "Not sent";
  return (
    <div className="card3d p-4">
      <div className="flex items-center gap-3">
        {finished ? (
          t.status === "done" ? (
            <Check
              size={18}
              strokeWidth={2.5}
              className="shrink-0 text-emerald-600 dark:text-emerald-400"
            />
          ) : (
            <X
              size={18}
              strokeWidth={2.5}
              className="shrink-0 text-red-600 dark:text-red-400"
            />
          )
        ) : (
          <Loader2
            size={18}
            strokeWidth={2.2}
            className="shrink-0 animate-spin text-primary"
          />
        )}
        <div className="min-w-0 flex-1">
          <div
            className={`truncate text-sm font-semibold ${t.status === "failed" ? "text-red-600 dark:text-red-400" : "text-fg"}`}
          >
            {head}
          </div>
          {(t.status === "active" || t.status === "paused") && (
            <div className="truncate text-xs text-muted">
              {formatBytes(t.done)} of {formatBytes(t.total)}
              {t.speed > 0 && `, ${formatSpeed(t.speed)}`}
              {t.speed > 0 &&
                formatEta(t.total - t.done, t.speed) &&
                `, ${formatEta(t.total - t.done, t.speed)}`}
            </div>
          )}
        </div>
        {!finished && (
          <IconButton
            label="Cancel"
            className="h-9 w-9"
            onClick={() => void client.call("cancel", t.id)}
          >
            <X size={15} strokeWidth={2} />
          </IconButton>
        )}
      </div>
      {!finished && (
        <ProgressBar
          className="mt-3"
          value={
            t.status === "active" || t.status === "paused"
              ? t.total
                ? t.done / t.total
                : 0
              : -1
          }
          tone={t.status === "paused" ? "muted" : "violet"}
        />
      )}
      <ul className={`mt-4 ${GRID}`}>
        {t.files.map((f, i) => {
          const done = t.status === "done" || (f.size > 0 && f.done >= f.size);
          const state = done
            ? "done"
            : finished
              ? "stopped"
              : f.done > 0
                ? "moving"
                : "next";
          return (
            <Tile
              key={i}
              file={files?.[i]?.file}
              name={f.name}
              size={f.size}
              type={f.mime}
              state={state}
              progress={f.size ? f.done / f.size : 0}
            />
          );
        })}
      </ul>
      {n > t.files.length && (
        <Hint className="mt-3 text-xs">
          and {n - t.files.length} more files
        </Hint>
      )}
    </div>
  );
}

/** The other ways to add something, under the big add button. */
const CHOICES = [
  { kind: "media", label: "Photos and videos", Icon: ImageIcon },
  { kind: "folder", label: "Folder", Icon: FolderUp },
] as const;

/** A numbered step circle, as on the home page. */
export function Step({ n }: { n: number }) {
  return (
    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-white">
      {n}
    </span>
  );
}

export function SendPanel({
  state,
  initialTo,
  initialFiles,
  className = "",
  scroll = false,
  onAddDevice,
}: {
  state: EngineState;
  initialTo?: string;
  initialFiles?: OutItem[];
  className?: string;
  scroll?: boolean;
  onAddDevice?: () => void;
}) {
  const client = useClient();
  const targets = state.devices.filter((d) => d.paired || d.online);
  const [to, setTo] = useState<string>(initialTo ?? "");
  const [text, setText] = useState("");
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  // Files picked on the home page arrive here already listed.
  const [staged, setStaged] = useState<OutItem[]>(() => initialFiles ?? []);
  const [picking, setPicking] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<Record<string, OutItem[]>>({});
  // Text and links added before any device is connected; sent with the files once one is.
  const [held, setHeld] = useState<string[]>([]);
  // Set when content is added while there is no device to send to: the first device that comes online gets it.
  // Files handed over from the home page count only when there was no device to send them to yet.
  const armed = useRef(
    !!initialFiles?.length && !state.devices.some((d) => d.paired || d.online),
  );
  const fileRef = useRef<HTMLInputElement>(null);
  const dirRef = useRef<HTMLInputElement>(null);
  const mediaRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const pickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Default target: the first online device, else the first saved one.
  const target =
    targets.find((d) => d.code === to) ??
    targets.find((d) => d.online) ??
    targets[0];
  const total = staged.reduce((a, i) => a + i.file.size, 0);
  // Every outgoing file transfer still moving, plus the finished ones sent from here (until hidden).
  const outgoing = state.transfers.filter(
    (t) =>
      t.direction === "out" &&
      t.kind === "files" &&
      (ACTIVE.includes(t.status) || t.id in sent),
  );
  const allFinished = outgoing.every((t) => !ACTIVE.includes(t.status));

  /** Adds picked or dropped files; the same file is never added twice. */
  const stage = (items: OutItem[]) => {
    setPicking(false);
    if (!items.length) return;
    setNote("");
    if (!target) armed.current = true;
    setStaged((prev) => {
      const seen = new Set(prev.map(keyOf));
      return [
        ...prev,
        ...items.filter((i) => !seen.has(keyOf(i)) && seen.add(keyOf(i))),
      ];
    });
  };

  // The picker gives no signal while an iPhone prepares videos; show that we are waiting for them.
  const openPicker = (input: HTMLInputElement | null) => {
    if (!input) return;
    setPicking(true);
    if (pickTimer.current) clearTimeout(pickTimer.current);
    pickTimer.current = setTimeout(() => setPicking(false), 10 * 60 * 1000);
    input.click();
  };
  // What was picked shows up in the drop area, which may be scrolled away.
  const pickFromSheet = (input: HTMLInputElement | null) => {
    openPicker(input);
    dropRef.current?.scrollIntoView({ block: "center" });
  };
  useEffect(() => {
    const inputs = [fileRef.current, dirRef.current, mediaRef.current];
    const cancel = () => setPicking(false);
    for (const i of inputs) i?.addEventListener("cancel", cancel);
    return () => {
      for (const i of inputs) i?.removeEventListener("cancel", cancel);
      if (pickTimer.current) clearTimeout(pickTimer.current);
    };
  }, []);

  const choose = (kind: (typeof CHOICES)[number]["kind"]) => {
    openPicker(kind === "media" ? mediaRef.current : dirRef.current);
  };

  const sendStaged = async () => {
    if (!target || !staged.length || sending) return;
    setSending(true);
    try {
      const items = staged;
      const id = await client.sendFiles(target.code, items);
      setSent((s) => ({ [id]: items, ...s }));
      setStaged([]);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };
  const sendText = async () => {
    const t = text.trim();
    if (!t) return;
    // No device yet: keep it with the files; it goes when a device connects.
    if (!target) {
      setHeld((h) => (h.includes(t) ? h : [...h, t]));
      armed.current = true;
      setText("");
      return;
    }
    await client.call("sendText", target.code, text);
    setText("");
    setNote(`Sent to ${deviceLabel(target)}.`);
  };

  // The first device to come online after content was added gets everything that is waiting.
  useEffect(() => {
    if (!armed.current || !target?.online || !target.paired) return;
    armed.current = false;
    const code = target.code;
    const name = deviceLabel(target);
    void (async () => {
      try {
        for (const t of held) await client.call("sendText", code, t);
        setHeld([]);
        if (staged.length) await sendStaged();
        else if (held.length) setNote(`Sent to ${name}.`);
      } catch (e) {
        setNote(e instanceof Error ? e.message : String(e));
      }
    })();
    // Runs when the device appears or comes online; the content it sends is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.code, target?.online, target?.paired]);

  const devicePicker =
    targets.length > 0 ? (
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Send to" className="contents">
          {targets.map((d) => {
            const on = d.code === target?.code;
            return (
              <button
                key={d.code}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setTo(d.code)}
                className={`relative flex h-10 items-center gap-2 rounded-[10px] px-3.5 text-sm font-medium transition-[background-color,border-color,transform] duration-150 active:scale-[0.97] ${FOCUS} ${on ? "border border-transparent text-white" : "border border-line bg-surface text-fg hover:border-line-strong hover:bg-alt"}`}
              >
                {on && (
                  <motion.span
                    layoutId="send-to"
                    className="absolute inset-0 rounded-[10px] bg-primary"
                    transition={{ type: "spring", stiffness: 520, damping: 40 }}
                    aria-hidden="true"
                  />
                )}
                <span className="relative">
                  <DeviceIcon platform={d.platform} size={16} />
                </span>
                <span className="relative">{deviceLabel(d)}</span>
                <span
                  className={`relative h-2 w-2 rounded-full ${d.online ? "bg-emerald-400" : on ? "bg-white/50" : "bg-line-strong"}`}
                  title={d.online ? "Online" : "Offline"}
                  aria-label={d.online ? "Online" : "Offline"}
                />
              </button>
            );
          })}
        </div>
        {onAddDevice && (
          <button
            type="button"
            onClick={onAddDevice}
            aria-label="Add a device"
            className={`grid h-10 w-10 place-items-center rounded-[10px] border border-dashed border-line-strong text-muted transition-colors hover:border-primary hover:text-primary ${FOCUS}`}
          >
            <Plus size={16} strokeWidth={2} />
          </button>
        )}
      </div>
    ) : undefined;

  const footer = (
    <>
      <form
        className="flex items-stretch gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void sendText();
        }}
      >
        <label className="field flex min-h-[48px] flex-1 items-center gap-2.5 !px-4">
          <Link2
            size={18}
            strokeWidth={2}
            className="shrink-0 text-muted"
            aria-hidden="true"
          />
          <textarea
            ref={textRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey))
                void sendText();
            }}
            rows={1}
            placeholder="Paste a link or text"
            aria-label="Text or link to send"
            className="max-h-40 min-h-[24px] flex-1 resize-none bg-transparent py-3 text-base text-fg outline-none placeholder:text-muted"
          />
        </label>
        <button
          type="submit"
          disabled={!text.trim()}
          className={`btn btn-primary !h-auto min-h-[48px] ${FOCUS}`}
        >
          {target ? (
            <SendIcon size={16} strokeWidth={2} />
          ) : (
            <Plus size={16} strokeWidth={2} />
          )}{" "}
          {target ? "Send" : "Add"}
        </button>
      </form>
      {note && <Hint className="mt-2 text-xs">{note}</Hint>}
    </>
  );

  return (
    <Panel
      title={
        target ? (
          "Send"
        ) : (
          <span className="flex items-center gap-2.5">
            <Step n={1} /> Add what to send
          </span>
        )
      }
      action={devicePicker}
      className={className}
      scroll={scroll}
      footer={footer}
    >
      <div
        ref={dropRef}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const dt = e.dataTransfer;
          if (dt.files.length) void itemsFromDrop(dt).then(stage);
          else {
            const t = textFromDrop(dt);
            if (t) setText(t);
          }
        }}
        className={`rounded-2xl border-[1.5px] border-dashed transition-[background-color,border-color] duration-200 ${over ? "border-primary bg-primary-soft" : "border-line-strong bg-[radial-gradient(ellipse_at_50%_40%,var(--surface),transparent_70%)] bg-alt/60"} ${staged.length || held.length ? "p-4 sm:p-5" : "flex min-h-[300px] flex-1 flex-col items-center justify-center px-5 py-10 text-center"}`}
      >
        {picking && !staged.length ? (
          <div className="flex flex-col items-center" role="status">
            <Loader2
              size={30}
              strokeWidth={2}
              className="animate-spin text-primary"
            />
            <div className="mt-3 text-base font-semibold text-fg">
              Waiting for your files
            </div>
            <Hint className="mt-1 max-w-sm text-sm">
              {IOS
                ? "iOS is preparing the videos you picked. Long or iCloud videos can take minutes; they appear here as soon as iOS hands them over."
                : "Choose files in the window that opened."}
            </Hint>
          </div>
        ) : staged.length || held.length ? (
          <>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm font-semibold text-fg">
                {[
                  staged.length &&
                    `${staged.length} file${staged.length === 1 ? "" : "s"}, ${formatBytes(total)}`,
                  held.length &&
                    `${held.length} text${held.length === 1 ? "" : "s"}`,
                ]
                  .filter(Boolean)
                  .join(" and ")}
              </div>
              <div className="flex items-center gap-5">
                <TextButton
                  className="inline-flex items-center gap-1"
                  onClick={() => openPicker(fileRef.current)}
                >
                  <Plus size={15} strokeWidth={2.2} /> Add more
                </TextButton>
                <TextButton
                  className="text-muted"
                  onClick={() => {
                    setStaged([]);
                    setHeld([]);
                    armed.current = false;
                  }}
                >
                  Clear
                </TextButton>
              </div>
            </div>
            {held.length > 0 && (
              <ul className="mb-4 space-y-2">
                {held.map((t) => (
                  <li
                    key={t}
                    className="flex items-center gap-3 rounded-xl border border-line bg-surface py-2.5 pl-3.5 pr-2 text-sm text-fg"
                  >
                    <Link2
                      size={16}
                      strokeWidth={2}
                      className="shrink-0 text-muted"
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">{t}</span>
                    <IconButton
                      label="Remove text"
                      className="!h-8 !w-8"
                      onClick={() => setHeld((h) => h.filter((x) => x !== t))}
                    >
                      <X size={15} strokeWidth={2} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            {staged.length > 0 && (
              <ul className={GRID}>
                {staged.map((it) => (
                  <Tile
                    key={keyOf(it)}
                    file={it.file}
                    name={it.dir ? `${it.dir}/${it.file.name}` : it.file.name}
                    size={it.file.size}
                    type={it.file.type}
                    onRemove={() =>
                      setStaged((s) => s.filter((x) => keyOf(x) !== keyOf(it)))
                    }
                  />
                ))}
                {picking && (
                  <li className="min-w-0" role="status">
                    <div className="grid aspect-square place-items-center rounded-xl border border-dashed border-line-strong text-primary">
                      <Loader2 size={20} className="animate-spin" />
                    </div>
                    <div className="mt-1.5 text-xs text-muted">
                      Waiting for more
                    </div>
                  </li>
                )}
              </ul>
            )}
            {target ? (
              staged.length > 0 && (
                <PrimaryButton
                  className="mt-5"
                  disabled={sending}
                  onClick={() => void sendStaged()}
                >
                  {sending ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <SendIcon size={16} strokeWidth={2} />
                  )}
                  Send {staged.length} file{staged.length === 1 ? "" : "s"} to{" "}
                  {deviceLabel(target)}
                </PrimaryButton>
              )
            ) : (
              <div
                className="mt-5 flex items-center gap-3 rounded-xl bg-primary-soft px-4 py-3 text-sm text-fg"
                role="status"
              >
                <Loader2
                  size={16}
                  strokeWidth={2}
                  className="shrink-0 animate-spin text-primary motion-reduce:animate-none"
                  aria-hidden="true"
                />
                <span>Connect a device to send.</span>
              </div>
            )}
            {target && !target.online && (
              <Hint className="mt-2 text-xs">
                {deviceLabel(target)} is offline. The files go as soon as it is
                back, while this page stays open.
              </Hint>
            )}
          </>
        ) : (
          <>
            {/* The big round button picks files; the drop target is the whole area. */}
            <motion.button
              type="button"
              onClick={() => openPicker(fileRef.current)}
              aria-label="Add files"
              animate={over ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 26 }}
              className={`relative grid h-[76px] w-[76px] place-items-center rounded-full bg-primary text-white shadow-[0_14px_30px_-10px_rgb(108_76_245/0.65)] ${FOCUS}`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-[-10px] rounded-full border border-primary/15"
              />
              <span
                aria-hidden="true"
                className="absolute inset-[-22px] rounded-full border border-primary/[0.07]"
              />
              <CloudUpload size={30} strokeWidth={1.9} />
            </motion.button>
            <div className="mt-8 text-[1.35rem] font-semibold tracking-[-0.03em] text-fg">
              {over ? "Drop to add" : "Add files"}
            </div>
            <p className="mt-1 text-[15px] text-muted">
              {IOS
                ? "Photos, videos or anything in Files"
                : "or drop them anywhere here"}
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-2">
              {CHOICES.filter((c) => !(IOS && c.kind === "folder")).map(
                ({ kind, label, Icon }) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => choose(kind)}
                    className={`inline-flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium text-fg transition-[border-color,color,transform] duration-150 hover:border-primary/40 hover:text-primary active:scale-[0.97] ${FOCUS}`}
                  >
                    <Icon
                      size={16}
                      strokeWidth={2}
                      className="text-muted"
                      aria-hidden="true"
                    />{" "}
                    {label}
                  </button>
                ),
              )}
            </div>
            <p className="mt-6 text-xs text-muted">Any type, any size</p>
          </>
        )}
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            stage(itemsFromInput(e.target.files));
            e.target.value = "";
          }}
        />
        <input
          ref={mediaRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            stage(itemsFromInput(e.target.files));
            e.target.value = "";
          }}
        />
        <input
          ref={dirRef}
          type="file"
          hidden
          webkitdirectory=""
          onChange={(e) => {
            stage(itemsFromInput(e.target.files));
            e.target.value = "";
          }}
        />
      </div>

      {IOS && !staged.length && !picking && (
        <div className="mt-4 rounded-xl bg-alt p-4 text-sm leading-relaxed text-muted">
          <span className="font-semibold text-fg">
            Sending videos from an iPhone.
          </span>{" "}
          When you pick from Photos, iOS prepares every video before DropKiwi
          receives it, which can take a few minutes for long or iCloud videos.
          For the fastest start and the original quality, save the videos to the
          Files app, then tap Choose files and pick Choose File (or Browse).
        </div>
      )}

      {outgoing.length > 0 && (
        <div className="mt-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-fg">
              {allFinished ? "Finished" : "Sending now"}
            </h3>
            {allFinished && (
              <TextButton className="text-muted" onClick={() => setSent({})}>
                Hide
              </TextButton>
            )}
          </div>
          {outgoing.map((t) => (
            <Outgoing key={t.id} t={t} files={sent[t.id]} />
          ))}
        </div>
      )}

      {
        <SendSheet
          devices={devicePicker}
          onMedia={() => pickFromSheet(mediaRef.current)}
          onFiles={() => pickFromSheet(fileRef.current)}
          onFolder={IOS ? undefined : () => pickFromSheet(dirRef.current)}
          onText={() => textRef.current?.focus()}
        />
      }
    </Panel>
  );
}
