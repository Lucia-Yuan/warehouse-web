import {
  getConfig, saveConfig, resetConfig, isConfigured, signIn, signOut, restoreSession, graph,
  createItem, createMovement,
} from "./graph.js";
import { remarkWithRecorder } from "./asset-metadata.js";

export const getKeyInConfig = getConfig;
export const saveKeyInConfig = saveConfig;
export const resetKeyInConfig = resetConfig;
export const keyInConfigured = isConfigured;
export const keyInSignIn = signIn;
export const keyInSignOut = signOut;
export const keyInRestoreSession = restoreSession;

export async function listKeyInEntries(nextLink = "") {
  const { siteId, itemsListId } = getConfig();
  const path = nextLink || `/sites/${encodeURIComponent(siteId)}/lists/${encodeURIComponent(itemsListId)}/items?$expand=fields&$orderby=fields/Created%20desc&$top=5`;
  if (nextLink && new URL(nextLink).origin !== "https://graph.microsoft.com") {
    throw new Error("Microsoft Graph 分页地址无效。");
  }
  const page = await graph(path, { headers: { Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" } });
  return { entries: (page.value || []).map((item) => ({
    ...item,
    currentQuantity: item.fields?.Quantity == null ? "未记录" : Number(item.fields.Quantity),
  })), nextLink: page["@odata.nextLink"] || "" };
}

// Fetch only the location column, independently of the five-row photo pages.
export async function listKeyInLocations(signal) {
  const { siteId, itemsListId } = getConfig();
  let path = `/sites/${encodeURIComponent(siteId)}/lists/${encodeURIComponent(itemsListId)}/items?$select=id&$expand=fields($select=Location)&$top=999`;
  const rows = [];
  while (path) {
    const page = await graph(path, { signal });
    for (const item of page.value || []) {
      if (item.fields?.Location) rows.push([Number(item.id), item.fields.Location]);
    }
    path = page["@odata.nextLink"];
    if (path && new URL(path).origin !== "https://graph.microsoft.com") throw new Error("位置分页地址无效。");
  }
  return rows.sort((a, b) => b[0] - a[0]).map((row) => row[1]);
}

export async function uploadKeyInPhoto(file) {
  const { driveId, photoFolderId } = getConfig();
  const suggested = file.name.includes(".") ? file.name.split(".").pop() : file.type.split("/")[1];
  const extension = (suggested === "jpeg" ? "jpg" : suggested || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const filename = `key-in-${Date.now()}-${crypto.randomUUID()}.${extension}`;
  const path = `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(photoFolderId)}:/${encodeURIComponent(filename)}:/content`;
  return graph(path, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
}

export async function isKeyInPhotoFolderOwner() {
  const ownDrive = await graph("/me/drive?$select=id");
  return Boolean(ownDrive?.id && ownDrive.id === getConfig().driveId);
}

export async function listKeyInPhotoPermissions() {
  const { driveId, photoFolderId } = getConfig();
  let path = `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(photoFolderId)}/permissions`;
  const permissions = [];
  while (path) {
    if (path.startsWith("https://") && new URL(path).origin !== "https://graph.microsoft.com") {
      throw new Error("Microsoft Graph 权限分页地址无效。");
    }
    const page = await graph(path);
    permissions.push(...(page.value || []));
    path = page["@odata.nextLink"] || "";
  }
  return permissions;
}

export async function allowKeyInUploader(email) {
  const { driveId, photoFolderId } = getConfig();
  const path = `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(photoFolderId)}/invite`;
  const result = await graph(path, {
    method: "POST",
    body: JSON.stringify({
      recipients: [{ email }], roles: ["write"], requireSignIn: true, sendInvitation: false,
    }),
  });
  const failed = result.value?.find((permission) => permission.error);
  if (failed) throw new Error(`OneDrive 授权失败：${failed.error.message || failed.error.code || "请检查邮箱和共享策略"}`);
  return result;
}

function chinaDate() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export async function createKeyInEntry({ quantity, unitPrice, location, photo, operator, recorder }) {
  const config = getConfig();
  const item = await createItem({
    Title: "待命名",
    Status: "在库",
    InboundDate: chinaDate(),
    UnitPrice: unitPrice,
    Quantity: quantity,
    Location: location,
    PhotoDriveId: config.driveId,
    PhotoItemId: photo.id,
    Remark: remarkWithRecorder("由 Key In 快速录入，待补全资产信息", recorder),
  });
  let movementError = null;
  try {
    await createMovement({
      Title: `初始入库-${item.id}-${Date.now()}`,
      ItemId: String(item.id),
      Type: "IN",
      Quantity: quantity,
      OccurredAt: new Date().toISOString(),
      Operator: operator || "",
      Note: "Key In 快速录入的首次入库",
    });
  } catch (error) {
    movementError = error.message;
  }
  return { item, movementError };
}

export async function removeUnlinkedPhoto(photoId) {
  const { driveId } = getConfig();
  return graph(`/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(photoId)}`, { method: "DELETE" });
}

export async function getKeyInPhotoDetails(driveId, photoId) {
  const base = `/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(photoId)}`;
  const [item, thumbnail] = await Promise.all([
    graph(`${base}?$select=webUrl`),
    graph(`${base}/thumbnails/0/small`).catch(() => null),
  ]);
  return { webUrl: item.webUrl, thumbnailUrl: thumbnail?.url || "" };
}
