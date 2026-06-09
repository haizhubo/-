// ================================================================
//  书签管理器 Pro v3.0 — 核心业务逻辑
//  功能：链接检测(重试+超时)、闲置判定、智能分类、分类整理
//        一键归档、搜索排序、批量/单条删除、进度条
//        折叠面板、自定义确认弹窗、Toast 通知
// ================================================================

// ==================== 全局配置 ====================
const CONFIG = {
  CHECK_TIMEOUT: 3000,
  RETRY_TIMES: 1,
  UNUSED_DAYS: 30,
  CONCURRENCY: 5,
  UNUSED_KEYWORDS: ["临时", "测试", "temp", "test", "暂存", "过期", "废弃", "backup"],
  SKIP_PROTOCOLS: [
    "chrome:", "chrome-extension:", "edge:", "file:", "magnet:", "tel:",
    "javascript:", "about:", "data:", "ftp:", "mailto:", "blob:",
    "vscode:", "notion:", "obsidian:", "zotero:"
  ],
  CATEGORY_CONFIG: {
    "开发": { icon: "💻", color: "#3b82f6", soft: "rgba(59,130,246,0.12)" },
    "视频": { icon: "🎬", color: "#ec4899", soft: "rgba(236,72,153,0.12)" },
    "社交": { icon: "💬", color: "#10b981", soft: "rgba(16,185,129,0.12)" },
    "购物": { icon: "🛒", color: "#f59e0b", soft: "rgba(245,158,11,0.12)" },
    "文档": { icon: "📄", color: "#8b5cf6", soft: "rgba(139,92,246,0.12)" },
    "资讯": { icon: "📰", color: "#06b6d4", soft: "rgba(6,182,212,0.12)" },
    "搜索": { icon: "🔍", color: "#eab308", soft: "rgba(234,179,8,0.12)" },
    "其他": { icon: "📁", color: "#6b7280", soft: "rgba(107,114,128,0.12)" },
  },
  ORGANIZE_FOLDER_NAME: "📚 智能分类"
};

// ==================== 全局状态 ====================
// 扫描清理
let allBookmarks = [];
let invalidBookmarks = [];
let unusedBookmarks = [];
let validBookmarks = [];
let isScanning = false;

// 分类整理
let organizeBookmarks = [];  // 所有书签 (带路径/文件夹信息)
let folderTree = [];         // 文件夹树 [{id, title, path, bookmarks:[]}]
let categoryMap = {};        // 智能分类映射
let currentView = "folders"; // "folders" | "category"
let currentSort = "default"; // "default" | "name" | "domain" | "date"
let searchQuery = "";
let isOrganizing = false;

// ==================== DOM 缓存 ====================
const $ = (id) => document.getElementById(id);

// 扫描清理
const scanBtn       = $("scanBtn");
const delInvalidAll = $("delInvalidAll");
const delUnusedAll  = $("delUnusedAll");
const delSelected   = $("delSelected");
const selectAll     = $("selectAll");
const invertSelect  = $("invertSelect");
const selectCount   = $("selectCount");
const statsText     = $("statsText");
const progressWrap  = $("progressWrap");
const progressFill  = $("progressFill");
const progressLabel = $("progressLabel");
const statsSummary  = $("statsSummary");
const statTotal     = $("statTotal");
const statInvalid   = $("statInvalid");
const statUnused    = $("statUnused");
const statValid     = $("statValid");
const badgeInvalid  = $("badgeInvalid");
const badgeUnused   = $("badgeUnused");
const badgeValid    = $("badgeValid");
const invalidList   = $("invalidList");
const unusedList    = $("unusedList");
const sortedList    = $("sortedList");

// 分类整理
const searchInput      = $("searchInput");
const searchClear      = $("searchClear");
const loadBookmarksBtn = $("loadBookmarks");
const autoOrganize     = $("autoOrganize");
const categoryStats    = $("categoryStats");
const catStatText      = $("catStatText");
const categoryGroups   = $("categoryGroups");
const sortBar          = $("sortBar");

// Tab
const tabScan          = $("tabScan");
const tabOrganize      = $("tabOrganize");
const tabGlobalSearch  = $("tabGlobalSearch");

// 全局搜索
const gsInput   = $("gsInput");
const gsClear   = $("gsClear");
const gsMeta    = $("gsMeta");
const gsCount   = $("gsCount");
const gsSort    = $("gsSort");
const gsResults = $("gsResults");

// ==================== Tab 切换 ====================
document.querySelectorAll(".tab-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".tab-content").forEach(c => c.classList.remove("active"));
    if (tab === "scan") {
      tabScan.classList.add("active");
    } else if (tab === "organize") {
      tabOrganize.classList.add("active");
    } else if (tab === "globalsearch") {
      tabGlobalSearch.classList.add("active");
      // 切换到搜索tab时自动加载所有书签
      if (gsAllBookmarks.length === 0) loadAllBookmarksForSearch();
      setTimeout(() => gsInput.focus(), 100);
    }
  });
});

// ==================== 工具函数 ====================

/** 递归遍历所有书签节点 */
function traverseBookmarks(node, result = []) {
  if (node.url) result.push(node);
  if (node.children) {
    for (const child of node.children) {
      traverseBookmarks(child, result);
    }
  }
  return result;
}

/** 递归遍历并记录路径 */
function traverseWithPath(node, path = [], result = []) {
  if (node.url) {
    node._path = path.join(" / ");
    result.push(node);
  }
  if (node.children) {
    const nextPath = node.title ? [...path, node.title] : path;
    for (const child of node.children) {
      traverseWithPath(child, nextPath, result);
    }
  }
  return result;
}

