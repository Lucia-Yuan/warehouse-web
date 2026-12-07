// Public identifiers only. The OpenAI API key is stored in the Worker secret.
const DEFAULTS = Object.freeze({ endpoint: "https://warehouse-ai-name.luluu22235.workers.dev", apiClientId: "" });
const KEY = "warehouse-ai-config-v1";
const CLIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const apiClientId = String(config.apiClientId || "").trim();
  if (endpoint) {
    let url;
    try { url = new URL(endpoint); } catch { throw new Error("AI 后台地址格式不正确。"); }
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("AI 后台地址必须是不含密码和参数的 HTTPS 地址。");
    }
  }
  if (apiClientId && !CLIENT_ID.test(apiClientId)) throw new Error("AI 接口应用 Client ID 格式不正确。");
  localStorage.setItem(KEY, JSON.stringify({ endpoint, apiClientId }));
}

export function isAiConfigured(config = getAiConfig()) {
  return /^https:\/\//i.test(config.endpoint) && CLIENT_ID.test(config.apiClientId);
}
