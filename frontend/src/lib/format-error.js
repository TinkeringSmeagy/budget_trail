/**
 * Normalise FastAPI 4xx/5xx error details for React rendering.
 * FastAPI 422 returns an array of { msg, loc, type }, and passing that array
 * into JSX crashes React ("Objects are not valid as a React child").
 */
export function formatApiErrorDetail(detail) {
  if (detail == null) return null;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
      .filter(Boolean)
      .join(" · ");
  }
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}
