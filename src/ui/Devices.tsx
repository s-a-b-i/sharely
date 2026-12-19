import {
  Check,
  ChevronRight,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  ScanLine,
  Share2,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import {
  formatCode,
  inviteLink,
  keyOf,
  normalizeCode,
  qrText,
} from "../core/codes";
import { DEFAULT_SITE } from "../core/site";
import { platformName, timeAgo } from "../core/format";
import type { Device, EngineState } from "../core/types";
import { useClient } from "./client";
import { CopyButton, copyText, DeviceIcon, deviceLabel, Qr } from "./bits";
import {
  Button,
  FOCUS,
  Hint,
  IconButton,
  Panel,
  Status,
  Switch,
  TextButton,
  TextInput,
} from "./components";
import { NetworkSettings } from "./SettingsPanel";
import { Sheet } from "./Sheet";
import { useDialog } from "./Dialog";
import { canScan, Scanner } from "./Scanner";

/** The website's address, as far as this device knows it. */
function siteFor(state: EngineState): string {
  // A website address from Settings wins. Otherwise the website points at itself, and the extension at the DropKiwi site.
  return (
    state.settings.webUrl ||
    (state.host === "web"
      ? location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "")
      : DEFAULT_SITE)
  );
}

function MeStatus({ state }: { state: EngineState }) {
  if (state.me.status === "online") return <Status tone="ok">Online</Status>;
  return (
    <Status tone={state.me.status === "starting" ? "muted" : "bad"}>
      {state.me.status === "starting" ? "Connecting…" : "Not connected"}
    </Status>
  );
}

export function AddDevice({
  onAdded,
  autoFocus = false,
}: {
  onAdded?: (d: Device) => void;
  autoFocus?: boolean;
}) {
  const client = useClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const submit = async (input = code) => {
    setError("");
    if (!normalizeCode(input))
      return setError("A code has 8 letters and numbers, like K7QM-2XPA.");
    try {
      const d = await client.call("addDevice", input, undefined, keyOf(input));
      setCode("");
      onAdded?.(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="flex gap-2">
        <TextInput
          autoFocus={autoFocus}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="For example K7QM-2XPA"
          aria-label="Device code"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          className="font-mono uppercase placeholder:font-display placeholder:normal-case"
          maxLength={200}
        />
        <Button tone="violet" type="submit" className="!h-11 shrink-0 !px-5">
          Add
        </Button>
      </div>
      {canScan() && (
        <Button
          type="button"
          className="mt-3 w-full"
          onClick={() => setScanning(true)}
        >
          <ScanLine size={17} strokeWidth={2} /> Scan a QR code
        </Button>
      )}
      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onFound={(text) => {
            setScanning(false);
            void submit(text);
          }}
        />
      )}
      {error && (
        <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{error}</p>
      )}
    </form>
  );
}

function CodeBlock({
  state,
  qrOpen = false,
}: {
  state: EngineState;
  qrOpen?: boolean;
}) {
  const dialog = useDialog();
  const link = inviteLink(siteFor(state), state.me.code);
  const qr = qrText(siteFor(state), state.me.code, state.me.key ?? "");
  const code = formatCode(state.me.code);
  const showQr = () =>
    void dialog.show({
      title: "Scan to connect",
      message: link
        ? "Point a phone camera at this code. It opens DropKiwi there and connects to this device."
        : "Scan it from DropKiwi on the other device.",
      body: (
        <div className="flex flex-col items-center gap-4 py-2">
          <Qr text={qr} size={220} />
          <div className="font-mono text-2xl font-semibold tracking-[0.16em] text-fg">
            {code}
          </div>
        </div>
      ),
    });
  return (
    <div>
      <div className="flex items-center gap-2">
        <div
          className="field flex h-12 min-w-0 flex-1 select-all items-center justify-center overflow-hidden whitespace-nowrap !bg-alt !px-2 font-mono text-[clamp(1rem,1.6vw,1.3rem)] font-semibold tracking-[0.1em]"
          aria-label="Your device code"
        >
          {code}
        </div>
        <CopyButton
          text={link ?? code}
          label={link ? "Copy invite link" : "Copy code"}
          className="!h-12 !w-12"
        />
        <IconButton
          label="Show QR code"
          className="!h-12 !w-12"
          onClick={showQr}
        >
          <QrCode size={18} strokeWidth={2} />
        </IconButton>
      </div>
      {qrOpen && (
        <div className="mt-4 flex items-center gap-4">
          <Qr text={qr} size={128} />
          <Hint className="text-xs">
            {link
              ? "Point a phone camera at this to open DropKiwi there and connect to this device."
              : "Scan it from DropKiwi on the other device."}
          </Hint>
        </div>
      )}
    </div>
  );
}

