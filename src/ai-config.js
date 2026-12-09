// Public endpoint only. Worker authentication and AI bindings are configured in Cloudflare.
const DEFAULTS = Object.freeze({ endpoint: "https://warehouse-ai-name.luluu22235.workers.dev" });
const KEY = "warehouse-ai-config-v1";

export function getAiConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    return Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [
      key, typeof saved?.[key] === "string" && saved[key].trim() ? saved[key].trim() : fallback,
    ]));
  } catch { return { ...DEFAULTS }; }
}

export function saveAiConfig(config) {
  const endpoint = String(config.endpoint || "").trim().replace(/\/+$/, "");
  if (endpoint) {
    let url;
    try { url = new URL(endpoint); } catch { throw new Error("AI 后台地址格式不正确。"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("AI 后台地址必须是不含密码和参数的 HTTPS 地址。");
    }
  }
  localStorage.setItem(KEY, JSON.stringify({ endpoint }));
}

export function isAiConfigured(config = getAiConfig()) {
  return /^https:\/\//i.test(config.endpoint);
}
