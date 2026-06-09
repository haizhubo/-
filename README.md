# 书签管理器 Pro

<div align="center">

![版本](https://img.shields.io/badge/版本-v3.0-blue?style=flat-square)
![Manifest](https://img.shields.io/badge/Manifest-V3-green?style=flat-square)
![许可](https://img.shields.io/badge/许可-MIT-purple?style=flat-square)
![平台](https://img.shields.io/badge/平台-Chrome%20%7C%20Edge-orange?style=flat-square)

**一款功能强大的浏览器书签管理扩展，支持智能检测失效链接、清理闲置书签、分类整理和全局搜索。**

</div>

---

## ✨ 功能特性

### 🔍 扫描清理
- **链接有效性检测** — 自动并发检测所有书签链接是否可访问，支持超时重试机制
- **失效链接识别** — 将连接超时、连接失败的书签标记为「失效」，一键批量删除
- **闲置书签识别** — 基于 `dateLastUsed` 判断长期未访问（默认30天）的书签，并检测含「临时」「测试」等关键词的书签
- **实时进度条** — 扫描过程中实时展示进度和当前检测状态
- **统计摘要** — 扫描完成后显示总计/失效/闲置/正常四类书签数量

### 📂 分类整理
- **文件夹视图** — 按原有书签文件夹树状结构浏览，展示路径层级
- **智能分类视图** — 自动将书签归类为开发、视频、社交、购物、文档、资讯、搜索、其他八大类别
- **排序功能** — 支持默认顺序、按名称、按域名、按添加时间四种排序方式
- **应用排序** — 将排序结果写回浏览器（使用 `chrome.bookmarks.move`），只调整文件夹内顺序，不移动到其他文件夹
- **关键词搜索** — 在当前视图内实时过滤书签

### 🌐 全局搜索
- **全书签实时搜索** — 切换到该 Tab 时自动加载全部书签，输入即时响应
- **多关键词支持** — 空格分隔多个关键词，执行 AND 逻辑过滤
- **多字段搜索** — 同时搜索书签标题、URL、所在文件夹路径
- **相关度排序** — 支持按相关度、名称、添加时间、域名排序搜索结果
- **关键词高亮** — 匹配词在结果中以黄色高亮显示

### 🛡️ 通用功能
- **批量操作** — 全选/反选/删除选中，支持跨面板批量删除
- **单条删除** — 每条书签支持独立删除，配有确认弹窗防止误操作
- **折叠面板** — 各分类面板支持点击折叠/展开
- **Toast 通知** — 操作结果实时提示
- **跨 Tab 数据同步** — 在任意 Tab 删除书签后，其他 Tab 的内存数据同步更新

---

## 📁 项目结构

```
书签管理插件/
├── manifest.json          # 扩展清单文件（Manifest V3）
├── popup.html             # 弹出窗口 HTML 结构
├── popup.js               # 核心业务逻辑（~1380 行）
├── style.css              # 暗色主题样式（~1650 行）
├── icon16.png             # 工具栏图标 16×16
├── icon48.png             # 扩展管理页图标 48×48
├── icon128.png            # Chrome 应用商店图标 128×128
├── generate_icons.html    # 图标生成工具（开发用）
└── README.md              # 项目说明文档
```

---

## 🚀 安装方法

### 开发者模式安装（推荐）

1. 克隆或下载本项目到本地文件夹
2. 打开 Chrome/Edge 浏览器，访问 `chrome://extensions/` 或 `edge://extensions/`
3. 右上角开启 **「开发者模式」**
4. 点击 **「加载已解压的扩展程序」**
5. 选择项目文件夹（包含 `manifest.json` 的目录）
6. 扩展图标将出现在浏览器工具栏

> ⚠️ 注意：Manifest V3 要求 `host_permissions` 中包含 `<all_urls>` 才能检测外部链接，安装时浏览器会提示相关权限请求，这是正常行为。

---

## 📖 使用指南

### 扫描清理 Tab

| 步骤 | 操作 |
|------|------|
| 1 | 点击「扫描检测」按钮开始扫描 |
| 2 | 等待进度条完成（书签越多耗时越长） |
| 3 | 查看「链接失效」「长期闲置」「正常有效」三个面板 |
| 4 | 可批量删除失效/闲置书签，或勾选后删除选中项 |
| 5 | 单条书签右侧「×」按钮可单独删除 |

**参数说明：**
- 检测超时：3 秒/次，失败后自动重试 1 次
- 闲置阈值：30 天未使用
- 并发数：同时检测 5 个链接
- 特殊协议（chrome:// file:// javascript: 等）自动跳过，标记为正常
- 内网 IP（localhost、192.168.x.x 等）自动标记为正常

### 分类整理 Tab

1. 点击「加载书签」加载全部书签数据
2. 使用右上角切换「文件夹」/「智能分类」视图
3. 在文件夹视图下，可通过排序 Chips 选择排序方式
4. 点击「应用排序」将当前排序写回浏览器（不可逆，需确认）
5. 顶部搜索框可在当前视图内实时过滤

**智能分类规则（基于 URL + 标题关键词匹配）：**

| 分类 | 识别特征 |
|------|---------|
| 💻 开发 | github、stackoverflow、csdn、npm、leetcode、mdn 等 |
| 🎬 视频 | bilibili、youtube、youku、netflix、twitch 等 |
| 💬 社交 | weibo、twitter、facebook、zhihu、reddit、discord 等 |
| 🛒 购物 | taobao、jd.com、amazon、pinduoduo、tmall 等 |
| 📄 文档 | notion、doc、pdf、wiki、yuque、feishu、evernote 等 |
| 📰 资讯 | news、sina、163.com、bbc、cnn、xinhua 等 |
| 🔍 搜索 | google、baidu、bing、duckduckgo 等 |
| 📁 其他 | 以上均不匹配时 |

### 全局搜索 Tab

1. 切换到「全局搜索」Tab（自动加载书签数据）
2. 在搜索框输入关键词，结果即时更新
3. 多关键词用空格分隔（如：`github python`）
4. 右上角可切换结果排序方式
5. 结果条目支持直接打开链接或删除书签

---

## ⚙️ 技术实现

### 核心架构

```
popup.js
├── CONFIG                    # 全局配置常量
├── 全局状态变量
│   ├── 扫描清理模块          # allBookmarks / invalidBookmarks / unusedBookmarks / validBookmarks
│   ├── 分类整理模块          # organizeBookmarks / folderTree / categoryMap
│   └── 全局搜索模块          # gsAllBookmarks
├── 工具函数
│   ├── traverseBookmarks()   # 递归遍历书签树
│   ├── traverseWithPath()    # 遍历并记录文件夹路径
│   ├── traverseForSearch()   # 为全局搜索构建扁平书签列表
│   ├── checkUrl()            # 链接有效性检测（fetch + AbortController）
│   ├── isUnused()            # 闲置书签判断逻辑
│   ├── getCategory()         # 智能分类（正则匹配）
│   ├── asyncPool()           # 并发限制执行器
│   └── esc()                 # HTML 转义（防 XSS）
├── UI 组件
│   ├── showConfirm()         # 自定义确认弹窗
│   ├── showToast()           # Toast 通知
│   └── setProgress()         # 进度条更新
└── 事件处理
    ├── 扫描清理事件          # scanBtn / delInvalidAll / delUnusedAll / delSelected
    ├── 分类整理事件          # loadBookmarks / viewToggle / sortChips / autoOrganize
    └── 全局搜索事件          # gsInput（防抖 120ms） / gsSort / gsClear
```

### 关键技术点

- **链接检测**：使用 `fetch` + `mode: 'no-cors'` + `AbortController` 实现非阻塞式超时检测，无跨域限制
- **并发控制**：`asyncPool` 函数控制最大并发数为 5，避免同时发起过多请求
- **书签树遍历**：递归处理 `chrome.bookmarks.getTree()` 返回的树状结构
- **书签排序写入**：利用 `chrome.bookmarks.move(id, {parentId, index})` 在文件夹内重排书签
- **防 XSS**：所有用户数据（书签标题/URL）在插入 DOM 前经过 `esc()` 函数 HTML 转义
- **事件委托**：列表区域使用事件委托（`onclick` 委托到容器）提升性能

### 权限说明

| 权限 | 用途 |
|------|------|
| `bookmarks` | 读取、删除、移动书签 |
| `<all_urls>` | 对任意 URL 发起 `fetch` 请求检测链接有效性 |

---

## 🎨 设计风格

- **主题**：深色暗色主题（Dark Mode），背景色 `#0f1117`
- **字体**：Inter（Google Fonts）+ Microsoft YaHei 中文回退
- **配色**：蓝紫渐变主色调，红/琥珀/绿三色区分状态
- **动画**：Tab 切换淡入、书签项淡入、进度条光泽流光、折叠过渡
- **组件宽度**：弹窗固定宽度 500px

---

## 🔧 自定义配置

在 `popup.js` 顶部的 `CONFIG` 对象中可调整以下参数：

```javascript
const CONFIG = {
  CHECK_TIMEOUT: 3000,       // 单次检测超时时间（毫秒）
  RETRY_TIMES: 1,            // 失败后重试次数
  UNUSED_DAYS: 30,           // 闲置天数阈值
  CONCURRENCY: 5,            // 并发检测数量
  UNUSED_KEYWORDS: [         // 判定为闲置的关键词
    "临时", "测试", "temp", "test", "暂存", "过期", "废弃", "backup"
  ],
  SKIP_PROTOCOLS: [          // 跳过检测的协议
    "chrome:", "chrome-extension:", "edge:", "file:", "magnet:", ...
  ],
};
```

---

## ⚠️ 注意事项

1. **删除操作不可恢复** — 所有删除操作均为永久删除，请仔细确认后再操作
2. **链接检测准确性** — 部分网站会拒绝 `no-cors` 请求（如返回 CORS 错误），插件会将其视为「连接失败」，实际链接可能有效
3. **闲置判断** — `dateLastUsed` 由浏览器记录，导入的书签或旧版书签可能没有此字段，会被判定为「从未使用」
4. **应用排序** — 「应用排序」会实际修改浏览器书签数据，且不可撤销，请在确认排序结果后再应用
5. **网络权限** — 链接检测需要访问外部网络，在企业网络/防火墙环境下可能影响检测结果

---

## 📝 更新日志

### v3.0（当前版本）
- ✅ 新增「全局搜索」Tab，支持多关键词、多字段实时搜索
- ✅ 新增「智能分类视图」与「文件夹视图」切换
- ✅ 新增文件夹内书签排序并写入浏览器功能
- ✅ 新增关键词高亮显示
- ✅ 修复跨 Tab 删除书签后数据不同步问题
- ✅ 修复「删除选中」按钮状态与勾选数量联动
- ✅ 修复扫描清理解锁后按钮状态恢复逻辑
- ✅ 优化 UI 动画与暗色主题细节

### v2.x
- 分类整理 Tab、折叠面板、批量操作

### v1.x
- 基础扫描检测、单条删除、进度条

---

## 📄 许可证

MIT License — 自由使用、修改和分发，无需署名。

---

<div align="center">

Made with ❤️ — 书签管理器 Pro v3.0

</div>
