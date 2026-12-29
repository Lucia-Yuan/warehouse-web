import "./style.css";
import "./delete.css";
import "./ai-name.css";
import "./pager.css";
import "./ledger-photos.css";
import { cachedThumbnail, saveThumbnail, clearThumbnailCache } from "./photo-thumb-cache.js";
import { photoDownloadName, remarkWithRecorder, newestAssetsFirst } from "./asset-metadata.js";
import { getAiConfig, saveAiConfig, isAiConfigured } from "./ai-config.js";
import { AI_NAME_MARKER, isPendingAiName, withAiNameMarker, imageToJpegDataUrl, suggestAiNameAndType } from "./ai-name.js";
import { assetTypeByCode, matchAssetType, unclassifiedApplianceCategory } from "./asset-type-match.js";
import {
  getConfig, saveConfig, resetConfig, isConfigured, signIn, signOut, restoreSession,
  loadData, createItem, updateItem, deleteItem, createMovement,
  uploadPhoto, getPhotoBlob, getPhotoThumbnailBlob, stockByItem, assetCode, graphAccessToken,
} from "./graph.js";

const root = document.querySelector("#app");
const PAGE_SIZE = 20;
const state = { items: [], movements: [], me: null, stock: new Map(), page: "dashboard", itemPage: 0, query: "", selectedIds: new Set(), pendingDeleteIds: [], busy: false };
const thumbUrls = new Map();
let thumbnailController;
let thumbnailTimer;
let fullPhotoController;
let fullPhotoUrl;
const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[ch]));
const fmt = (value) => new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 2 }).format(Number(value || 0));
const dateText = (value) => value ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "—";
function notify(message, type = "info") {
  const bar = document.querySelector("#notice");
  if (!bar) return;
  bar.textContent = message;
  bar.className = `notice ${type}`;
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => { bar.className = "notice hidden"; }, 6500);
}
function setBusy(value) {
  state.busy = value;
  document.querySelectorAll("button").forEach((button) => { button.disabled = value; });
  renderSelectionState();
}
async function refresh() {
  if (!isConfigured()) { state.page = "settings"; render(); return; }
  setBusy(true);
  try {
    const data = await loadData();
    state.items = data.items;
    state.selectedIds = new Set([...state.selectedIds].filter((id) => state.items.some((item) => String(item.id) === id)));
    state.movements = data.movements;
    state.me = data.me;
    state.stock = stockByItem(state.items, state.movements);
    clampItemPage();
    render();
  } catch (error) {
    notify(error.message, "error");
  } finally { setBusy(false); }
}
function nav() {
  const links = [
    ["dashboard", "总览"], ["items", "资产台账"],
    ["movements", "出入库记录"], ["settings", "连接设置"],
  ];
  return links.map(([id, label]) => `<button class="nav-link ${state.page === id ? "active" : ""}" data-page="${id}">${label}</button>`).join("")
    + '<a class="nav-link" href="./key-in-v6.html" style="display:block;text-decoration:none">Key In 快速录入</a>';
}
function shell(content) {
  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">仓</span><div><strong>仓库管理</strong><small>Inventory workspace</small></div></div>
        <nav>${nav()}</nav>
        <div class="side-note">数据保存在 Microsoft Lists<br>照片保存在共享 OneDrive</div>
      </aside>
      <main class="main">
        <header class="topbar">
          <div class="mobile-brand">仓库管理</div>
          <div class="top-actions"><span class="account">${escapeHtml(state.me?.displayName || "尚未登录")}</span>
          <button class="ghost" id="refreshBtn">刷新</button>
          ${state.me ? '<button class="ghost" id="signOutBtn">退出</button>' : '<button class="primary" id="signInBtn">登录 Microsoft 365</button>'}
          </div>
        </header>
        <div id="notice" class="notice hidden"></div>
        ${content}
      </main>
    </div>
    <div id="modalHost"></div>`;
}
function heading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${action}</div>`;
}
function dashboard() {
  const items = state.items;
  const zero = items.filter((x) => Number(state.stock.get(String(x.id)) || 0) <= 0);
  const totalValue = items.reduce((sum, x) => sum + Number(x.fields?.UnitPrice || 0) * Number(state.stock.get(String(x.id)) || 0), 0);
  const today = new Date().toISOString().slice(0, 10);
  const todayMovements = state.movements.filter((x) => String(x.fields?.OccurredAt || "").startsWith(today));
  const recent = [...state.movements].sort((a,b) => new Date(b.fields?.OccurredAt || 0) - new Date(a.fields?.OccurredAt || 0)).slice(0, 6);
  return `<section class="page">
    ${heading("仓库总览", "查看资产台账和最近的出入库操作。", '<div class="ledger-actions"><button class="ghost ai-name-button" id="aiNameBtn">智能AI起名</button><button class="ghost" data-open="item">新增资产</button><button class="primary" data-open="movement">登记出入库</button></div>')}
    <div class="stat-grid">
      <article class="stat"><span>资产种类</span><strong>${items.length}</strong><small>台账记录</small></article>
      <article class="stat"><span>当前库存价值</span><strong>¥${fmt(totalValue)}</strong><small>单价 × 当前库存</small></article>
      <article class="stat"><span>今日出入库</span><strong>${todayMovements.length}</strong><small>笔记录</small></article>
    </div>
    <div class="two-col">
      <section class="panel"><div class="panel-title"><h2>暂无库存的资产</h2><button class="text-btn" data-page="items">查看台账</button></div>
      ${zero.length ? `<div class="simple-list">${zero.slice(0,8).map((item) => `<div><span>${escapeHtml(item.fields?.Title)}</span><strong>0 个</strong></div>`).join("")}</div>` : '<div class="empty">所有资产均有库存</div>'}</section>
      <section class="panel"><div class="panel-title"><h2>最近操作</h2><button class="text-btn" data-page="movements">全部记录</button></div>
      ${recent.length ? `<div class="simple-list">${recent.map((movement) => { const f = movement.fields || {}; const item = items.find(x => String(x.id) === String(f.ItemId)); return `<div><span><em class="${f.Type === "IN" ? "in" : "out"}">${f.Type === "IN" ? "入库" : "出库"}</em> ${escapeHtml(item?.fields?.Title || `已删除资产（ID ${f.ItemId || "—"}）`)}</span><strong>${fmt(f.Quantity)} 个</strong></div>`; }).join("")}</div>` : '<div class="empty">还没有出入库记录</div>'}</section>
    </div>
  </section>`;
}
function filteredItems() {
  const q = state.query.trim().toLowerCase();
  return newestAssetsFirst(state.items.filter((item) => {
    const f = item.fields || {};
    return [f.AssetCode, f.Title, f.Status, f.Department, f.AssetType, f.AssetTypeCode, f.Location, f.Manager, f.ValueType, f.Remark]
      .some((v) => String(v || "").toLowerCase().includes(q));
  }));
}
function pageCount() { return Math.max(1, Math.ceil(filteredItems().length / PAGE_SIZE)); }
function clampItemPage() { state.itemPage = Math.min(Math.max(0, state.itemPage), pageCount() - 1); }
function pagedItems() { return filteredItems().slice(state.itemPage * PAGE_SIZE, (state.itemPage + 1) * PAGE_SIZE); }
function itemPager() {
  const total = filteredItems().length;
  const pages = pageCount();
  const start = Math.max(0, Math.min(state.itemPage - 2, pages - 5));
  const numbers = Array.from({ length: Math.min(5, pages - start) }, (_, i) => start + i);
  return `<nav class="pager ledger-pager" id="itemPager" aria-label="资产台账分页">
    <button type="button" data-item-page="${state.itemPage - 1}" ${state.itemPage === 0 ? "disabled" : ""}>上一页</button>
    ${numbers.map((page) => `<button type="button" data-item-page="${page}" ${page === state.itemPage ? 'aria-current="page"' : ""}>${page + 1}</button>`).join("")}
    <button type="button" data-item-page="${state.itemPage + 1}" ${state.itemPage >= pages - 1 ? "disabled" : ""}>下一页</button>
    <span>第 ${state.itemPage + 1} / ${pages} 页 · 共 ${total} 条</span>
  </nav>`;
}
function itemRows() {
  const rows = pagedItems();
  if (!rows.length) return '<tr><td colspan="16" class="empty">暂无匹配的资产</td></tr>';
  return rows.map((item) => {
    const f = item.fields || {};
    const stock = Number(state.stock.get(String(item.id)) || 0);
    const value = Number(f.UnitPrice || 0) * stock;
    const inbound = f.InboundDate ? new Date(f.InboundDate).toLocaleDateString("zh-CN") : "—";
    return `<tr>
      <td class="select-cell"><input type="checkbox" data-select-item="${escapeHtml(item.id)}" aria-label="选择 ${escapeHtml(f.AssetCode || item.id)} ${escapeHtml(f.Title || "资产")}" ${state.selectedIds.has(String(item.id)) ? "checked" : ""} /></td>
      <td>${escapeHtml(f.AssetCode || "待生成")}</td>
      <td><div class="item-name">${f.PhotoDriveId && f.PhotoItemId ? `<button type="button" class="thumb" data-photo="${escapeHtml(item.id)}" data-open-photo="${escapeHtml(item.id)}" aria-label="查看${escapeHtml(f.Title || "资产")}的照片" title="点击查看原图">▧</button>` : '<span class="thumb" title="无照片">—</span>'}<span><strong>${escapeHtml(f.Title)}</strong>${String(f.Remark || "").includes(AI_NAME_MARKER) ? '<small class="ai-named-tag">AI已命名</small>' : ""}</span></div></td>
      <td>${fmt(stock)} 个</td>
      <td>${escapeHtml(f.Status || "—")}</td>
      <td>${escapeHtml(inbound)}</td>
      <td>${escapeHtml(f.Department || "—")}</td>
      <td>¥${fmt(f.UnitPrice)}</td>
      <td>¥${fmt(value)}</td>
      <td>${escapeHtml(f.AssetType || "—")}</td>
      <td>${escapeHtml(f.AssetTypeCode || "—")}</td>
      <td>${escapeHtml(f.Location || "—")}</td>
      <td>${escapeHtml(f.Manager || "—")}</td>
      <td>${escapeHtml(f.ValueType || "—")}</td>
      <td class="remark-cell">${escapeHtml(f.Remark || "—")}</td>
      <td><div class="row-actions"><button class="text-btn" data-move-item="${escapeHtml(item.id)}">出入库</button><button class="text-btn" data-edit-item="${escapeHtml(item.id)}">编辑</button></div></td>
    </tr>`;
  }).join("");
}
function itemsPage() {
  return `<section class="page">
    ${heading("资产台账", "按资产编号、名称、状态、部门、类型、分类代码、地点、管理人和备注查询。价值按单价与当前库存自动计算。", '<div class="ledger-actions"><button class="ghost ai-name-button" id="aiNameBtn">智能AI起名</button><button class="ghost" id="repairApplianceBtn">补全家电分类</button><button class="danger" id="deleteSelectedBtn" disabled>删除所选</button><button class="primary" data-open="item">新增资产</button></div>')}
    <section class="panel table-panel"><div class="toolbar"><input id="searchInput" type="search" placeholder="搜索编号、名称、状态、部门、类型、分类代码、地点、管理人或备注" value="${escapeHtml(state.query)}" /><span id="itemCount">${filteredItems().length} / ${state.items.length} 条资产</span></div>
    <div class="table-wrap"><table><thead><tr><th class="select-cell"><input id="selectAllItems" type="checkbox" aria-label="选择当前页资产" /></th><th>资产编号</th><th>资产名称</th><th>当前数量</th><th>状态</th><th>入库日期</th><th>管理部门</th><th>单价</th><th>价值</th><th>资产类型</th><th>分类代码</th><th>存放地点</th><th>管理人</th><th>价值类型</th><th>备注</th><th>操作</th></tr></thead><tbody id="itemBody">${itemRows()}</tbody></table></div><div class="ledger-pager-wrap">${itemPager()}</div></section>
  </section>`;
}
function movementsPage() {
  const sorted = [...state.movements].sort((a,b) => new Date(b.fields?.OccurredAt || 0) - new Date(a.fields?.OccurredAt || 0));
  return `<section class="page">
    ${heading("出入库记录", "每笔操作都保留时间、资产、数量和操作人。", '<button class="primary" data-open="movement">登记出入库</button>')}
    <section class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>时间</th><th>类型</th><th>资产</th><th>数量</th><th>操作人</th><th>备注</th></tr></thead><tbody>
      ${sorted.length ? sorted.map((entry) => { const f=entry.fields||{}; const item=state.items.find(x=>String(x.id)===String(f.ItemId)); return `<tr><td>${escapeHtml(dateText(f.OccurredAt))}</td><td><span class="pill ${f.Type==="IN"?"pill-in":"pill-out"}">${f.Type==="IN"?"入库":"出库"}</span></td><td>${escapeHtml(item?.fields?.Title || `已删除资产（ID ${f.ItemId || "—"}）`)}</td><td>${fmt(f.Quantity)} ${"个"}</td><td>${escapeHtml(f.Operator || "—")}</td><td>${escapeHtml(f.Note || "—")}</td></tr>`; }).join("") : '<tr><td colspan="6" class="empty">还没有出入库记录</td></tr>'}
    </tbody></table></div></section>
  </section>`;
}
function settingsPage() {
  const c = getConfig();
  const ai = getAiConfig();
  const fields = [
    ["tenantId", "租户 ID"], ["clientId", "应用 Client ID"],
    ["siteId", "SharePoint Site ID"], ["itemsListId", "资产台账 List ID"],
    ["movementsListId", "出入库记录 List ID"], ["driveId", "共享 OneDrive Drive ID"],
    ["photoFolderId", "照片文件夹 Item ID"],
  ];
  return `<section class="page">
    ${heading("连接设置", "团队连接已预置，同事直接登录 Microsoft 365 即可。")}
    <section class="panel settings-panel"><div class="setup-intro"><strong>管理员设置</strong><p>仅在排查连接问题或更换 Microsoft 365 资源时修改以下标识。自定义设置只保存在当前浏览器。</p></div>
    <form id="settingsForm" class="form-grid">${fields.map(([key,label]) => `<label>${label}<input name="${key}" value="${escapeHtml(c[key] || "")}" required autocomplete="off" /></label>`).join("")}
    <div class="form-actions"><button class="primary" type="submit">保存设置并连接</button><button class="ghost" type="button" id="resetConfigBtn">恢复团队默认设置</button></div></form></section>
    <section class="panel settings-panel ai-settings-panel"><div class="setup-intro"><strong>智能AI起名设置</strong><p>后台地址已为团队预置。使用现有 Microsoft 365 登录核对身份，由 Cloudflare Workers AI 识别照片。</p></div>
      <form id="aiSettingsForm" class="form-grid"><label>AI 后台地址<input name="endpoint" type="url" placeholder="https://...workers.dev" value="${escapeHtml(ai.endpoint)}" autocomplete="off" /></label>
      <div class="form-actions"><button class="primary" type="submit">保存 AI 设置</button></div></form>
      <p class="form-hint">当前登录用户 ID：${escapeHtml(state.me?.id || "登录后显示")}</p></section>
  </section>`;
}
function render() {
  cancelThumbnailLoad();
  closeModal();
  clampItemPage();
  const content = state.page === "settings" ? settingsPage() :
    state.page === "items" ? itemsPage() :
    state.page === "movements" ? movementsPage() : dashboard();
  shell(content);
  renderSelectionState();
  scheduleThumbnailLoad();
}
function renderSelectionState() {
  const aiButton = document.querySelector("#aiNameBtn");
  if (aiButton) {
    const selectedMode = state.page === "items" && state.selectedIds.size > 0;
    aiButton.textContent = selectedMode ? `智能AI起名（所选 ${state.selectedIds.size} 条）` : "智能AI起名";
    aiButton.disabled = state.busy || (!selectedMode && !state.items.some(isPendingAiName));
  }
  const repairButton = document.querySelector("#repairApplianceBtn");
  if (repairButton) {
    const count = applianceRepairTargets().length;
    repairButton.textContent = `补全家电分类（${count}）`;
    repairButton.disabled = state.busy || !count;
  }
  const deleteButton = document.querySelector("#deleteSelectedBtn");
  if (deleteButton) {
    deleteButton.textContent = state.selectedIds.size ? `删除所选（${state.selectedIds.size}）` : "删除所选";
    deleteButton.disabled = state.busy || !state.selectedIds.size;
  }
  const selectAll = document.querySelector("#selectAllItems");
  if (selectAll) {
    const ids = pagedItems().map((item) => String(item.id));
    const count = ids.filter((id) => state.selectedIds.has(id)).length;
    selectAll.checked = ids.length > 0 && count === ids.length;
    selectAll.indeterminate = count > 0 && count < ids.length;
    selectAll.disabled = state.busy || !ids.length;
  }
}
function cancelThumbnailLoad() {
  clearTimeout(thumbnailTimer);
  thumbnailController?.abort();
  thumbnailController = undefined;
}
function rememberThumbnail(key, blob) {
  if (thumbUrls.has(key)) return thumbUrls.get(key);
  const url = URL.createObjectURL(blob);
  thumbUrls.set(key, url);
  while (thumbUrls.size > 40) {
    const oldest = thumbUrls.keys().next().value;
    URL.revokeObjectURL(thumbUrls.get(oldest));
    thumbUrls.delete(oldest);
  }
  return url;
}
function scheduleThumbnailLoad() {
  cancelThumbnailLoad();
  if (state.page === "items" && state.me) thumbnailTimer = setTimeout(loadThumbnails, 120);
}
async function loadThumbnails() {
  const controller = new AbortController();
  thumbnailController = controller;
  const userId = state.me?.id;
  const items = pagedItems().filter((item) => item.fields?.PhotoDriveId && item.fields?.PhotoItemId);
  let next = 0;
  async function worker() {
    while (next < items.length && !controller.signal.aborted) {
      const item = items[next++];
      const f = item.fields;
      const key = `${userId}/${f.PhotoDriveId}/${f.PhotoItemId}`;
      const target = document.querySelector(`[data-photo="${CSS.escape(String(item.id))}"]`);
      if (!target) continue;
      try {
        let url = thumbUrls.get(key);
        if (!url) {
          let blob = await cachedThumbnail(userId, f.PhotoDriveId, f.PhotoItemId);
          if (!blob && !controller.signal.aborted) {
            blob = await getPhotoThumbnailBlob(f.PhotoDriveId, f.PhotoItemId, controller.signal);
            if (blob?.type?.startsWith("image/")) saveThumbnail(userId, f.PhotoDriveId, f.PhotoItemId, blob);
          }
          if (controller.signal.aborted || !blob?.type?.startsWith("image/")) continue;
          url = rememberThumbnail(key, blob);
        }
        if (!controller.signal.aborted && target.isConnected) {
          const img = document.createElement("img");
          img.src = url;
          img.alt = "";
          target.replaceChildren(img);
        }
      } catch (error) {
        if (error.name !== "AbortError") target.title = "缩略图暂时无法读取，点击可查看原图";
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
}
function renderItemTable() {
  clampItemPage();
  document.querySelector("#itemBody").innerHTML = itemRows();
  document.querySelector("#itemPager").outerHTML = itemPager();
  document.querySelector("#itemCount").textContent = `${filteredItems().length} / ${state.items.length} 条资产`;
  renderSelectionState();
  scheduleThumbnailLoad();
}
function closeModal() {
  fullPhotoController?.abort();
  fullPhotoController = undefined;
  if (fullPhotoUrl) URL.revokeObjectURL(fullPhotoUrl);
  fullPhotoUrl = undefined;
  const host = document.querySelector("#modalHost");
  if (host) host.innerHTML = "";
}
function modal(title, inner) {
  closeModal();
  document.querySelector("#modalHost").innerHTML = `<div class="modal-backdrop"><div class="modal"><div class="modal-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="关闭">×</button></div>${inner}</div></div>`;
}
async function openPhoto(itemId) {
  const item = state.items.find((entry) => String(entry.id) === String(itemId));
  const f = item?.fields || {};
  if (!f.PhotoDriveId || !f.PhotoItemId) return;
  modal(escapeHtml(f.Title || "资产照片"), '<div class="photo-viewer" id="photoViewer" role="status">正在读取原图…</div>');
  const controller = new AbortController();
  fullPhotoController = controller;
  try {
    const blob = await getPhotoBlob(f.PhotoDriveId, f.PhotoItemId, controller.signal);
    if (controller.signal.aborted) return;
    if (!blob.type.startsWith("image/")) throw new Error("照片格式无法预览。");
    const viewer = document.querySelector("#photoViewer");
    if (!viewer) return;
    fullPhotoUrl = URL.createObjectURL(blob);
    const name = photoDownloadName(f, blob.type);
    viewer.innerHTML = `<img src="${fullPhotoUrl}" alt="${escapeHtml(f.Title || "资产照片")}" /><div class="photo-viewer-actions"><a class="primary" href="${fullPhotoUrl}" download="${escapeHtml(name)}">下载原图</a><small>手机上也可长按图片保存</small></div>`;
  } catch (error) {
    if (error.name !== "AbortError") {
      const viewer = document.querySelector("#photoViewer");
      if (viewer) viewer.textContent = `照片读取失败：${error.message}`;
    }
  }
}
function aiNamingTargets() {
  const selectedMode = state.page === "items" && state.selectedIds.size > 0;
  const candidates = selectedMode
    ? state.items.filter((item) => state.selectedIds.has(String(item.id)))
    : state.items.filter(isPendingAiName);
  const targets = candidates.filter((item) => item.fields?.PhotoDriveId && item.fields?.PhotoItemId);
  return { selectedMode, targets, missingPhotos: candidates.length - targets.length };
}
function applianceRepairTargets() {
  return state.items.map((item) => ({ item, category: unclassifiedApplianceCategory(item.fields) }))
    .filter(({ category }) => category);
}
function openApplianceRepair() {
  const targets = applianceRepairTargets();
  if (!targets.length) { notify("没有需要补全分类的家电。", "info"); return; }
  modal("补全家电分类", `<p class="delete-intro">将为 ${targets.length} 条已有名称的家电补上模板中的资产类型和分类代码。原名称、数量、照片及备注保持不变；无需重新识图。</p>
    <ul class="delete-list">${targets.slice(0, 30).map(({ item, category }) => `<li><strong>${escapeHtml(item.fields.Title)}</strong><span>${escapeHtml(category.name)}（${category.code}）</span></li>`).join("")}</ul>
    ${targets.length > 30 ? `<p class="form-hint">另有 ${targets.length - 30} 条未在此窗口列出。</p>` : ""}
    <div class="form-actions"><button class="ghost" type="button" data-close>取消</button><button class="primary" type="button" id="confirmApplianceRepairBtn">确认补全</button></div>`);
}
async function runApplianceRepair() {
  const targets = applianceRepairTargets();
  if (!targets.length) return;
  setBusy(true);
  const successes = [];
  const failures = [];
  try {
    for (const { item, category } of targets) {
      try {
        await updateItem(item.id, { AssetType: category.name, AssetTypeCode: category.code }, item.eTag);
        item.fields.AssetType = category.name;
        item.fields.AssetTypeCode = category.code;
        successes.push(`${item.fields.Title} → ${category.name}（${category.code}）`);
      } catch (error) {
        failures.push(`${item.fields.Title}：${error.message}`);
        if ([401, 403, 429, 503].includes(error.status)) break;
      }
    }
  } finally { setBusy(false); }
  render();
  modal("家电分类补全结果", `<p class="delete-intro">已补全 ${successes.length} 条；失败 ${failures.length} 条。</p>
    ${successes.length ? `<ul class="delete-list">${successes.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
    ${failures.length ? `<h3 class="ai-result-title">未补全</h3><ul class="delete-list">${failures.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
    <div class="form-actions"><button class="primary" type="button" data-close>关闭</button></div>`);
}
function aiProgress(message, loading = false) {
  const progress = document.querySelector("#aiProgress");
  if (!progress) return;
  progress.textContent = message;
  progress.classList.toggle("is-loading", loading);
}
function openAiNaming() {
  const { selectedMode, targets, missingPhotos } = aiNamingTargets();
  if (!targets.length) {
    notify(selectedMode ? "所选资产没有可读取的照片，无法起名。" : "没有带照片的待命名资产。", "info");
    return;
  }
  const ready = isAiConfigured();
  const estimate = targets.length === 1 ? "本次约需 30–60 秒"
    : `每条约 30–60 秒，${targets.length} 条总计约 ${Math.ceil(targets.length * 30 / 60)}–${targets.length} 分钟`;
  modal("智能AI起名", `<p class="delete-intro">${selectedMode
      ? `本次仅为选中的 ${targets.length} 条资产重新起名，已有名称会被新名称覆盖。`
      : `本次为 ${targets.length} 条“待命名”资产起名，已命名的记录会自动跳过。`}成功后同时写入资产类型及模板分类代码；无法匹配分类或写入失败的记录保持原样。</p>
    ${missingPhotos ? `<p class="ai-setup-note">所选资产中有 ${missingPhotos} 条没有照片，本次会跳过。</p>` : ""}
    <p class="ai-estimate">${estimate}；网络繁忙时可能更久。</p>
    <ul class="delete-list">${targets.slice(0, 30).map((item) => `<li><strong>${escapeHtml(item.fields?.AssetCode || `清单 ID ${item.id}`)}</strong><span>${escapeHtml(item.fields?.Title || "待命名")}</span><small>${escapeHtml(item.fields?.Location || "位置未填写")}</small></li>`).join("")}</ul>
    ${targets.length > 30 ? `<p class="form-hint">另有 ${targets.length - 30} 条未在此窗口列出。</p>` : ""}
    ${ready ? '<p class="delete-note">点击开始后会逐条调用 AI 服务，并使用你的工作账号更新 Microsoft Lists。</p>' : '<p class="ai-setup-note">AI 后台地址尚未配置，请在“连接设置”检查。</p>'}
    <div class="form-actions"><button class="ghost" type="button" data-close>取消</button>${ready ? '<button class="primary" type="button" id="startAiNameBtn">开始起名</button>' : '<button class="primary" type="button" id="goAiSettingsBtn">打开连接设置</button>'}</div>
    <p id="aiProgress" class="ai-progress" role="status"></p>`);
}
async function runAiNaming() {
  if (state.busy || !isAiConfigured()) return;
  const { selectedMode, targets } = aiNamingTargets();
  if (!targets.length) return;
  setBusy(true);
  const startedAt = Date.now();
  let current = 0;
  let phase = "正在连接 Microsoft 365";
  const showProgress = () => aiProgress(`${phase} · 已等待 ${Math.floor((Date.now() - startedAt) / 1000)} 秒`, true);
  showProgress();
  const ticker = setInterval(showProgress, 1000);
  const successes = [];
  const failures = [];
  let unattempted = 0;
  try {
    const accessToken = await graphAccessToken();
    for (let index = 0; index < targets.length; index++) {
      const item = targets[index];
      current = index + 1;
      const label = item.fields?.AssetCode || item.id;
      phase = `正在处理 ${current}/${targets.length}：${label}`;
      showProgress();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);
      try {
        const image = await imageToJpegDataUrl(await getPhotoBlob(item.fields.PhotoDriveId, item.fields.PhotoItemId, controller.signal));
        const previousName = selectedMode && item.fields?.Title !== "待命名" ? String(item.fields?.Title || "") : "";
        const { name, typeHint } = await suggestAiNameAndType(image, accessToken, previousName, controller.signal);
        if (previousName && name === previousName) throw new Error("AI 返回了相同名称，原名称已保留。请稍后重试或手动编辑。");
        const category = matchAssetType(name, typeHint);
        if (!category) throw new Error(`已识别为“${name}”，但无法匹配模板分类和代码；原记录已保留，请人工核对。`);
        phase = `正在保存 ${current}/${targets.length}：${label}`;
        showProgress();
        const remark = withAiNameMarker(item.fields?.Remark);
        await updateItem(item.id, {
          Title: name,
          AssetType: category.name,
          AssetTypeCode: category.code,
          Remark: remark,
        }, item.eTag, controller.signal);
        item.fields.Title = name;
        item.fields.AssetType = category.name;
        item.fields.AssetTypeCode = category.code;
        item.fields.Remark = remark;
        successes.push(`${label} → ${name}｜${category.name}（${category.code}）`);
      } catch (error) {
        failures.push(`${label}：${error.name === "AbortError" ? "处理超过 2 分钟，状态未确认；请刷新台账后再重试。" : error.message}`);
        if ([401, 403, 429, 503].includes(error.status)) {
          unattempted = targets.length - index - 1;
          break;
        }
      } finally { clearTimeout(timeout); }
    }
    render();
    modal("智能AI起名结果", `<p class="delete-intro">已完成 ${successes.length} 条；失败 ${failures.length} 条；尚未尝试 ${unattempted} 条。${selectedMode ? "可继续选择不满意的资产重新起名。" : "已完成的记录下次会自动跳过。"}</p>
      ${successes.length ? `<h3 class="ai-result-title">已起名</h3><ul class="delete-list">${successes.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
      ${failures.length ? `<h3 class="ai-result-title">待下次处理或人工命名</h3><ul class="delete-list">${failures.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>` : ""}
      <div class="form-actions"><button class="primary" type="button" data-close>关闭</button></div>`);
  } catch (error) {
    aiProgress(`起名中断：${error.message}。请重试。`);
  } finally {
    clearInterval(ticker);
    setBusy(false);
  }
}
function openDeleteConfirmation() {
  const items = state.items.filter((item) => state.selectedIds.has(String(item.id)));
  if (!items.length) return;
  state.pendingDeleteIds = items.map((item) => String(item.id));
  modal(`确认删除 ${items.length} 条资产`, `<p class="delete-intro">请核对以下资产。点击“确认删除”后，这些台账条目将从 Microsoft Lists 删除。</p>
    <ul class="delete-list">${items.map((item) => `<li><strong>${escapeHtml(item.fields?.AssetCode || `清单 ID ${item.id}`)}</strong><span>${escapeHtml(item.fields?.Title || "未命名资产")}</span><small>当前数量 ${fmt(state.stock.get(String(item.id)))} 个</small></li>`).join("")}</ul>
    <p class="delete-note">出入库记录和 OneDrive 照片会保留；删除后的台账条目无法在此页面恢复。</p>
    <div class="form-actions"><button class="ghost" type="button" data-close>取消</button><button class="danger solid" type="button" id="confirmDeleteBtn">确认删除 ${items.length} 条</button></div>`);
}
async function performDeletion() {
  if (state.busy || !state.pendingDeleteIds.length) return;
  const targets = state.pendingDeleteIds.map((id) => state.items.find((item) => String(item.id) === id)).filter(Boolean);
  if (!targets.length) return;
  setBusy(true);
  const deleted = [];
  const failed = [];
  try {
    for (const item of targets) {
      try {
        await deleteItem(item.id, item.eTag);
        deleted.push(String(item.id));
      } catch (error) {
        failed.push(`${item.fields?.AssetCode || item.id}：${error.message}`);
      }
    }
    for (const id of deleted) state.selectedIds.delete(id);
    state.pendingDeleteIds = [];
    closeModal();
    if (deleted.length) {
      state.items = state.items.filter((item) => !deleted.includes(String(item.id)));
      state.stock = stockByItem(state.items, state.movements);
      render();
      await refresh();
    }
    notify(failed.length
      ? `已删除 ${deleted.length} 条，${failed.length} 条失败。${failed[0]}`
      : `已删除 ${deleted.length} 条资产。`, failed.length ? "error" : "success");
  } finally { setBusy(false); }
}
function itemForm(item = null) {
  const f = item?.fields || {};
  const inbound = f.InboundDate ? String(f.InboundDate).slice(0,10) : new Date().toISOString().slice(0,10);
  modal(item ? "编辑资产" : "新增资产", `<form id="itemForm" data-id="${escapeHtml(item?.id || "")}">
    <div class="form-grid two">
      <label>资产编号<input value="${escapeHtml(f.AssetCode || (item ? "待生成" : "保存后自动生成"))}" disabled /></label>
      <label>资产名称 *<input name="Title" value="${escapeHtml(f.Title || "")}" required maxlength="100" /></label>
      <label>数量（个）*<input name="StockQuantity" type="number" min="0" step="1" required value="${item ? escapeHtml(state.stock.get(String(item.id)) ?? 0) : "0"}" /></label>
      <label>状态<input name="Status" value="${escapeHtml(f.Status || "在库")}" placeholder="如：在库、借出、维修" /></label>
      <label>入库日期<input name="InboundDate" type="date" value="${escapeHtml(inbound)}" /></label>
      <label>管理部门<input name="Department" value="${escapeHtml(f.Department || "")}" /></label>
      <label>单价<input name="UnitPrice" type="number" min="0" step="0.01" value="${escapeHtml(f.UnitPrice ?? 0)}" /></label>
      <label>价值<input value="按单价 × 当前库存自动计算" disabled /></label>
      <label>资产类型<input name="AssetType" value="${escapeHtml(f.AssetType || "")}" /></label>
      <label>分类代码<input name="AssetTypeCode" value="${escapeHtml(f.AssetTypeCode || "")}" placeholder="如 A05010301" maxlength="9" /></label>
      <label>存放地点<input name="Location" value="${escapeHtml(f.Location || "")}" /></label>
      <label>管理人<input name="Manager" value="${escapeHtml(f.Manager || "")}" /></label>
      <label>价值类型<input name="ValueType" value="${escapeHtml(f.ValueType || "")}" /></label>
      <label class="wide">备注<textarea name="Remark" rows="3">${escapeHtml(f.Remark || "")}</textarea></label>
      <label class="wide">照片（可选，20 MB 以内）<input name="photo" type="file" accept="image/*" /></label>
    </div>${item ? '<p class="form-hint">修改数量后，系统会自动登记对应的入库或出库记录。</p>' : ''}<div class="form-actions"><button class="ghost" type="button" data-close>取消</button><button class="primary" type="submit">保存资产</button></div>
  </form>`);
}
function movementForm(itemId = "") {
  modal("登记出入库", `<form id="movementForm"><div class="form-grid two">
    <label>资产 *<select name="ItemId" required><option value="">请选择资产</option>${state.items.map((x)=>`<option value="${escapeHtml(x.id)}" ${String(x.id)===String(itemId)?"selected":""}>${escapeHtml(x.fields?.Title)}（现有 ${fmt(state.stock.get(String(x.id))) } ${"个"}）</option>`).join("")}</select></label>
    <label>类型 *<select name="Type"><option value="IN">入库</option><option value="OUT">出库</option></select></label>
    <label>数量 *<input name="Quantity" type="number" min="1" step="1" required /></label>
    <label>操作时间<input name="OccurredAt" type="datetime-local" value="${new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16)}" required /></label>
    <label class="wide">备注<textarea name="Note" rows="3"></textarea></label>
  </div><p class="form-hint">出库时会检查当前页面读取的库存；多人同时操作仍需上线前增加统一校验。</p>
  <div class="form-actions"><button class="ghost" type="button" data-close>取消</button><button class="primary" type="submit">保存记录</button></div></form>`);
}
root.addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button || state.busy) return;
  if (button.dataset.page) { state.page = button.dataset.page; render(); return; }
  if (button.dataset.itemPage !== undefined) {
    const next = Number(button.dataset.itemPage);
    if (Number.isInteger(next) && next >= 0 && next < pageCount()) { state.itemPage = next; renderItemTable(); }
    return;
  }
  if (button.dataset.openPhoto) { await openPhoto(button.dataset.openPhoto); return; }
  if (button.dataset.close !== undefined) { closeModal(); return; }
  if (button.dataset.open === "item") { itemForm(); return; }
  if (button.dataset.open === "movement") { movementForm(); return; }
  if (button.dataset.editItem) { itemForm(state.items.find(x => String(x.id) === button.dataset.editItem)); return; }
  if (button.dataset.moveItem) { movementForm(button.dataset.moveItem); return; }
  if (button.id === "aiNameBtn") { openAiNaming(); return; }
  if (button.id === "repairApplianceBtn") { openApplianceRepair(); return; }
  if (button.id === "deleteSelectedBtn") { openDeleteConfirmation(); return; }
  if (button.id === "refreshBtn") { await refresh(); return; }
  if (button.id === "resetConfigBtn") { resetConfig(); render(); notify("已恢复团队默认连接设置。", "success"); return; }
  if (button.id === "signInBtn") { try { if (await signIn()) await refresh(); } catch(e) { notify(e.message,"error"); } return; }
  if (button.id === "signOutBtn") { try { await signOut(); await clearThumbnailCache(); for (const url of thumbUrls.values()) URL.revokeObjectURL(url); thumbUrls.clear(); state.me=null; state.items=[]; state.movements=[]; state.stock=new Map(); state.selectedIds.clear(); state.pendingDeleteIds=[]; render(); } catch(e) { notify(e.message,"error"); } }
});
root.addEventListener("change", (event) => {
  const target = event.target;
  if (target.id === "selectAllItems") {
    for (const item of pagedItems()) {
      if (target.checked) state.selectedIds.add(String(item.id));
      else state.selectedIds.delete(String(item.id));
    }
    document.querySelectorAll("[data-select-item]").forEach((checkbox) => { checkbox.checked = target.checked; });
  } else if (target.dataset.selectItem) {
    if (target.checked) state.selectedIds.add(target.dataset.selectItem);
    else state.selectedIds.delete(target.dataset.selectItem);
  } else return;
  renderSelectionState();
});
document.addEventListener("click", async (event) => {
  if (state.busy) return;
  const button = event.target.closest("button");
  if (button?.id === "startAiNameBtn") { await runAiNaming(); return; }
  if (button?.id === "confirmApplianceRepairBtn") { await runApplianceRepair(); return; }
  if (button?.id === "goAiSettingsBtn") { state.page = "settings"; render(); return; }
  if (button?.id === "confirmDeleteBtn") { await performDeletion(); return; }
  if (event.target.classList?.contains("modal-backdrop")) {
    state.pendingDeleteIds = [];
    closeModal();
  }
  if (button?.dataset.close !== undefined) {
    state.pendingDeleteIds = [];
    closeModal();
  }
});
document.addEventListener("input", (event) => {
  if (event.target.id === "searchInput") {
    state.query = event.target.value;
    state.itemPage = 0;
    renderItemTable();
  }
});
document.addEventListener("submit", async (event) => {
  const form = event.target;
  if (!["settingsForm","aiSettingsForm","itemForm","movementForm"].includes(form.id)) return;
  event.preventDefault();
  if (state.busy) return;
  setBusy(true);
  try {
    const data = new FormData(form);
    if (form.id === "settingsForm") {
      const config = Object.fromEntries(["tenantId","clientId","siteId","itemsListId","movementsListId","driveId","photoFolderId"].map(k=>[k,String(data.get(k)||"").trim()]));
      saveConfig(config);
      if (await signIn()) {
        await refresh();
        notify("连接成功", "success");
      }
    } else if (form.id === "aiSettingsForm") {
      saveAiConfig(Object.fromEntries(new FormData(form).entries()));
      render();
      notify("AI 设置已保存在当前浏览器。", "success");
    } else if (form.id === "itemForm") {
      const fields = Object.fromEntries(["Title","Status","Department","AssetType","AssetTypeCode","Location","Manager","ValueType","Remark"]
        .map(k=>[k,String(data.get(k)||"").trim()]));
      fields.InboundDate = String(data.get("InboundDate") || "").trim() || null;
      fields.UnitPrice = Number(data.get("UnitPrice") || 0);
      if (!fields.Title) throw new Error("请填写资产名称。");
      if (!Number.isFinite(fields.UnitPrice) || fields.UnitPrice < 0) throw new Error("单价必须为非负数。");
      if (fields.AssetTypeCode) {
        const category = assetTypeByCode(fields.AssetTypeCode);
        if (!category) throw new Error("分类代码不在资产分类模板中，请核对后填写。");
        if (fields.AssetType && fields.AssetType !== category.name) throw new Error(`分类代码 ${category.code} 对应“${category.name}”，请核对资产类型。`);
        fields.AssetType = category.name;
        fields.AssetTypeCode = category.code;
      }
      const id = form.dataset.id;
      if (!id) fields.Remark = remarkWithRecorder(fields.Remark, state.me?.userPrincipalName);
      if (id) {
        const existing = state.items.find((item) => String(item.id) === id);
        if (existing && !existing.fields?.AssetCode) fields.AssetCode = assetCode(existing);
      }
      const targetQuantity = Number(data.get("StockQuantity"));
      if (!Number.isSafeInteger(targetQuantity) || targetQuantity < 0) throw new Error("数量应为非负整数。");
      fields.Quantity = targetQuantity;
      const currentQuantity = id ? Number(state.stock.get(id) || 0) : 0;
      const difference = targetQuantity - currentQuantity;
      const saved = id ? (await updateItem(id,fields), {id}) : await createItem(fields);
      let movementError = null;
      if (difference !== 0) {
        try {
          await createMovement({
            Title: `${difference > 0 ? "入库" : "出库"}-${saved.id}-${Date.now()}`,
            ItemId: String(saved.id), Type: difference > 0 ? "IN" : "OUT", Quantity: Math.abs(difference),
            OccurredAt: new Date().toISOString(),
            Operator: state.me?.displayName || state.me?.userPrincipalName || "",
            Note: id ? "编辑资产时调整数量" : "新增资产时登记的初始库存",
          });
        } catch (error) { movementError = error.message; }
      }
      const photo = data.get("photo");
      let photoError = null;
      if (photo instanceof File && photo.size) {
        try { await uploadPhoto(photo,saved.id); }
        catch(e) { photoError = e.message; }
      }
      closeModal();
      await refresh();
      const warnings = [saved.assetCodeError && `资产编号写入失败：${saved.assetCodeError}`, movementError && `出入库记录写入失败：${movementError}`, photoError && `照片上传失败：${photoError}`].filter(Boolean);
      notify(warnings.length ? `资产已保存，但${warnings.join("；")}` : "资产已保存", warnings.length ? "error" : "success");
    } else {
      const itemId = String(data.get("ItemId")||"");
      const item = state.items.find(x=>String(x.id)===itemId);
      const type = String(data.get("Type")||"");
      const quantity = Number(data.get("Quantity"));
      if (!item || !["IN","OUT"].includes(type) || !Number.isInteger(quantity) || quantity<=0) throw new Error("请检查资产、类型和数量；数量应为正整数。");
      const currentQuantity = Number(state.stock.get(itemId) || 0);
      if (type==="OUT" && quantity>currentQuantity) throw new Error("出库数量超过当前库存。请先刷新库存。");
      const occurredAt = new Date(String(data.get("OccurredAt"))).toISOString();
      await updateItem(itemId, { Quantity: currentQuantity + (type === "IN" ? quantity : -quantity) });
      let movementError = null;
      try {
        await createMovement({
          Title: `${type==="IN"?"入库":"出库"}-${itemId}-${Date.now()}`,
          ItemId: itemId, Type: type, Quantity: quantity,
          OccurredAt: occurredAt,
          Operator: state.me?.displayName || state.me?.userPrincipalName || "",
          Note: String(data.get("Note")||"").trim(),
        });
      } catch (error) { movementError = error.message; }
      closeModal();
      await refresh();
      notify(movementError ? `数量已更新，但出入库记录写入失败：${movementError}` : "出入库记录已保存", movementError ? "error" : "success");
    }
  } catch (error) { notify(error.message, "error"); }
  finally { setBusy(false); }
});
state.page = isConfigured() ? "dashboard" : "settings";
render();
if (isConfigured()) {
  restoreSession().then((account) => { if (account) refresh(); })
    .catch((error) => notify(error.message, "error"));
}
