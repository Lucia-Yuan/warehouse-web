# 仓库管理复刻指南（给后续 AI / 开发者）

> 功能基线：2026-12-09，提交 `05109ab`。先核对仓库当前代码和云端设置；本文是交接快照，不代替实际配置。给使用者的说明见 [项目说明](PROJECT_OVERVIEW.md)。

## 1. 系统边界与数据流

| 层 | 当前实现 | 关键约束 |
| --- | --- | --- |
| 前端 | Vite 原生 JavaScript，GitHub Pages 静态部署 | 不放密钥、库存数据或照片；`main` 推送触发 GitHub Actions 发布 |
| 身份 | Microsoft Entra SPA，`@azure/msal-browser` | 每人用组织账号登录；Graph 委托权限由用户和组织许可共同约束 |
| 数据 | Microsoft Lists，经 Microsoft Graph 读写 | 资产台账和出入库记录是两个 List；Key In 直接写资产台账 |
| 照片 | 工作 OneDrive for Business 的 `WarehousePhotos` 文件夹 | 以 Drive ID + 文件 Item ID 引用；需要文件夹访问权限 |
| AI | Cloudflare Worker + Workers AI Qwen 视觉模型 | 手动触发；Worker 验证 Graph 用户并检查名单；Worker 需单独部署 |

主要链路：`Key In → OneDrive 上传照片 → 资产 List 写入“待命名”与数量等字段 → 出入库 List 写首次入库 → 用户手动点击智能AI起名 → Worker 识图 → 前端匹配分类库 → 资产 List 回写名称、类别、代码与备注标记`。

## 2. 关键文件

| 文件 | 作用 |
| --- | --- |
| `src/team-config.js` | 当前组织的 Tenant、Client、Site、两个 List、Drive、照片文件夹标识；复刻时逐项替换 |
| `src/entry.js` | 主页面与 Key In 分流，并处理移动端/微信的 Microsoft 登录回调 |
| `src/graph.js` | MSAL 登录、Graph 请求、资产编号、资产/出入库读写、库存与照片操作 |
| `src/key-in.js`、`src/key-in-graph.js`、`src/key-in-validation.js` | 快速录入页面、分页、表单验证与首次入库 |
| `src/main.js` | 主页、台账、出入库、删除和智能AI起名的交互 |
| `src/ai-name.js`、`src/ai-config.js` | 图像压缩、AI 请求、处理标记和后台地址 |
| `src/asset-types.json`、`src/asset-type-match.js` | 模板分类快照及名称/代码匹配；分类来源是 `Asset Info-Import template.xlsx` |
| `worker/src/index.js` | AI 接口、Graph 身份核对、白名单、模型调用和响应校验 |
| `.github/workflows/`、`vite.config.js` | GitHub Pages 构建发布与多页面入口 |

现用入口是 `home-v6.html` 和 `key-in-v6.html`；旧版本入口保留在仓库中。`vite.config.js` 用相对路径构建，以适配 GitHub Pages 的项目子目录。

## 3. Microsoft 365 配置

1. 在目标组织注册单页应用。当前线上回调为 GitHub Pages 项目根路径；移动端及微信使用整页跳转，桌面端使用弹窗。复刻到新域名时，更新 Entra 回调地址和网页地址。
2. Graph 委托权限为 `User.Read`、`Sites.ReadWrite.All`、`Files.ReadWrite.All`。按组织策略完成管理员批准、企业应用用户分配、List 权限与照片文件夹权限。
3. 建立两个 List，并确认**内部字段名**与下表一致。显示名称可用中文，内部字段名不能仅凭显示名称推断。
4. 在工作 OneDrive 建立照片文件夹；取得 Drive ID 和文件夹 Item ID。将所有新资源标识填入 `src/team-config.js`。这些是公开资源标识，不是访问令牌；不要把密钥或令牌写入仓库。

旧的独立“仓库快速录入”List 不参与现有流程；Key In 直接使用资产台账和出入库记录两个 List，复刻时不要把旧清单误填为资产台账。

资产台账字段：

| 内部名 | 类型/用途 |
| --- | --- |
| `Title` | 单行文本，资产名称；Key In 初始值“待命名” |
| `AssetCode` | 唯一单行文本；创建后由中国时间 `YYYYMMDDHHmmss` + 至少 8 位 List Item ID 生成并单独 PATCH |
| `Status`、`Department`、`Location`、`Manager`、`ValueType` | 单行文本 |
| `InboundDate` | 日期 |
| `UnitPrice` | 数字，单价 |
| `Quantity` | 数字，当前库存数量 |
| `AssetType` | 单行文本，分类名称 |
| `AssetTypeCode` | 单行文本，分类代码；当前显示名“分类代码” |
| `Remark` | 多行文本；含 AI 处理标记 |
| `PhotoDriveId`、`PhotoItemId` | 单行文本，OneDrive 文件引用 |

