import { PublicClientApplication, InteractionRequiredAuthError } from "@azure/msal-browser";
import { TEAM_CONFIG } from "./team-config.js";

const KEY = "warehouse-web-config-v2";
const GRAPH = "https://graph.microsoft.com/v1.0";
const SCOPES = ["User.Read", "Sites.ReadWrite.All", "Files.ReadWrite.All"];
const USE_REDIRECT = /MicroMessenger|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
let app = null;
let activeConfig = null;
let appConfigKey = null;
let initialization = null;

export function getConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    return Object.fromEntries(Object.entries(TEAM_CONFIG).map(([key, fallback]) => [
      key, typeof saved?.[key] === "string" && saved[key].trim() ? saved[key].trim() : fallback,
    ]));
  }
  catch { return { ...TEAM_CONFIG }; }
}
export function saveConfig(config) {
  localStorage.setItem(KEY, JSON.stringify(config));
  resetAuthClient();
}
export function resetConfig() {
  localStorage.removeItem(KEY);
  resetAuthClient();
}
function resetAuthClient() {
  app = null;
  activeConfig = null;
  appConfigKey = null;
  initialization = null;
}
export function isConfigured(config = getConfig()) {
  return ["tenantId", "clientId", "siteId", "itemsListId", "movementsListId", "driveId", "photoFolderId"]
    .every((key) => Boolean(config[key]?.trim()));
}
function clean(value) { return String(value || "").trim(); }
function listBase(listId) {
  return `/sites/${encodeURIComponent(activeConfig.siteId)}/lists/${encodeURIComponent(listId)}/items`;
}
export function assetCode(item) {
  const id = String(item?.id || "");
  const created = new Date(item?.createdDateTime || item?.fields?.Created || "");
  if (!/^\d+$/.test(id) || Number.isNaN(created.getTime())) {
    throw new Error("无法从资产创建时间和清单 ID 生成编号。");
  }
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(created).map(({ type, value }) => [type, value]));
  return `${parts.year}${parts.month}${parts.day}${parts.hour}${parts.minute}${parts.second}${id.padStart(8, "0")}`;
}
async function authClient() {
  const config = getConfig();
  if (!isConfigured(config)) throw new Error("请先填写完整的连接设置。");
  const configKey = JSON.stringify(config);
  if (!app || configKey !== appConfigKey) {
    activeConfig = config;
    appConfigKey = configKey;
    const client = new PublicClientApplication({
      auth: {
        clientId: clean(config.clientId),
        authority: `https://login.microsoftonline.com/${clean(config.tenantId)}`,
        // The registered root page handles callbacks for both versioned pages.
        redirectUri: new URL("./", window.location.href).href,
      },
      // Share the MSAL account and encrypted token cache across page visits and tabs.
      cache: { cacheLocation: "localStorage" },
    });
    app = client;
    initialization = (async () => {
      await client.initialize();
      await client.handleRedirectPromise();
      return client;
    })().catch((error) => {
      if (app === client) {
        app = null;
        activeConfig = null;
        appConfigKey = null;
        initialization = null;
      }
      throw error;
    });
  }
  return initialization;
}
export async function signIn() {
  const client = await authClient();
  let account = client.getAllAccounts()[0];
  if (!account) {
    if (USE_REDIRECT) {
      await client.loginRedirect({ scopes: SCOPES });
      return null;
    }
    const result = await client.loginPopup({ scopes: SCOPES });
    account = result.account;
  }
  client.setActiveAccount(account);
  return account;
}
export async function restoreSession() {
  const client = await authClient();
  const account = client.getActiveAccount() || client.getAllAccounts()[0] || null;
  if (account) client.setActiveAccount(account);
  return account;
}
export async function signOut() {
  const client = await authClient();
  const account = client.getActiveAccount() || client.getAllAccounts()[0];
  if (account) await client.logoutPopup({ account });
}
async function token() {
  const client = await authClient();
  let account = client.getActiveAccount() || client.getAllAccounts()[0];
  if (!account) account = await signIn();
  if (!account) throw new Error("正在跳转 Microsoft 365 登录，请稍候。");
  try {
    return (await client.acquireTokenSilent({ account, scopes: SCOPES })).accessToken;
  } catch (error) {
    if (!(error instanceof InteractionRequiredAuthError)) throw error;
    if (USE_REDIRECT) {
      await client.acquireTokenRedirect({ account, scopes: SCOPES });
      throw new Error("正在跳转 Microsoft 365 验证，请稍候。");
    }
    return (await client.acquireTokenPopup({ account, scopes: SCOPES })).accessToken;
  }
}
export async function aiAccessToken(apiClientId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(apiClientId)) throw new Error("AI 接口应用 ID 尚未配置。");
  const client = await authClient();
  let account = client.getActiveAccount() || client.getAllAccounts()[0];
  if (!account) account = await signIn();
  if (!account) throw new Error("正在跳转 Microsoft 365 登录，请稍候。");
  const scopes = [`api://${apiClientId}/Name.Assets`];
  try {
    return (await client.acquireTokenSilent({ account, scopes })).accessToken;
  } catch (error) {
    if (!(error instanceof InteractionRequiredAuthError)) throw error;
    if (USE_REDIRECT) {
      await client.acquireTokenRedirect({ account, scopes });
      throw new Error("正在跳转 Microsoft 365 验证，请稍候。");
    }
    return (await client.acquireTokenPopup({ account, scopes })).accessToken;
  }
}
export async function graph(path, options = {}) {
  const accessToken = await token();
  const url = path.startsWith("https://") ? path : GRAPH + path;
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (options.body && !(options.body instanceof Blob) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    let detail = "";
    try {
      const data = await response.json();
      detail = data.error?.message || "";
    } catch {}
    throw new Error(`Microsoft Graph ${response.status}：${detail || response.statusText}`);
  }
  if (response.status === 204) return null;
  if (options.asBlob) return response.blob();
  return response.json();
}
async function allPages(path) {
  const rows = [];
  let next = path;
  while (next) {
    const page = await graph(next);
    rows.push(...(page.value || []));
    next = page["@odata.nextLink"] || null;
  }
  return rows;
}
export async function loadData() {
  const config = getConfig();
  activeConfig = config;
  const [items, movements, me] = await Promise.all([
    allPages(listBase(config.itemsListId) + "?$expand=fields&$top=200"),
    allPages(listBase(config.movementsListId) + "?$expand=fields&$top=200"),
    graph("/me?$select=id,displayName,userPrincipalName"),
  ]);
  return { items, movements, me };
}
export async function createItem(fields) {
  const config = getConfig(); activeConfig = config;
  const item = await graph(listBase(config.itemsListId), {
    method: "POST", body: JSON.stringify({ fields }),
  });
  try {
    const code = assetCode(item);
    await updateItem(item.id, { AssetCode: code });
    return { ...item, assetCode: code };
  } catch (error) {
    return { ...item, assetCodeError: error.message };
  }
}
export async function updateItem(id, fields, eTag = "") {
  const config = getConfig(); activeConfig = config;
  return graph(listBase(config.itemsListId) + `/${encodeURIComponent(id)}/fields`, {
    method: "PATCH", body: JSON.stringify(fields), headers: eTag ? { "If-Match": eTag } : {},
  });
}
export async function deleteItem(id, eTag) {
  const config = getConfig(); activeConfig = config;
  return graph(listBase(config.itemsListId) + `/${encodeURIComponent(id)}`, {
    method: "DELETE", headers: eTag ? { "If-Match": eTag } : {},
  });
}
export async function createMovement(fields) {
  const config = getConfig(); activeConfig = config;
  return graph(listBase(config.movementsListId), {
    method: "POST", body: JSON.stringify({ fields }),
  });
}
export async function uploadPhoto(file, itemId) {
  const config = getConfig(); activeConfig = config;
  if (!file.type.startsWith("image/")) throw new Error("请选择图片文件。");
  if (file.size > 20 * 1024 * 1024) throw new Error("图片不能超过 20 MB。");
  const ext = file.name.split(".").pop().toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const filename = `item-${itemId}-${crypto.randomUUID()}.${ext}`;
  const path = `/drives/${encodeURIComponent(config.driveId)}/items/${encodeURIComponent(config.photoFolderId)}:/${encodeURIComponent(filename)}:/content`;
  const result = await graph(path, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
  await updateItem(itemId, { PhotoDriveId: config.driveId, PhotoItemId: result.id });
  return result;
}
export async function getPhotoBlob(driveId, itemId) {
  return graph(`/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}/content`, { asBlob: true });
}
export function stockByItem(items, movements) {
  const stock = new Map(items.map((item) => [String(item.id), 0]));
  for (const movement of movements) {
    const f = movement.fields || {};
    const id = String(f.ItemId || "");
    const quantity = Number(f.Quantity || 0);
    if (!stock.has(id) || !Number.isFinite(quantity)) continue;
    stock.set(id, stock.get(id) + (f.Type === "IN" ? quantity : f.Type === "OUT" ? -quantity : 0));
  }
  for (const item of items) {
    const quantity = item.fields?.Quantity;
    if (quantity !== null && quantity !== undefined && quantity !== "") {
      const value = Number(quantity);
      if (Number.isFinite(value)) stock.set(String(item.id), value);
    }
  }
  return stock;
}
