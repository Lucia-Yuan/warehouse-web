import { graphAccessToken } from "./graph.js";
import { getAiConfig, isAiConfigured } from "./ai-config.js";

export const AI_NAME_MARKER = "【智能AI起名已处理】";

export function isPendingAiName(item) {
  const fields = item?.fields || {};
  return String(fields.Title || "").trim() === "待命名" &&
    !String(fields.Remark || "").includes(AI_NAME_MARKER) &&
    Boolean(fields.PhotoDriveId && fields.PhotoItemId);
}

export function withAiNameMarker(remark, now = new Date()) {
  const original = String(remark || "")
    .replace(/\s*【智能AI起名已处理】\s*(?:\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2}:\d{2})?/g, "").trim();
  const marked = `${AI_NAME_MARKER} ${now.toLocaleString("zh-CN", { hour12: false, timeZone: "Asia/Shanghai" })}`;
  return [original, marked].filter(Boolean).join("\n");
}

export async function imageToJpegDataUrl(blob) {
  if (!(blob instanceof Blob) || !blob.size) throw new Error("照片为空，无法识别。");
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const compressed = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.76));
    if (!compressed || compressed.size > 3 * 1024 * 1024) throw new Error("照片压缩失败或文件过大。");
    const bytes = await compressed.arrayBuffer();
    const data = new Uint8Array(bytes);
    let binary = "";
    for (let index = 0; index < data.length; index += 0x8000) {
      binary += String.fromCharCode(...data.subarray(index, index + 0x8000));
    }
    return `data:image/jpeg;base64,${btoa(binary)}`;
  } finally { URL.revokeObjectURL(url); }
}

export async function suggestAiNameAndType(imageDataUrl, providedToken = "", previousName = "", signal) {
  const config = getAiConfig();
  if (!isAiConfigured(config)) throw new Error("智能AI起名后台地址尚未配置。");
  const accessToken = providedToken || await graphAccessToken();
  const response = await fetch(`${config.endpoint}/name`, {
    method: "POST",
    headers: { "Authorization": `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ image: imageDataUrl, previousName }),
    signal,
  });
  let result;
  try { result = await response.json(); } catch { throw new Error(`AI 服务返回无效内容（${response.status}）。`); }
  if (!response.ok) {
    const error = new Error(result.error || `AI 服务暂时不可用（${response.status}）。`);
    error.status = response.status;
    throw error;
  }
  const name = String(result.name || "").trim();
  if (!name || name.length > 40 || !/\p{Script=Han}/u.test(name)) throw new Error("AI 未能生成可靠的中文名称。");
  const typeHint = String(result.typeHint || "").trim();
  return { name, typeHint };
}
