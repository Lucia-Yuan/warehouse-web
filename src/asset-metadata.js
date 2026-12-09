export function photoDownloadName(fields = {}, mimeType = "image/jpeg") {
  const safe = (value, fallback) => String(value || fallback)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
    .replace(/[.\s]+$/g, "")
    .trim()
    .slice(0, 80) || fallback;
  const extension = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : "jpg";
  return `${safe(fields.Title, "未命名资产")}_${safe(fields.Location, "位置未填")}.${extension}`;
}

export function remarkWithRecorder(remark, account) {
  const text = String(remark || "").trim();
  const username = String(account || "").trim();
  if (!username || text.includes(`录入账号：${username}`)) return text;
  return `${text}${text ? "\n" : ""}录入账号：${username}`;
}

export function newestAssetsFirst(items) {
  return [...items].sort((a, b) => {
    const created = (item) => Date.parse(item.createdDateTime || item.fields?.Created || "") || 0;
    return created(b) - created(a) || Number(b.id) - Number(a.id);
  });
}
