/**
 * Frontend telemetry: capture unhandled JS errors + promise rejections and POST
 * them to /api/telemetry/error. Ships silently — never blocks the user.
 */
import api from "@/lib/api";

let installed = false;
let inflightCount = 0;
const MAX_INFLIGHT = 3;

function post(payload) {
  if (inflightCount >= MAX_INFLIGHT) return;
  inflightCount += 1;
  api.post("/telemetry/error", payload)
    .catch(() => { /* swallow — telemetry must never surface */ })
    .finally(() => { inflightCount -= 1; });
}

function handleError(event) {
  try {
    const msg = event?.error?.message || event?.message || "Unknown error";
    const stack = event?.error?.stack || null;
    post({ message: String(msg).slice(0, 2000), stack: stack ? String(stack).slice(0, 10000) : null, url: window.location.href });
  } catch (_e) { /* noop */ }
}

function handleRejection(event) {
  try {
    const reason = event?.reason;
    const msg = (reason && (reason.message || reason.toString())) || "Unhandled promise rejection";
    const stack = reason?.stack || null;
    post({ message: String(msg).slice(0, 2000), stack: stack ? String(stack).slice(0, 10000) : null, url: window.location.href, meta: { kind: "unhandledrejection" } });
  } catch (_e) { /* noop */ }
}

export function installTelemetry() {
  if (installed) return;
  installed = true;
  window.addEventListener("error", handleError);
  window.addEventListener("unhandledrejection", handleRejection);
}

/** Manual report for `try { ... } catch (e) { reportError(e) }` sites. */
export function reportError(err, meta = null) {
  post({
    message: String(err?.message || err || "manual").slice(0, 2000),
    stack: err?.stack ? String(err.stack).slice(0, 10000) : null,
    url: window.location.href,
    meta,
  });
}