/** Devices on the same network that are not in your list: one tap sends them a connect request. */
export function NearbyList({
  state,
  compact = false,
}: {
  state: EngineState;
  compact?: boolean;
}) {
  const client = useClient();
  const [asked, setAsked] = useState<string[]>([]);
  if (!state.settings.discoverable || !state.nearby.length) return null;
  return (
    <div className={compact ? "" : "border-b border-line pb-5"}>
      <div className="mb-1 text-[15px] font-bold text-fg">
        Nearby on your network
      </div>
      <ul className="mt-2 space-y-3">
        {state.nearby.map((d) => (
          <li
            key={d.code}
            className="card3d flex items-center gap-3 py-3 pl-4 pr-3"
          >
            <span className="shrink-0 text-muted">
              <DeviceIcon platform={d.platform} size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-bold text-fg">
                {d.name}
              </div>
              <div className="truncate text-[13px] text-muted">
                {d.platform || formatCode(d.code)}
              </div>
            </div>
            <Button
              tone="violet"
              disabled={asked.includes(d.code)}
              onClick={() => {
                setAsked((a) => [...a, d.code]);
                void client.call("addDevice", d.code, d.name);
              }}
            >
              {asked.includes(d.code) ? "Asked" : "Connect"}
            </Button>
          </li>
        ))}
      </ul>
      <Hint className="mt-3 text-xs">
        The other device gets a request to accept. Nothing is sent before that.
      </Hint>
    </div>
  );
}

/** Header pill with this device's code: one tap opens the QR code and the copy actions in a pop-up. */
export function MyCodeButton({ state }: { state: EngineState }) {
  const dialog = useDialog();
  const code = formatCode(state.me.code);
  const status = {
    online: "Online",
    starting: "Connecting",
    offline: "Offline",
    error: "Not connected",
  }[state.me.status];
  const dot =
    state.me.status === "online"
      ? "bg-emerald-500"
      : state.me.status === "starting"
        ? "bg-amber-400"
        : "bg-red-500";
  return (
    <button
      type="button"
      onClick={() =>
        void dialog.show({
          title: "This device",
          message:
            "Scan with a phone camera, or type the code on your other device.",
          body: <ShareCode state={state} />,
        })
      }
      className="hidden h-9 items-center gap-2 rounded-[9px] border border-line bg-surface pl-3 pr-3.5 text-sm transition-colors hover:border-line-strong hover:bg-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:inline-flex"
      aria-label={`This device's code ${code}, ${status}. Show QR code`}
      title={state.me.error || status}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      <span className="text-muted">Your code</span>
      <span className="font-mono font-medium tracking-[0.08em] text-fg">
        {code}
      </span>
    </button>
  );
}

/** Big QR, the code, and copy: the body of the "This device" pop-up and the first-run card. */
function ShareCode({
  state,
  size = 208,
}: {
  state: EngineState;
  size?: number;
}) {
  const link = inviteLink(siteFor(state), state.me.code);
  const qr = qrText(siteFor(state), state.me.code, state.me.key ?? "");
  const code = formatCode(state.me.code);
  return (
    <div className="flex flex-col items-center gap-4">
      <Qr text={qr} size={size} />
      <div className="flex w-full max-w-[300px] items-center gap-2">
        <div
          className="field flex h-11 min-w-0 flex-1 select-all items-center justify-center !bg-alt font-mono text-lg font-medium tracking-[0.14em]"
          aria-label="Your device code"
        >
          {code}
        </div>
        <CopyButton
          text={link ?? code}
          label={link ? "Copy invite link" : "Copy code"}
          className="!h-11 !w-11"
        />
      </div>
    </div>
  );
}

/**
 * The few things about this device people actually change, kept where they connect instead of in a settings page:
 * its name, whether nearby devices can find it, a way back online when the connection drops, and (folded away)
 * the server options for people who run their own.
 */
