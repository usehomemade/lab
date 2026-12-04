import { Button } from "@ui-sdk/react/button";
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import qrcode from "qrcode-generator";
import { useEffect, useMemo, useState } from "react";

/** "3d 4h", "4h 12m" or "12m": how long this console's server has been up. */
function uptimeText(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

/** The server's uptime, counted on in the page between health checks. */
function useUptime() {
  const [base, setBase] = useState<{ seconds: number; at: number } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { uptime?: number } | null) => {
        if (live && typeof data?.uptime === "number") setBase({ seconds: data.uptime, at: Date.now() });
      })
      .catch(() => {});
    const timer = window.setInterval(() => tick((n) => n + 1), 30_000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);
  return base ? base.seconds + (Date.now() - base.at) / 1000 : null;
}

/** The link as a QR code: one SVG path, dark modules on light paper. */
function QrCode({ text }: { text: string }) {
  const { d, size } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let path = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) path += `M${c + 2} ${r + 2}h1v1h-1z`;
    return { d: path, size: n + 4 };
  }, [text]);
  return (
    <svg className="share-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code for this console's link" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="currentColor" className="share-qr-paper" />
      <path d={d} fill="#1d1b19" />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
      <path d="M8 2.5v7.5M5 5.5l3-3 3 3M3.5 8.5v4a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1v-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * "Live on Homemade": a plate on the rail showing that this console is a public
 * link served from an always-on Homemade VM, with a Share key that opens the link,
 * a copy button, the phone's share sheet and a QR code to scan.
 */
export function SharePlate({ title }: { title: string }) {
  const uptime = useUptime();
  const url = `${window.location.origin}/`;
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked: the link is selectable in the field.
    }
  };

  return (
    <div className="rail-live">
      <span className="rail-live-lamp" aria-hidden="true" />
      <span className="rail-live-text">
        <strong>Live on Homemade</strong>
        <span>{uptime === null ? "Always-on VM" : `Always-on VM · up ${uptimeText(uptime)}`}</span>
      </span>
      <Popover>
        <PopoverTrigger className="btn btn-quiet rail-share" aria-label="Share this console">
          <ShareIcon />
          <span className="rail-share-label">Share</span>
        </PopoverTrigger>
        <PopoverContent className="share" side="bottom" align="end" sideOffset={10} data-agent-hidden>
          <PopoverTitle className="share-title">Share the {title.toLowerCase()}</PopoverTitle>
          <PopoverDescription className="share-note">
            Anyone with this link can play it or watch the agent play. It runs on a Homemade VM that never sleeps.
          </PopoverDescription>
          <div className="share-link">
            <input readOnly value={url} aria-label="Public link" onFocus={(e) => e.currentTarget.select()} />
            <Button className="btn share-copy" onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          {canShare && (
            <Button className="btn btn-quiet share-native" onClick={() => void navigator.share({ title, url }).catch(() => {})}>
              <ShareIcon />
              Share from this device
            </Button>
          )}
          <div className="share-scan">
            <QrCode text={url} />
            <p>Scan to open it on a phone.</p>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