/** 判断是否为内网 IP 地址 */
function isInnerNetwork(url) {
  try {
    const u = new URL(url);
    const host = u.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
    const parts = host.split(".").map(Number);
    if (parts.length === 4) {
      if (parts[0] === 10) return true;
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
      if (parts[0] === 192 && parts[1] === 168) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** 检测链接有效性 */
async function checkUrl(url) {
  for (const proto of CONFIG.SKIP_PROTOCOLS) {
    if (url.startsWith(proto)) {
      return { ok: true, reason: "special", label: "特殊协议" };
    }
  }
  if (isInnerNetwork(url)) {
    return { ok: true, reason: "inner", label: "内网地址" };
  }
  let lastError = "";
  for (let attempt = 0; attempt <= CONFIG.RETRY_TIMES; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), CONFIG.CHECK_TIMEOUT);
      await fetch(url, { mode: "no-cors", signal: controller.signal });
      clearTimeout(timer);
      return { ok: true, reason: "ok", label: "正常" };
    } catch (err) {
      lastError = err.name === "AbortError" ? "请求超时" : "连接失败";
    }
  }
  return { ok: false, reason: "fail", label: lastError };
}

/** 判断是否闲置书签 */
function isUnused(bookmark) {
  const now = Date.now();
  const expireMs = CONFIG.UNUSED_DAYS * 86400000;
  const text = ((bookmark.title || "") + (bookmark.url || "")).toLowerCase();
  if (!bookmark.dateLastUsed) return true;
  if (now - bookmark.dateLastUsed > expireMs) return true;
  return CONFIG.UNUSED_KEYWORDS.some(k => text.includes(k.toLowerCase()));
}

/** 智能分类 */
function getCategory(bookmark) {
  const url = (bookmark.url || "").toLowerCase();
  const title = (bookmark.title || "").toLowerCase();
  const combined = url + " " + title;

  if (/github|gitlab|stackoverflow|csdn|segmentfault|developer|npmjs|pypi|leetcode|codeforces|hackerrank|codepen|mdn/.test(combined)) return "开发";
  if (/bilibili|youtube|youku|iqiyi|netflix|tiktok|douyin|twitch|vimeo|acfun/.test(combined)) return "视频";
  if (/weibo|weixin|wechat|qq\.com|zhihu|douban|twitter|x\.com|facebook|instagram|reddit|telegram|discord/.test(combined)) return "社交";
  if (/taobao|jd\.com|pinduoduo|amazon|shopee|tmall|ebay|suning/.test(combined)) return "购物";
  if (/notion|doc|pdf|wiki|note|yuque|feishu|confluence|docs\.google|evernote|onenote/.test(combined)) return "文档";
  if (/news|sina|163\.com|sohu|bbc|cnn|reuters|xinhua|thepaper|ifeng/.test(combined)) return "资讯";
  if (/google|baidu|bing|search|duckduckgo|sogou/.test(combined)) return "搜索";
  return "其他";
}

/** 获取域名 */
function getDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 时间格式化 */
function formatTime(ts) {
  if (!ts) return "从未使用";
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** HTML 转义 */
function esc(str) {
  const div = document.createElement("div");
  div.textContent = str || "";
  return div.innerHTML;
}

/** 并发限制执行器 */
async function asyncPool(limit, items, fn) {
  const results = [];
  const executing = new Set();
  for (const [index, item] of items.entries()) {
    const p = fn(item, index).then(r => {
      executing.delete(p);
      return r;
    });
    results.push(p);
    executing.add(p);
    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }
  return Promise.all(results);
}

// ==================== UI 组件 ====================

/** 自定义确认弹窗 */
function showConfirm(title, msg) {
  return new Promise(resolve => {
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay";
    overlay.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">${title}</div>
        <div class="modal-msg">${msg}</div>
        <div class="modal-actions">
          <button class="modal-btn modal-btn-cancel" id="_modalCancel">取消</button>
          <button class="modal-btn modal-btn-confirm" id="_modalConfirm">确认</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    const cleanup = (result) => { overlay.remove(); resolve(result); };
    overlay.querySelector("#_modalCancel").onclick = () => cleanup(false);
    overlay.querySelector("#_modalConfirm").onclick = () => cleanup(true);
    overlay.addEventListener("click", e => { if (e.target === overlay) cleanup(false); });
  });
}

/** Toast 通知 */
function showToast(text, duration = 2200) {
  const el = document.createElement("div");
  el.className = "toast toast-success";
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => {
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 300);
  }, duration);
}

/** 更新进度条 */
function setProgress(current, total) {
  const pct = total === 0 ? 0 : Math.round((current / total) * 100);
  progressFill.style.width = pct + "%";
  progressLabel.textContent = `${current}/${total}`;
}

/** 锁定/解锁按钮 */
function lockUI(locked) {
  scanBtn.disabled = locked;
  selectAll.disabled = locked;
  invertSelect.disabled = locked;
  if (locked) {
    scanBtn.classList.add("scanning");
    delInvalidAll.disabled = true;
    delUnusedAll.disabled = true;
    delSelected.disabled = true;
  } else {
    scanBtn.classList.remove("scanning");
    // 根据实际数据状态恢复按钮
    delInvalidAll.disabled = invalidBookmarks.length === 0;
    delUnusedAll.disabled = unusedBookmarks.length === 0;
    const checkedCount = document.querySelectorAll(".item-check:checked").length;
    delSelected.disabled = checkedCount === 0;
  }
}

/** 更新选中计数，并同步删除选中按钮状态 */
function updateSelectCount() {
  const checked = document.querySelectorAll(".item-check:checked").length;
  const total = document.querySelectorAll(".item-check").length;
  if (total > 0 && checked > 0) {
    selectCount.textContent = `已选 ${checked}/${total}`;
  } else {
    selectCount.textContent = "";
  }
  delSelected.disabled = checked === 0;
}

// ==================== 扫描清理：渲染函数 ====================