export function DeviceControls({
  state,
  withName = true,
}: {
  state: EngineState;
  withName?: boolean;
}) {
  const client = useClient();
  const s = state.settings;
  const [advanced, setAdvanced] = useState(false);
  const update = (patch: Partial<typeof s>) =>
    void client.call("updateSettings", patch);
  const down = state.me.status === "offline" || state.me.status === "error";

  return (
    <div className="divide-y divide-line">
      {withName && <DeviceName state={state} className="pb-3.5" />}

      <div
        className={`flex items-center gap-4 ${withName ? "py-3.5" : "pb-3.5"}`}
      >
        <div className="min-w-0 flex-1 text-[15px] font-semibold text-fg">
          Let nearby devices find this one
        </div>
        <Switch
          label="Let nearby devices find this one"
          checked={s.discoverable}
          onChange={(discoverable) => update({ discoverable })}
        />
      </div>

      {down && (
        <div className="flex items-center gap-4 py-3.5" role="status">
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-semibold text-fg">
              Not connected
            </div>
            <div className="mt-0.5 truncate text-[13px] text-muted">
              {state.me.error ||
                "Other devices cannot reach this one right now."}
            </div>
          </div>
          <Button onClick={() => void client.call("reconnect")}>
            <RefreshCw size={15} strokeWidth={2} /> Reconnect
          </Button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setAdvanced(true)}
        className={`group -mx-2 mt-1 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left transition-colors hover:bg-alt ${FOCUS}`}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-fg">
            Advanced
          </span>
          <span className="block text-[13px] text-muted">
            Your own connection server
          </span>
        </span>
        <ChevronRight
          size={18}
          strokeWidth={2}
          className="shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>
      <Sheet
        open={advanced}
        onClose={() => setAdvanced(false)}
        title="Advanced"
        subtitle="Only needed if you run your own servers"
      >
        <NetworkSettings state={state} />
      </Sheet>
    </div>
  );
}

/** This device's name as others see it, with an inline pencil edit. */
export function DeviceName({
  state,
  className = "",
}: {
  state: EngineState;
  className?: string;
}) {
  const client = useClient();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  const save = () => {
    const name = draft.trim();
    if (name && name !== state.me.name)
      void client.call("updateSettings", { deviceName: name.slice(0, 60) });
    setRenaming(false);
  };
  return (
    <div className={className}>
      <div className="text-[13px] text-muted">Name on other devices</div>
      {renaming ? (
        <form
          className="mt-1.5 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <TextInput
            autoFocus
            value={draft}
            maxLength={60}
            aria-label="Name on other devices"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setRenaming(false)}
            className="!h-10"
          />
          <IconButton label="Save name" type="submit" className="!h-10 !w-10">
            <Check size={16} strokeWidth={2.2} />
          </IconButton>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(state.me.name);
            setRenaming(true);
          }}
          aria-label={`Name on other devices: ${state.me.name}. Edit`}
          className={`group mt-0.5 flex max-w-full items-center gap-2 rounded-md text-left ${FOCUS}`}
        >
          <span className="truncate text-[15px] font-semibold text-fg">
            {state.me.name}
          </span>
          <Pencil
            size={14}
            strokeWidth={2}
            className="shrink-0 text-muted transition-colors group-hover:text-primary"
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}

/**
 * Shares a link that opens DropKiwi on the other device and asks to connect to this one. Phones use the system
 * share sheet; computers copy it. It carries no one-time key, so a forwarded link still needs your OK.
 */
export function ShareLinkButton({ state }: { state: EngineState }) {
  const link = inviteLink(siteFor(state), state.me.code);
  const [copied, setCopied] = useState(false);
  if (!link) return null;
  const share = async () => {
    const data = {
      title: "Connect on DropKiwi",
      text: `Open this to connect to ${state.me.name} on DropKiwi.`,
      url: link,
    };
    // The system share sheet is natural on phones; on a computer a copied link is quicker and more predictable.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (
      touch &&
      navigator.share &&
      (!navigator.canShare || navigator.canShare(data))
    ) {
      try {
        await navigator.share(data);
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return; // closed the share sheet
      }
    }
    await copyText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <button
      type="button"
      onClick={() => void share()}
      aria-label={copied ? "Link copied" : "Share a link to connect"}
      className={`inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[13px] font-medium text-fg transition-[border-color,color,transform] duration-150 hover:border-primary/40 hover:text-primary active:scale-[0.97] ${FOCUS}`}
    >
      {copied ? (
        <Check
          size={14}
          strokeWidth={2.4}
          className="text-emerald-500"
          aria-hidden="true"
        />
      ) : (
        <Share2 size={14} strokeWidth={2} aria-hidden="true" />
      )}
      <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
    </button>
  );
}

