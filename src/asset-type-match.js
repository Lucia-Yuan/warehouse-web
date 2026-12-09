import assetTypes from "./asset-types.json" with { type: "json" };

const clean = (value) => String(value || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const categories = assetTypes.map(([code, name]) => ({ code, name, key: clean(name) }));
const byCode = new Map(categories.map((category) => [category.code, category]));
const isLeaf = (category) => !categories.some((other) => other.code !== category.code &&
  other.code.startsWith(category.code.replace(/0+$/, "")));
const byName = new Map();
for (const category of categories) {
  const matches = byName.get(category.key) || [];
  matches.push(category);
  byName.set(category.key, matches);
}

function exact(value) {
  const matches = byName.get(clean(value)) || [];
  return matches.length === 1 ? matches[0] : null;
}

function inName(value) {
  const key = clean(value);
  const matches = categories.filter((category) => (category.key.length >= 3 || key === category.key) &&
    !category.key.startsWith("其他") && key.includes(category.key) &&
    isLeaf(category));
  if (!matches.length) return null;
  const longest = Math.max(...matches.map((category) => category.key.length));
  const best = matches.filter((category) => category.key.length === longest);
  return best.length === 1 ? best[0] : null;
}

const aliases = [
  [/单人沙发|沙发椅/, "A05010402"],
  [/三人沙发/, "A05010401"],
  [/沙发/, "A05010499"],
  [/办公椅|电脑椅|转椅/, "A05010301"],
  [/椅|凳/, "A05010399"],
  [/档案柜|文件柜/, "A05010502"],
  [/衣柜/, "A05010503"],
  [/柜/, "A05010599"],
  [/桌子|桌台/, "A05010299"],
];

export function matchAssetType(assetName, typeHint = "") {
  // The name can contain a more specific catalog term than the model's broad hint.
  const hint = exact(typeHint);
  const match = inName(assetName) || (hint && isLeaf(hint) ? hint : null)
    || aliases.find(([pattern]) => pattern.test(`${assetName} ${typeHint}`))?.[1]
    || hint || inName(typeHint);
  const category = typeof match === "string" ? byCode.get(match) : match;
  return category ? { code: category.code, name: category.name } : null;
}

export function assetTypeByCode(code) {
  const category = byCode.get(String(code || "").trim().toUpperCase());
  return category ? { code: category.code, name: category.name } : null;
}