function renderItem(item, extra = {}) {
  const title = esc(item.title || "无标题");
  const url = esc(item.url || "");
  const tipParts = [`标题：${item.title || "无标题"}`, `链接：${item.url || ""}`];
  if (extra.category) tipParts.push(`分类：${extra.category}`);
  if (extra.reason) tipParts.push(`状态：${extra.reason}`);
  const tip = esc(tipParts.join("\n"));

  let tagsHtml = "";
  if (extra.reasonTag) tagsHtml += extra.reasonTag;
  if (extra.categoryTag) tagsHtml += extra.categoryTag;

  return `
    <div class="bookmark-item" data-id="${item.id}">
      <label class="item-check-wrap">
        <input type="checkbox" class="item-check">
        <span class="item-check-visual"></span>
      </label>
      <div class="item-content" title="${tip}">
        <div class="item-title">${title}</div>
        <div class="item-url">${url}</div>
        <div class="item-meta">
          ${tagsHtml}
          <span class="item-time">${formatTime(item.dateLastUsed)}</span>
        </div>
      </div>
      <span class="item-del" data-del-id="${item.id}" title="删除此书签">×</span>
    </div>
  `;
}

function renderEmpty(icon, text) {
  return `<div class="empty-state"><span class="empty-icon">${icon}</span><span class="empty-text">${text}</span></div>`;
}

function renderInvalid(list) {
  badgeInvalid.textContent = list.length;
  if (list.length === 0) {
    invalidList.innerHTML = renderEmpty("✅", "暂无失效链接");
    return;
  }
  invalidList.innerHTML = list.map(item => {
    const label = item._checkResult?.label || "链接失效";
    return renderItem(item, {
      reason: label,
      reasonTag: `<span class="tag tag-reason-timeout">${esc(label)}</span>`
    });
  }).join("");
}

function renderUnused(list) {
  badgeUnused.textContent = list.length;
  if (list.length === 0) {
    unusedList.innerHTML = renderEmpty("✅", "暂无长期闲置书签");
    return;
  }
  unusedList.innerHTML = list.map(item => {
    let reason = "长期未使用";
    const text = ((item.title || "") + (item.url || "")).toLowerCase();
    if (!item.dateLastUsed) {
      reason = "从未使用";
    } else if (CONFIG.UNUSED_KEYWORDS.some(k => text.includes(k.toLowerCase()))) {
      reason = "包含临时关键词";
    }
    return renderItem(item, {
      reason,
      reasonTag: `<span class="tag tag-reason-unused">${reason}</span>`
    });
  }).join("");
}

function renderValid(list) {
  badgeValid.textContent = list.length;
  if (list.length === 0) {
    sortedList.innerHTML = renderEmpty("📭", "暂无有效书签");
    return;
  }
  sortedList.innerHTML = list.map(item => {
    const cat = getCategory(item);
    let extraTag = "";
    if (item._checkResult?.reason === "inner") {
      extraTag = `<span class="tag tag-reason-inner">内网地址</span>`;
    } else if (item._checkResult?.reason === "special") {
      extraTag = `<span class="tag tag-reason-protocol">特殊协议</span>`;
    }
    return renderItem(item, {
      category: cat,
      categoryTag: `<span class="tag tag-category">${cat}</span>` + extraTag
    });
  }).join("");
}

/** 绑定 checkbox 变化事件 */
function bindCheckboxEvents() {
  document.querySelectorAll(".item-check").forEach(cb => {
    cb.addEventListener("change", updateSelectCount);
  });
}

/** 绑定单条删除（事件委托） */
function bindSingleDel() {
  document.querySelectorAll(".panel-body").forEach(panel => {
    panel.onclick = async function(e) {
      const delBtn = e.target.closest(".item-del");
      if (!delBtn) return;
      const id = delBtn.dataset.delId;
      const item = delBtn.closest(".bookmark-item");
      const title = item?.querySelector(".item-title")?.textContent || "此书签";

      const ok = await showConfirm("删除确认", `确定要删除「${esc(title)}」吗？<br>此操作不可恢复。`);
      if (!ok) return;

      try {
        await chrome.bookmarks.remove(id);
        invalidBookmarks = invalidBookmarks.filter(b => b.id !== id);
        unusedBookmarks = unusedBookmarks.filter(b => b.id !== id);
        validBookmarks = validBookmarks.filter(b => b.id !== id);
        if (item) {
          item.style.transition = "all 0.25s ease";
          item.style.opacity = "0";
          item.style.maxHeight = "0";
          item.style.padding = "0";
          item.style.overflow = "hidden";
          setTimeout(() => {
            item.remove();
            updateBadgesAndStats();
            updateSelectCount();
          }, 260);
        }
        showToast("✅ 已删除");
      } catch (err) {
        showToast("❌ 删除失败：" + err.message);
      }
    };
  });
}

/** 更新徽章和统计 */
function updateBadgesAndStats() {
  const total = invalidBookmarks.length + unusedBookmarks.length + validBookmarks.length;
  badgeInvalid.textContent = invalidBookmarks.length;
  badgeUnused.textContent = unusedBookmarks.length;
  badgeValid.textContent = validBookmarks.length;
  statTotal.textContent = total;
  statInvalid.textContent = invalidBookmarks.length;
  statUnused.textContent = unusedBookmarks.length;
  statValid.textContent = validBookmarks.length;

  if (invalidBookmarks.length === 0 && invalidList.querySelector(".bookmark-item")) {
    invalidList.innerHTML = renderEmpty("✅", "暂无失效链接");
  }
  if (unusedBookmarks.length === 0 && unusedList.querySelector(".bookmark-item")) {
    unusedList.innerHTML = renderEmpty("✅", "暂无长期闲置书签");
  }
  if (validBookmarks.length === 0 && sortedList.querySelector(".bookmark-item")) {
    sortedList.innerHTML = renderEmpty("📭", "暂无有效书签");
  }

  delInvalidAll.disabled = invalidBookmarks.length === 0;
  delUnusedAll.disabled = unusedBookmarks.length === 0;
}

// ==================== 折叠面板 ====================
document.querySelectorAll(".panel-header").forEach(header => {
  header.addEventListener("click", () => {
    header.closest(".panel").classList.toggle("collapsed");
  });
});