/**
 * Step 2 of sending before anything is paired: every way to connect, stacked for a side column.
 * Nearby devices first (one tap), then this device's QR and code, then typing the other device's code.
 */
export function ConnectPanel({
  state,
  className = "",
}: {
  state: EngineState;
  className?: string;
}) {
  return (
    <section className={`panel flex min-w-0 flex-col p-5 sm:p-6 ${className}`}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-white">
          2
        </span>
        <h2 className="whitespace-nowrap text-[1.125rem] font-semibold leading-tight tracking-[-0.02em] text-fg">
          Connect a device
        </h2>
        <span className="ml-auto flex items-center gap-2.5 whitespace-nowrap">
          <MeStatus state={state} />
          <ShareLinkButton state={state} />
        </span>
      </div>

      {state.nearby.length > 0 && state.settings.discoverable && (
        <div className="mt-5 rounded-2xl bg-primary-soft p-4">
          <NearbyList state={state} compact />
        </div>
      )}

      <DeviceName state={state} className="mt-5" />

      <div className="mt-4 flex flex-col items-center rounded-2xl bg-alt/70 px-4 py-5 text-center">
        <div className="mb-3 text-[15px] font-semibold text-fg">
          Scan with the other device
        </div>
        <ShareCode state={state} size={148} />
      </div>

      <div className="mt-5">
        <div className="mb-3 text-[15px] font-semibold text-fg">
          Or type the other device's code
        </div>
        <AddDevice />
      </div>

      <div className="mt-5 border-t border-line pt-3">
        <DeviceControls state={state} withName={false} />
      </div>
    </section>
  );
}

/** Devices that added you but you have not added back. */
export function PairRequests({ state }: { state: EngineState }) {
  const client = useClient();
  const list = state.devices.filter((d) => !d.paired && d.online);
  if (!list.length) return null;
  return (
    <>
      {list.map((d) => (
        <Panel key={d.code} tone="attention" className="!p-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-muted">
              <DeviceIcon platform={d.platform} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-fg">
                {d.name} wants to connect
              </div>
              <div className="truncate text-xs text-muted">
                {d.platform || formatCode(d.code)}
              </div>
            </div>
            <TextButton
              className="text-muted"
              onClick={() => void client.call("removeDevice", d.code)}
            >
              Ignore
            </TextButton>
            <Button
              tone="violet"
              onClick={() => void client.call("addDevice", d.code, d.name)}
            >
              Add
            </Button>
          </div>
        </Panel>
      ))}
    </>
  );
}

