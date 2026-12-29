import test from "node:test";
import assert from "node:assert/strict";
import { assetTypeByCode, matchAssetType, unclassifiedApplianceCategory } from "./asset-type-match.js";

test("matches named furniture to the supplied catalog code", () => {
  assert.deepEqual(matchAssetType("蓝色椅面黑色靠背高脚办公椅", "办公椅"), { code: "A05010301", name: "办公椅" });
  assert.deepEqual(matchAssetType("黑色双列三抽带锁文件柜", "柜类"), { code: "A05010502", name: "文件柜" });
  assert.deepEqual(matchAssetType("皮质单人沙发", "沙发"), { code: "A05010402", name: "单人沙发" });
});

test("uses a catalog hint when a descriptive name lacks an exact type", () => {
  assert.deepEqual(matchAssetType("白色带锁黑色拉手柜", "其他柜类"), { code: "A05010599", name: "其他柜类" });
  assert.deepEqual(matchAssetType("黑色健身车", "健身设备"), { code: "A02462600", name: "健身设备" });
});

test("maps appliance names used in the ledger to catalog categories", () => {
  assert.deepEqual(matchAssetType("海尔单门冰箱", "冰箱"), { code: "A02061801", name: "电冰箱" });
  assert.deepEqual(matchAssetType("美的微波炉", "微波炉"), { code: "A02061816", name: "烹调电器" });
  assert.deepEqual(matchAssetType("小米空气净化器圆形", "空气净化器"), { code: "A02061806", name: "空气净化设备" });
  assert.deepEqual(matchAssetType("立式饮水机", "饮水机"), { code: "A02061818", name: "饮水器" });
  assert.deepEqual(matchAssetType("白色壁挂空调", "空调"), { code: "A02061804", name: "空调机" });
  assert.deepEqual(matchAssetType("液晶电视机", "电视机"), { code: "A02091001", name: "普通电视设备（电视 机）" });
});

test("visible appliance name takes precedence over a mismatched model hint", () => {
  assert.deepEqual(matchAssetType("小米空气净化器圆形", "空调机"), { code: "A02061806", name: "空气净化设备" });
});

test("only unclassified, clearly named appliances qualify for existing-ledger repair", () => {
  assert.deepEqual(unclassifiedApplianceCategory({ Title: "海尔单门冰箱" }), { code: "A02061801", name: "电冰箱" });
  assert.equal(unclassifiedApplianceCategory({ Title: "海尔单门冰箱", AssetTypeCode: "A02061801" }), null);
  assert.equal(unclassifiedApplianceCategory({ Title: "海尔单门冰箱", AssetType: "电冰箱" }), null);
  assert.equal(unclassifiedApplianceCategory({ Title: "待命名" }), null);
  assert.equal(unclassifiedApplianceCategory({ Title: "白色带锁柜" }), null);
});

test("leaves an ambiguous catalog name for review", () => {
  assert.equal(matchAssetType("键盘", "键盘"), null);
});

test("looks up a manually entered catalog code", () => {
  assert.deepEqual(assetTypeByCode("a05010301"), { code: "A05010301", name: "办公椅" });
  assert.equal(assetTypeByCode("A99999999"), null);
});