// ==================== 核心扫描逻辑 ====================
scanBtn.addEventListener("click", async () => {
  if (isScanning) return;
  isScanning = true;

  allBookmarks = [];
  invalidBookmarks = [];
  unusedBookmarks = [];
  validBookmarks = [];

  lockUI(true);
  statsText.innerHTML = `<span class="stats-icon">⏳</span> 正在遍历书签列表...`;
  progressWrap.style.display = "flex";
  statsSummary.style.display = "none";
  setProgress(0, 1);

  invalidList.innerHTML = "";
  unusedList.innerHTML = "";
  sortedList.innerHTML = "";

  try {
    const tree = await chrome.bookmarks.getTree();
    allBookmarks = traverseBookmarks(tree[0]);
  } catch (err) {
    statsText.innerHTML = `<span class="stats-icon">❌</span> 获取书签失败：${esc(err.message)}`;
    lockUI(false);
    isScanning = false;
    return;
  }

  const total = allBookmarks.length;
  if (total === 0) {
    statsText.innerHTML = `<span class="stats-icon">📭</span> 未找到任何书签`;
    progressWrap.style.display = "none";
    lockUI(false);
    isScanning = false;
    return;
  }

  statsText.innerHTML = `<span class="stats-icon">🔍</span> 共 ${total} 个书签，正在检测链接...`;
  let completed = 0;

  await asyncPool(CONFIG.CONCURRENCY, allBookmarks, async (bm) => {
    const res = await checkUrl(bm.url);
    bm._checkResult = res;
    const unused = isUnused(bm);

    if (!res.ok) {
      invalidBookmarks.push(bm);
    } else if (unused) {
      unusedBookmarks.push(bm);
    } else {
      validBookmarks.push(bm);
    }

    completed++;
    setProgress(completed, total);
    statsText.innerHTML = `<span class="stats-icon">🔍</span> 检测进度 ${completed}/${total} — ${esc(res.label)}`;
  });

  validBookmarks.sort((a, b) => (b.dateLastUsed || 0) - (a.dateLastUsed || 0));

  renderInvalid(invalidBookmarks);
  renderUnused(unusedBookmarks);
  renderValid(validBookmarks);
  bindSingleDel();
  bindCheckboxEvents();

  statsSummary.style.display = "flex";
  progressWrap.style.display = "none";
  statsText.innerHTML = `<span class="stats-icon">✅</span> 扫描完成`;
  statTotal.textContent = total;
  statInvalid.textContent = invalidBookmarks.length;
  statUnused.textContent = unusedBookmarks.length;
  statValid.textContent = validBookmarks.length;

  lockUI(false);
  isScanning = false;

  showToast(`🎉 扫描完成，共 ${total} 个书签`);
});

// ==================== 批量删除：全部失效 ====================
delInvalidAll.addEventListener("click", async () => {
  if (invalidBookmarks.length === 0) return;
  const ok = await showConfirm(
    "批量删除失效链接",
    `确定要删除 <strong>${invalidBookmarks.length}</strong> 个失效链接吗？<br>此操作不可恢复！`
  );
  if (!ok) return;

  lockUI(true);
  let count = 0;
  for (const item of invalidBookmarks) {
    try { await chrome.bookmarks.remove(item.id); count++; } catch {}
  }
  invalidBookmarks = [];
  renderInvalid(invalidBookmarks);
  updateBadgesAndStats();
  lockUI(false);
  showToast(`✅ 已删除 ${count} 个失效链接`);
});

// ==================== 批量删除：全部闲置 ====================
delUnusedAll.addEventListener("click", async () => {
  if (unusedBookmarks.length === 0) return;
  const ok = await showConfirm(
    "批量删除闲置书签",
    `确定要删除 <strong>${unusedBookmarks.length}</strong> 个闲置书签吗？<br>此操作不可恢复！`
  );
  if (!ok) return;

  lockUI(true);
  let count = 0;
  for (const item of unusedBookmarks) {
    try { await chrome.bookmarks.remove(item.id); count++; } catch {}
  }
  unusedBookmarks = [];
  renderUnused(unusedBookmarks);
  updateBadgesAndStats();
  lockUI(false);
  showToast(`✅ 已删除 ${count} 个闲置书签`);
});

// ==================== 全选 ====================
selectAll.addEventListener("change", () => {
  document.querySelectorAll(".item-check").forEach(cb => {
    cb.checked = selectAll.checked;
  });
  updateSelectCount();
});

// ==================== 反选 ====================
invertSelect.addEventListener("click", () => {
  document.querySelectorAll(".item-check").forEach(cb => {
    cb.checked = !cb.checked;
  });
  selectAll.checked = false;
  updateSelectCount();
});

// ==================== 删除选中 ====================
delSelected.addEventListener("click", async () => {
  const checked = document.querySelectorAll(".item-check:checked");
  if (checked.length === 0) {
    showToast("⚠️ 请先勾选需要删除的书签");
    return;
  }

  const ok = await showConfirm(
    "删除选中项",
    `确定要删除选中的 <strong>${checked.length}</strong> 个书签吗？<br>此操作不可恢复！`
  );
  if (!ok) return;

  lockUI(true);
  const ids = Array.from(checked).map(el => el.closest(".bookmark-item").dataset.id);
  let count = 0;
  for (const id of ids) {
    try { await chrome.bookmarks.remove(id); count++; } catch {}
  }

  const idSet = new Set(ids);
  invalidBookmarks = invalidBookmarks.filter(b => !idSet.has(b.id));
  unusedBookmarks = unusedBookmarks.filter(b => !idSet.has(b.id));
  validBookmarks = validBookmarks.filter(b => !idSet.has(b.id));

  renderInvalid(invalidBookmarks);
  renderUnused(unusedBookmarks);
  renderValid(validBookmarks);
  bindSingleDel();
  bindCheckboxEvents();
  updateBadgesAndStats();
  updateSelectCount();
  selectAll.checked = false;

  lockUI(false);
  delSelected.disabled = false;
  showToast(`✅ 已删除 ${count} 个书签`);
});