function DeviceRow({ d }: { d: Device }) {
  const client = useClient();
  const dialog = useDialog();
  return (
    <li className="card3d flex items-center gap-3.5 py-3 pl-4 pr-3">
      <span className="shrink-0 text-muted">
        <DeviceIcon platform={d.platform} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-base font-bold text-fg">
          {deviceLabel(d)}
        </div>
        <div className="flex min-w-0 items-center gap-2 [&>span:first-child]:shrink-0">
          {d.online ? (
            <Status tone="ok">
              {d.pairedBack ? "Online" : "Online, not added you yet"}
            </Status>
          ) : (
            <Status tone="muted">
              {d.lastSeen ? `Seen ${timeAgo(d.lastSeen)}` : "Not seen yet"}
            </Status>
          )}
          {d.platform && (
            <span className="min-w-0 truncate text-[13.5px] text-muted">
              {d.platform}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <IconButton
          label={`Rename ${deviceLabel(d)}`}
          onClick={() =>
            void dialog
              .prompt({
                title: "Rename device",
                label: "Name",
                value: deviceLabel(d),
                maxLength: 60,
                confirmLabel: "Save",
                message: "Only you see this name.",
              })
              .then((name) => {
                if (name !== null)
                  void client.call("renameDevice", d.code, name);
              })
          }
        >
          <Pencil size={15} strokeWidth={2} />
        </IconButton>
        <IconButton
          label={`Remove ${deviceLabel(d)}`}
          onClick={() =>
            void dialog
              .confirm({
                title: `Remove ${deviceLabel(d)}?`,
                message:
                  "It disappears from your list. You can add it again later with its code or from Nearby.",
                confirmLabel: "Remove",
                danger: true,
              })
              .then((yes) => {
                if (yes) void client.call("removeDevice", d.code);
              })
          }
        >
          <Trash2 size={15} strokeWidth={2} />
        </IconButton>
      </div>
    </li>
  );
}

/** Saved devices, nearby devices and "Add a device". */
function DeviceListBody({ state }: { state: EngineState }) {
  const [adding, setAdding] = useState(false);
  const paired = state.devices.filter((d) => d.paired);
  return (
    <>
      <ul className="space-y-3.5">
        {paired.map((d) => (
          <DeviceRow key={d.code} d={d} />
        ))}
      </ul>
      {state.nearby.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <NearbyList state={state} compact />
        </div>
      )}
      <div className="mt-3">
        {adding ? (
          <>
            <div className="mb-2 text-sm font-semibold text-fg">
              Code of the other device
            </div>
            <AddDevice autoFocus onAdded={() => setAdding(false)} />
            <TextButton
              className="mt-3 text-muted"
              onClick={() => setAdding(false)}
            >
              Cancel
            </TextButton>
          </>
        ) : (
          <TextButton
            className="inline-flex items-center gap-1.5"
            onClick={() => setAdding(true)}
          >
            <Plus size={15} strokeWidth={2.2} /> Add a device
          </TextButton>
        )}
      </div>
    </>
  );
}

function NewCodeButton() {
  const client = useClient();
  const dialog = useDialog();
  return (
    <TextButton
      className="text-muted"
      onClick={() => {
        void dialog
          .confirm({
            title: "Make a new code?",
            message:
              "Devices that saved the current code will have to add this device again.",
            confirmLabel: "Make new code",
          })
          .then((yes) => {
            if (yes) void client.call("newCode");
          });
      }}
    >
      New code
    </TextButton>
  );
}

/** This device's name, platform, status and code (with copy and QR). */
function ThisDeviceBody({ state }: { state: EngineState }) {
  return (
    <div className="card3d p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        {/* The name is in the controls below, with rename. */}
        <div className="min-w-0 truncate text-[13.5px] text-muted">
          {platformName()}
        </div>
        <MeStatus state={state} />
      </div>
      <CodeBlock state={state} />
      <div className="mt-4 border-t border-line pt-3">
        <DeviceControls state={state} />
      </div>
    </div>
  );
}

export function DeviceList({ state }: { state: EngineState }) {
  return (
    <Panel title="Devices" subtitle="Your saved devices">
      <DeviceListBody state={state} />
    </Panel>
  );
}

export function ThisDevice({ state }: { state: EngineState }) {
  return (
    <Panel
      title="This device"
      subtitle="Other devices add it with this code"
      action={<NewCodeButton />}
    >
      <ThisDeviceBody state={state} />
    </Panel>
  );
}

/** Devices and This device in one column: your devices on top, this device's code below. */
export function DevicesPanel({
  state,
  className = "",
  scroll = false,
}: {
  state: EngineState;
  className?: string;
  scroll?: boolean;
}) {
  return (
    <Panel
      title="Devices"
      subtitle="Your devices and this one"
      className={className}
      scroll={scroll}
    >
      <h3 className="mb-3 text-[15px] font-bold text-fg">My devices</h3>
      <DeviceListBody state={state} />
      <div className="mt-6 border-t border-line pb-1 pt-5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-fg">This device</h3>
          <NewCodeButton />
        </div>
        <ThisDeviceBody state={state} />
      </div>
    </Panel>
  );
}

/** Devices sheet: your saved devices (rename, remove, add), nearby ones, and this device's code. */
export function DevicesBody({ state }: { state: EngineState }) {
  return (
    <div>
      <h3 className="mb-3 text-sm font-semibold text-fg">My devices</h3>
      <DeviceListBody state={state} />
      <div className="mt-8 border-t border-line pt-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-fg">This device</h3>
          <NewCodeButton />
        </div>
        <ThisDeviceBody state={state} />
      </div>
    </div>
  );
}
