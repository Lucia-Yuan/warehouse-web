const PHOTO_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/gif"]);

export function validLocation(value) {
  return String(value ?? "").trim().length > 0;
}

export function validQuantity(value) {
  return /^[1-9]\d*$/.test(String(value ?? "")) && Number.isSafeInteger(Number(value));
}

export function validUnitPrice(value) {
  const text = String(value ?? "").trim();
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(text) &&
    Number.isSafeInteger(Math.round(Number(text) * 100));
}

export function validPhoto(file) {
  return Boolean(file && PHOTO_MIME.has(file.type) && file.size > 0 && file.size <= 20 * 1024 * 1024);
}