// ================================================================
//  分类整理 Tab
// ================================================================




// ==================== 视图模式切换 ====================
document.querySelectorAll(".view-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".view-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    currentView = btn.dataset.view;

    // 排序栏只在文件夹视图下可见
    sortBar.style.display = currentView === "folders" ? "flex" : "none";
    autoOrganize.disabled = organizeBookmarks.length === 0 || currentView !== "folders";

    if (organizeBookmarks.length > 0) renderOrganizeView();
  });
});

// ==================== 排序 Chips ====================
document.querySelectorAll(".sort-chip").forEach(chip => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".sort-chip").forEach(c => c.classList.remove("active"));
    chip.classList.add("active");
    currentSort = chip.dataset.sort;
    if (organizeBookmarks.length > 0 && currentView === "folders") renderOrganizeView();
  });
});

// ==================== 加载书签 ====================
loadBookmarksBtn.addEventListener("click", async () => {
  loadBookmarksBtn.disabled = true;
  loadBookmarksBtn.innerHTML = `
    <svg class="btn-icon spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg>
    加载中...
  `;

  try {
    const tree = await chrome.bookmarks.getTree();

    // 清空
    organizeBookmarks = [];
    folderTree = [];
    categoryMap = {};

    // 递归构建文件夹树 (保留原始结构)
    buildFolderTree(tree[0], []);

    // 构建智能分类映射
    for (const bm of organizeBookmarks) {
      const cat = getCategory(bm);
      bm._category = cat;
      if (!categoryMap[cat]) categoryMap[cat] = [];
      categoryMap[cat].push(bm);
    }

    // 更新 UI
    autoOrganize.disabled = currentView !== "folders" || organizeBookmarks.length === 0;
    sortBar.style.display = currentView === "folders" ? "flex" : "none";
    categoryStats.style.display = "flex";
    updateOrganizeStats();
    renderOrganizeView();

    showToast(`📂 已加载 ${organizeBookmarks.length} 个书签，${folderTree.length} 个文件夹`);
  } catch (err) {
    showToast("❌ 加载失败：" + err.message);
  }

  loadBookmarksBtn.disabled = false;
  loadBookmarksBtn.innerHTML = `
    <svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg>
    重新加载
  `;
});

/**
 * 递归构建文件夹树，仅收录含书签的文件夹
 * 每个文件夹保留其原始书签顺序（dateAdded index）
 */
function buildFolderTree(node, pathParts) {
  if (node.url) {
    // 这是书签
    node._path = pathParts.join(" / ") || "书签栏";
    node._folderId = node.parentId;
    node._folderTitle = pathParts[pathParts.length - 1] || "书签栏";
    organizeBookmarks.push(node);
    return;
  }

  // 这是文件夹
  if (!node.children || node.children.length === 0) return;

  // 直接子书签
  const directBookmarks = node.children.filter(c => c.url);

  // 如果此文件夹有直接书签，加入文件夹树
  if (directBookmarks.length > 0 && node.id !== "0") {
    const folderPathStr = pathParts.join(" / ") || node.title || "书签栏";
    // 为每个书签标记所属文件夹
    directBookmarks.forEach(bm => {
      bm._path = folderPathStr;
      bm._folderId = node.id;
      bm._folderTitle = node.title || "书签栏";
      bm._originalIndex = node.children.indexOf(bm);
    });
    organizeBookmarks.push(...directBookmarks);

    folderTree.push({
      id: node.id,
      title: node.title || "书签栏",
      path: folderPathStr,
      bookmarks: directBookmarks
    });
  }

  // 递归子文件夹
  const subFolderPath = (node.id === "0" || !node.title) ? pathParts : [...pathParts, node.title];
  for (const child of node.children) {
    if (!child.url) {
      buildFolderTree(child, subFolderPath);
    }
  }
}

function updateOrganizeStats() {
  if (currentView === "folders") {
    catStatText.textContent = `共 ${organizeBookmarks.length} 个书签，${folderTree.length} 个文件夹`;
  } else {
    const catCount = Object.keys(categoryMap).length;
    catStatText.textContent = `共 ${organizeBookmarks.length} 个书签，${catCount} 个智能分类`;
  }
}

// ==================== 渲染主入口 ====================
function renderOrganizeView() {
  updateOrganizeStats();
  if (currentView === "folders") {
    renderFolderView();
  } else {
    renderCategoryView();
  }
}

// ================================================================
//  文件夹视图 — 按原有文件夹分组，支持文件夹内搜索和排序
// ================================================================
function renderFolderView() {
  const query = searchQuery.toLowerCase();

  // 过滤并排序每个文件夹内的书签
  let renderedCount = 0;
  let renderedFolders = 0;

  let html = "";

  for (const folder of folderTree) {
    let items = [...folder.bookmarks];

    // 搜索过滤（文件夹内）
    if (query) {
      items = items.filter(bm => {
        const text = ((bm.title || "") + " " + (bm.url || "")).toLowerCase();
        return text.includes(query);
      });
    }

    if (items.length === 0) continue;

    // 排序
    items = sortItems(items);

    renderedFolders++;
    renderedCount += items.length;

    html += `
      <div class="cat-group" data-folder-id="${folder.id}">
        <div class="cat-group-header">
          <div class="cat-group-title">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" style="color:var(--accent);flex-shrink:0"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>
            <span class="cat-name">${esc(folder.title)}</span>
            <span class="cat-badge" style="background:var(--accent-soft);color:var(--accent)">${items.length}</span>
            <span class="folder-path-badge" title="${esc(folder.path)}">${esc(folder.path)}</span>
          </div>
          <svg class="cat-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
        </div>
        <div class="cat-group-body">
          ${items.map(bm => renderOrgItem(bm, true)).join("")}
        </div>
      </div>
    `;
  }

  if (renderedCount === 0) {
    categoryGroups.innerHTML = `
      <div class="organize-empty">
        <div class="organize-empty-icon">${query ? "🔍" : "📂"}</div>
        <div class="organize-empty-title">${query ? "未找到匹配项" : "暂无书签"}</div>
        <div class="organize-empty-desc">${query ? "尝试修改搜索关键词" : "点击「加载书签」按钮"}</div>
      </div>
    `;
    return;
  }

  categoryGroups.innerHTML = html;
  bindCatGroupToggle();
  bindOrgItemActions();
}