价值不单独存储，主页按 `UnitPrice × Quantity` 计算。出入库 List 使用 `Title`、`ItemId`、`Type`（`IN`/`OUT`）、`Quantity`、`OccurredAt`、`Operator`、`Note`。资产 List 的 `Quantity` 是当前库存，出入库 List 保留事件记录；`src/graph.js` 的 `stockByItem()` 在旧记录没有 `Quantity` 时可由事件推算。

## 4. Key In 与 AI 的行为

- Key In 必填照片、正整数数量、非负单价（最多两位小数，默认 `0`）和位置；位置须匹配大写英文加数字，或不含英文的中文描述。照片最大 20 MB。
- Key In 先上传照片再创建资产。资产成功后再创建首次入库记录；如果资产创建失败，页面尝试清理未关联照片。首次入库或编号的后续写入失败时，页面提示人工补录，避免重复提交。
- Key In 清单按创建时间倒序每页 5 条，初次加载前两页；后续页按需读取。照片缩略图按页加载。
- Key In 的“上传授权名单”只对照片文件夹所有者显示。`/me/drive` 的 ID 必须与团队配置的 Drive ID 相同；名单实时读取文件夹 `/permissions`，添加邮箱调用 `/invite` 授予 `write`，要求登录且不发送邮件。该名单对应 OneDrive 的实际共享权限，不替代两个 Lists 的编辑权限；共享链接可能扩大实际访问范围。相关代码在 `src/key-in-access.js` 和 `src/key-in-graph.js`。
- 智能AI起名不自动定时运行。未选择资产时，只处理有照片、`Title=待命名` 且 `Remark` 无 `【智能AI起名已处理】` 的记录；选择资产时，可对选中且有照片的记录重新起名。
- 前端将照片压缩成 JPEG 后 POST 到 Worker `/name`。模型输出 `名称|类别关键词`；前端在 `src/asset-types.json` 的 2,768 项分类快照中匹配类别及代码，并一次 PATCH `Title`、`AssetType`、`AssetTypeCode`、`Remark`。无法可靠匹配时不回写。现有已命名资产不会因发布新版而自动补码。
- 分类清单更新时，应从原模板重新生成 `src/asset-types.json`，保持 `[代码,名称]` 结构，检查代码唯一性与易混类别，然后运行匹配测试。不要让模型自行编造代码。

## 5. AI 后台与部署

Worker 名为 `warehouse-ai-name`，当前前端默认后台地址在 `src/ai-config.js`。Worker 使用 `AI` Workers AI binding；`ALLOWED_OIDS`、`ALLOWED_EMAILS` 是 Cloudflare Secrets，按英文逗号分隔。调用时先把 Graph 访问令牌送到 Graph `/me` 验证身份，再检查用户对象 ID 或邮箱是否在名单中，之后才调用视觉模型。照片只在请求中传输；不要记录令牌、照片或名单内容。

复刻到其他 GitHub Pages 域名时，除 `src/team-config.js` 和 `src/ai-config.js` 外，还要修改 `worker/src/index.js` 的 `ALLOWED_ORIGIN`，更新 Entra 回调，并在 Cloudflare 绑定 `AI`。当前 Worker 的修改需要在 Cloudflare 编辑器中另行部署；GitHub 推送只发布网页。`worker/wrangler.jsonc` 中保留的 `TENANT_ID` 与 `SPA_CLIENT_ID` 不是本版 Worker 身份核对所需的配置，不能代替白名单 Secrets。

## 6. 本地检查与上线顺序

```bash
pnpm install --frozen-lockfile
node --test src/asset-type-match.test.js worker/test/index.test.js
pnpm run build
```

上线时先准备 Entra、两个 List、OneDrive 文件夹与权限，再填团队配置；部署 Worker 的 AI binding 和白名单；推送网页到 `main` 触发 GitHub Pages；最后用有权限的组织账号分别验证主页登录、Key In 读取/保存、照片访问、分类名称和代码回写。不要用生产资产测试删除。若仅修改 `worker/src/index.js`，仍需单独发布 Worker。

## 7. 已知边界与核对点

- 登录缓存位于浏览器 `localStorage`，MSAL 优先静默续期；组织策略仍可能要求重新验证。
- `createItem()` 创建记录与补写 `AssetCode` 是两步；Key In 的资产与首次入库也是两次写入，需留意部分成功提示。
- 浏览器端出库校验不能保证多人并发原子性；需要高并发时增加服务端统一校验。
- 删除资产需二次确认，但保留关联出入库记录和 OneDrive 照片；后续清理应按保留政策另行处理。
- OneDrive 文件夹属于个人工作账号；所有者停用或权限变化会影响照片。
- 分类库是静态快照，AI 结果仍需人工抽查，特别是照片主体不清或多个相似物品时。
