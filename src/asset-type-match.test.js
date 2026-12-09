import test from "node:test";
import assert from "node:assert/strict";
import { assetTypeByCode, matchAssetType } from "./asset-type-match.js";

test("matches named furniture to the supplied catalog code", () => {
  assert.deepEqual(matchAssetType("蓝色椅面黑色靠背高脚办公椅", "办公椅"), { code: "A05010301", name: "办公椅" });
  assert.deepEqual(matchAssetType("黑色双列三抽带锁文件柜", "柜类"), { code: "A05010502", name: "文件柜" });
  assert.deepEqual(matchAssetType("皮质单人沙发", "沙发"), { code: "A05010402", name: "单人沙发" });
});

test("uses a catalog hint when a descriptive name lacks an exact type", () => {
  assert.deepEqual(matchAssetType("白色带锁黑色拉手柜", "其他柜类"), { code: "A05010599", name: "其他柜类" });
  assert.deepEqual(matchAssetType("黑色健身车", "健身设备"), { code: "A02462600", name: "健身设备" });
});

test("leaves an ambiguous catalog name for review", () => {
  assert.equal(matchAssetType("键盘", "键盘"), null);
});

test("looks up a manually entered catalog code", () => {
  assert.deepEqual(assetTypeByCode("a05010301"), { code: "A05010301", name: "办公椅" });
  assert.equal(assetTypeByCode("A99999999"), null);
});