// ================================================================
//  智能分类视图 — 按 AI 分类显示（仅查看，不移动文件夹）
// ================================================================
function renderCategoryView() {
  const query = searchQuery.toLowerCase();

  let filtered = [...organizeBookmarks];
  if (query) {
    filtered = filtered.filter(bm => {
      const text = ((bm.title || "") + " " + (bm.url || "")).toLowerCase();
      return text.includes(query);
    });
  }

  if (filtered.length === 0) {
    categoryGroups.innerHTML = `
      <div class="organize-empty">
        <div class="organize-empty-icon">🔍</div>
        <div class="organize-empty-title">未找到匹配项</div>
        <div class="organize-empty-desc">尝试修改搜索关键词</div>
      </div>
    `;
    return;
  }

  // 按智能分类分组
  const groups = {};
  for (const bm of filtered) {
    const cat = bm._category || getCategory(bm);
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(bm);
  }

  const catOrder = Object.keys(CONFIG.CATEGORY_CONFIG);
  const sortedCats = Object.keys(groups).sort((a, b) => {
    const ia = catOrder.indexOf(a);
    const ib = catOrder.indexOf(b);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
  });

  let html = "";
  for (const cat of sortedCats) {
    const items = groups[cat];
    const cfg = CONFIG.CATEGORY_CONFIG[cat] || CONFIG.CATEGORY_CONFIG["其他"];

    html += `
      <div class="cat-group" data-cat="${esc(cat)}">
        <div class="cat-group-header">
          <div class="cat-group-title">
            <span class="cat-icon">${cfg.icon}</span>
            <span class="cat-name">${esc(cat)}</span>
            <span class="cat-badge" style="background:${cfg.soft};color:${cfg.color}">${items.length}</span>
          </div>
          <svg class="cat-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
        </div>
        <div class="cat-group-body">
          ${items.map(bm => renderOrgItem(bm, false)).join("")}
        </div>
      </div>
    `;
  }

  categoryGroups.innerHTML = html;
  bindCatGroupToggle();
  bindOrgItemActions();
}

// ==================== 渲染单条书签 ====================
function renderOrgItem(bm, showFolderPath) {
  const title = esc(bm.title || "无标题");
  const domain = getDomain(bm.url);
  const cat = bm._category || getCategory(bm);
  const cfg = CONFIG.CATEGORY_CONFIG[cat] || CONFIG.CATEGORY_CONFIG["其他"];

  const catTag = `<span class="tag" style="background:${cfg.soft};color:${cfg.color}">${cfg.icon} ${esc(cat)}</span>`;
  const pathTag = showFolderPath ? "" : `<span class="cat-item-path" title="${esc(bm._path || "")}">📂 ${esc(bm._path || "书签栏")}</span>`;

  return `
    <div class="cat-item" data-id="${bm.id}">
      <div class="cat-item-favicon">
        <img src="https://www.google.com/s2/favicons?domain=${getDomain(bm.url)}&sz=16"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex'"
             width="16" height="16" style="border-radius:3px;">
        <span class="cat-item-favicon-fallback" style="display:none">${cfg.icon}</span>
      </div>
      <div class="cat-item-main">
        <div class="cat-item-title">${title}</div>
        <div class="cat-item-url">${domain || esc(bm.url || "")}</div>
        <div class="cat-item-meta">
          ${catTag}
          ${pathTag}
        </div>
      </div>
      <div class="cat-item-actions">
        <a class="cat-item-open" href="${esc(bm.url)}" target="_blank" title="打开链接">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
        <span class="cat-item-del" data-del-id="${bm.id}" title="删除此书签">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </span>
      </div>
    </div>
  `;
}

/** 排序辅助：按 currentSort 排序书签列表 */
function sortItems(items) {
  if (currentSort === "default") return items; // 保持原始顺序
  const sorted = [...items];
  switch (currentSort) {
    case "name":
      sorted.sort((a, b) => (a.title || "").localeCompare(b.title || "", "zh-CN"));
      break;
    case "domain":
      sorted.sort((a, b) => getDomain(a.url).localeCompare(getDomain(b.url)));
      break;
    case "date":
      sorted.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));
      break;
  }
  return sorted;
}

/** 分类组折叠 */
function bindCatGroupToggle() {
  document.querySelectorAll(".cat-group-header").forEach(header => {
    header.addEventListener("click", () => {
      header.closest(".cat-group").classList.toggle("collapsed");
    });
  });
}

/** 书签操作（删除，使用事件委托） */
function bindOrgItemActions() {
  categoryGroups.onclick = async function(e) {
    // 忽略外链点击
    if (e.target.closest(".cat-item-open")) return;

    const delBtn = e.target.closest(".cat-item-del");
    if (!delBtn) return;

    const id = delBtn.dataset.delId;
    const item = delBtn.closest(".cat-item");
    const title = item?.querySelector(".cat-item-title")?.textContent || "此书签";

    const ok = await showConfirm("删除确认", `确定要删除「${esc(title)}」吗？<br>此操作不可恢复。`);
    if (!ok) return;

    try {
      await chrome.bookmarks.remove(id);

      // 从数据中移除
      organizeBookmarks = organizeBookmarks.filter(b => b.id !== id);
      folderTree.forEach(f => { f.bookmarks = f.bookmarks.filter(b => b.id !== id); });
      for (const cat in categoryMap) {
        categoryMap[cat] = categoryMap[cat].filter(b => b.id !== id);
        if (categoryMap[cat].length === 0) delete categoryMap[cat];
      }

      if (item) {
        item.style.transition = "all 0.22s ease";
        item.style.opacity = "0";
        item.style.maxHeight = "0";
        item.style.padding = "0";
        item.style.margin = "0";
        item.style.overflow = "hidden";
        setTimeout(() => {
          item.remove();
          updateOrganizeStats();
          // 更新分组徽章和移除空组
          document.querySelectorAll(".cat-group").forEach(g => {
            const count = g.querySelectorAll(".cat-item").length;
            const badge = g.querySelector(".cat-badge");
            if (badge) badge.textContent = count;
            if (count === 0) {
              g.style.transition = "all 0.22s ease";
              g.style.opacity = "0";
              setTimeout(() => g.remove(), 220);
            }
          });
        }, 230);
      }
      showToast("✅ 已删除");
    } catch (err) {
      showToast("❌ 删除失败：" + err.message);
    }
  };
}

// ==================== 搜索 ====================
searchInput.addEventListener("input", () => {
  searchQuery = searchInput.value.trim().toLowerCase();
  searchClear.style.display = searchQuery ? "flex" : "none";
  if (organizeBookmarks.length > 0) renderOrganizeView();
});

searchClear.addEventListener("click", () => {
  searchInput.value = "";
  searchQuery = "";
  searchClear.style.display = "none";
  if (organizeBookmarks.length > 0) renderOrganizeView();
});

// ==================== 应用排序（文件夹内重排） ====================
// 只在"文件夹视图"下可用，通过 chrome.bookmarks.move 将书签在原文件夹内重排
// 不移动到任何新文件夹，完全保留原有分类结构
autoOrganize.addEventListener("click", async () => {
  if (isOrganizing || organizeBookmarks.length === 0 || currentView !== "folders") return;
  if (currentSort === "default") {
    showToast("⚠️ 已是默认顺序，无需应用");
    return;
  }

  const sortLabel = { name: "名称", domain: "域名", date: "添加时间" }[currentSort] || currentSort;
  const ok = await showConfirm(
    "📋 应用文件夹排序",
    `将把每个文件夹内的书签按「<strong>${sortLabel}</strong>」重新排列。<br><br>` +
    `<span style="color:var(--accent)">✅ 此操作只改变书签在文件夹内的排列顺序，<br>不会移动到其他文件夹，也不会创建新文件夹。</span>`
  );
  if (!ok) return;

  isOrganizing = true;
  autoOrganize.disabled = true;
  autoOrganize.innerHTML = `
    <svg class="btn-icon spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M21 12a9 9 0 11-6.219-8.56"/></svg>
    应用中...
  `;

  let totalMoved = 0;
  let errors = 0;

  try {
    for (const folder of folderTree) {
      if (folder.bookmarks.length < 2) continue;

      const sorted = sortItems([...folder.bookmarks]);

      // 按新顺序移动（每次 move 到末尾，再依次排列）
      for (let i = 0; i < sorted.length; i++) {
        try {
          await chrome.bookmarks.move(sorted[i].id, {
            parentId: folder.id,
            index: i
          });
          totalMoved++;
        } catch (err) {
          errors++;
          console.warn(`排序书签失败 ${sorted[i].id}:`, err);
        }
      }
    }

    if (errors === 0) {
      showToast(`✅ 排序完成！共调整 ${totalMoved} 个书签`);
    } else {
      showToast(`⚠️ 完成，${totalMoved} 个成功，${errors} 个失败`);
    }

    // 重新加载以反映新顺序
    setTimeout(() => loadBookmarksBtn.click(), 600);

  } catch (err) {
    showToast("❌ 排序失败：" + err.message);
  }

  isOrganizing = false;
  autoOrganize.disabled = false;
  autoOrganize.innerHTML = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 3 18 9"/><line x1="12" y1="3" x2="12" y2="21"/></svg>
    应用排序
  `;
});


// ================================================================
//  全局搜索 Tab
// ================================================================

let gsAllBookmarks = [];   // 所有书签（含路径），切换 tab 时加载
let gsDebounceTimer = null;

/** 递归遍历所有书签并记录路径，专供全局搜索使用 */
function traverseForSearch(node, pathParts, result) {
  if (node.url) {
    result.push({
      id:       node.id,
      title:    node.title || "",
      url:      node.url || "",
      parentId: node.parentId,
      dateAdded: node.dateAdded || 0,
      path:     pathParts.join(" / ") || "书签栏"
    });
    return;
  }
  const nextPath = (node.id !== "0" && node.title) ? [...pathParts, node.title] : pathParts;
  if (node.children) {
    for (const child of node.children) traverseForSearch(child, nextPath, result);
  }
}

/** 加载全部书签到 gsAllBookmarks */
async function loadAllBookmarksForSearch() {
  try {
    const tree = await chrome.bookmarks.getTree();
    gsAllBookmarks = [];
    traverseForSearch(tree[0], [], gsAllBookmarks);
  } catch (err) {
    console.error("搜索加载失败:", err);
  }
}

/** 高亮关键词 */
function highlight(text, query) {
  if (!query) return esc(text);
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(${escaped})`, "gi");
  return esc(text).replace(re, `<mark class="hl">$1</mark>`);
}

/** 计算相关度得分 */
function relevanceScore(bm, q) {
  const title = (bm.title || "").toLowerCase();
  const url = (bm.url || "").toLowerCase();
  const path = (bm.path || "").toLowerCase();
  let score = 0;
  if (title === q) score += 100;
  else if (title.startsWith(q)) score += 60;
  else if (title.includes(q)) score += 30;
  if (url.includes(q)) score += 20;
  if (path.includes(q)) score += 10;
  return score;
}

/** 执行搜索并渲染 */
function doSearch() {
  const raw = gsInput.value.trim();
  gsClear.style.display = raw ? "flex" : "none";

  if (!raw) {
    gsMeta.style.display = "none";
    gsResults.innerHTML = `
      <div class="organize-empty">
        <div class="organize-empty-icon">🔍</div>
        <div class="organize-empty-title">全局书签搜索</div>
        <div class="organize-empty-desc">输入关键词即时搜索全部书签<br>支持标题、网址、文件夹路径搜索</div>
      </div>`;
    return;
  }

  // 支持多关键词（空格分隔）
  const keywords = raw.toLowerCase().split(/\s+/).filter(Boolean);

  let results = gsAllBookmarks.filter(bm => {
    const combined = (bm.title + " " + bm.url + " " + bm.path).toLowerCase();
    return keywords.every(k => combined.includes(k));
  });

  // 排序
  const sortMode = gsSort.value;
  if (sortMode === "relevance") {
    results.sort((a, b) => relevanceScore(b, keywords[0]) - relevanceScore(a, keywords[0]));
  } else if (sortMode === "name") {
    results.sort((a, b) => (a.title || "").localeCompare(b.title || "", "zh-CN"));
  } else if (sortMode === "date") {
    results.sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0));
  } else if (sortMode === "domain") {
    results.sort((a, b) => getDomain(a.url).localeCompare(getDomain(b.url)));
  }

  gsMeta.style.display = "flex";
  gsCount.textContent = results.length === 0
    ? "未找到匹配结果"
    : ("找到 " + results.length + " 个书签");

  if (results.length === 0) {
    gsResults.innerHTML = `
      <div class="organize-empty">
        <div class="organize-empty-icon">😶</div>
        <div class="organize-empty-title">未找到匹配结果</div>
        <div class="organize-empty-desc">尝试使用不同的关键词<br>或检查拼写是否正确</div>
      </div>`;
    return;
  }

  // 渲染结果
  const firstKw = keywords[0] || "";
  const html = results.map(bm => {
    const cat = getCategory(bm);
    const cfg = CONFIG.CATEGORY_CONFIG[cat] || CONFIG.CATEGORY_CONFIG["其他"];
    const domain = getDomain(bm.url);
    const titleHl = highlight(bm.title || "无标题", firstKw);
    const urlHl   = highlight(domain || bm.url, firstKw);
    const pathHl  = highlight(bm.path, firstKw);

    return (
      '<div class="gs-item" data-id="' + bm.id + '">' +
        '<div class="cat-item-favicon">' +
          '<img src="https://www.google.com/s2/favicons?domain=' + domain + '&sz=16"' +
               ' onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\'"' +
               ' width="16" height="16" style="border-radius:3px;">' +
          '<span class="cat-item-favicon-fallback" style="display:none">' + cfg.icon + '</span>' +
        '</div>' +
        '<div class="gs-item-main">' +
          '<div class="gs-item-title">' + titleHl + '</div>' +
          '<div class="gs-item-url">' + urlHl + '</div>' +
          '<div class="gs-item-meta">' +
            '<span class="tag" style="background:' + cfg.soft + ';color:' + cfg.color + '">' + cfg.icon + ' ' + esc(cat) + '</span>' +
            '<span class="cat-item-path">📂 ' + pathHl + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="cat-item-actions">' +
          '<a class="cat-item-open" href="' + esc(bm.url) + '" target="_blank" title="打开链接">' +
            '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>' +
          '</a>' +
          '<span class="cat-item-del" data-del-id="' + bm.id + '" title="删除此书签">' +
            '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
          '</span>' +
        '</div>' +
      '</div>'
    );
  }).join("");

  gsResults.innerHTML = '<div class="gs-list">' + html + '</div>';
  bindGsActions();
}

/** 绑定搜索结果操作 */
function bindGsActions() {
  gsResults.onclick = async function(e) {
    if (e.target.closest(".cat-item-open")) return;
    const delBtn = e.target.closest(".cat-item-del");
    if (!delBtn) return;
    const id = delBtn.dataset.delId;
    const item = delBtn.closest(".gs-item");
    const title = item ? (item.querySelector(".gs-item-title") || {}).textContent || "此书签" : "此书签";
    const ok = await showConfirm("删除确认", "确定要删除「" + esc(title) + "」吗？<br>此操作不可恢复。");
    if (!ok) return;
    try {
      await chrome.bookmarks.remove(id);
      // 同步从所有数据集中移除，保证跨 Tab 数据一致
      gsAllBookmarks = gsAllBookmarks.filter(b => b.id !== id);
      organizeBookmarks = organizeBookmarks.filter(b => b.id !== id);
      folderTree.forEach(f => { f.bookmarks = f.bookmarks.filter(b => b.id !== id); });
      for (const cat in categoryMap) {
        categoryMap[cat] = categoryMap[cat].filter(b => b.id !== id);
        if (categoryMap[cat].length === 0) delete categoryMap[cat];
      }
      if (item) {
        item.style.transition = "all 0.22s ease";
        item.style.opacity = "0";
        item.style.maxHeight = "0";
        item.style.padding = "0";
        item.style.margin = "0";
        item.style.overflow = "hidden";
        setTimeout(() => { item.remove(); doSearch(); }, 230);
      }
      showToast("✅ 已删除");
    } catch (err) {
      showToast("❌ 删除失败：" + err.message);
    }
  };
}

// ==================== 全局搜索事件 ====================
gsInput.addEventListener("input", () => {
  clearTimeout(gsDebounceTimer);
  gsDebounceTimer = setTimeout(doSearch, 120);
});

gsInput.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    gsInput.value = "";
    gsClear.style.display = "none";
    doSearch();
  }
});

gsClear.addEventListener("click", () => {
  gsInput.value = "";
  gsClear.style.display = "none";
  doSearch();
  gsInput.focus();
});

gsSort.addEventListener("change", doSearch);
