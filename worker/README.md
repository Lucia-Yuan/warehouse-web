# 智能AI起名后台

仓库网页继续由 GitHub Pages 发布，Cloudflare Worker `warehouse-ai-name` 调用 Cloudflare Workers AI 的 Qwen 视觉模型。后台地址是 `https://warehouse-ai-name.luluu22235.workers.dev`，已在网页中预置。Worker 目前通过 Cloudflare 编辑器手动部署，GitHub 推送不会自动更新 Worker。

## 登录与使用范围

无需新建 Microsoft Entra 应用或申请额外 API 权限。网页使用现有 Microsoft 365 登录获取 Microsoft Graph `User.Read` 令牌，调用 AI 时将该令牌交给 Worker。Worker 只把令牌送到 Microsoft Graph `/me?$select=id,mail,userPrincipalName`，由 Graph 验证令牌并返回用户 ID 与工作邮箱；Worker 不解析或自行验证 Graph 令牌。用户 ID 在 `ALLOWED_OIDS` 名单内，或其工作邮箱在 `ALLOWED_EMAILS` 名单内，才会调用视觉模型。网页地址检查只限制浏览器来源，不能代替用户身份核对。

用户的 Graph 令牌会在这次请求中经过 Cloudflare Worker，请确保 Worker 由受信任的账号维护。照片经 Worker 送入 Cloudflare Workers AI，Worker 不保存照片。每次识别会产生 Workers AI 用量。

## Cloudflare 设置

在 Worker 的 Settings → Bindings 中添加名为 `AI` 的 Workers AI binding。在 Settings → Variables and Secrets 中维护：

| 名称 | 类型 | 内容 |
| --- | --- | --- |
| `ALLOWED_OIDS` | Secret | 允许使用 AI 的 Microsoft 用户对象 ID，多个用英文逗号分隔 |
| `ALLOWED_EMAILS` | Secret | 允许使用 AI 的工作邮箱，多个用英文逗号分隔；同时匹配 Graph 的 `mail` 和 `userPrincipalName` |

名单均作为加密 Secret 保存。原账号仍在 `ALLOWED_OIDS` 中；给同事开放 AI 时，将他们的工作邮箱加入 `ALLOWED_EMAILS`，不必知道用户对象 ID。不要把令牌或名单放进公开仓库。之前预置的 `TENANT_ID`、`SPA_CLIENT_ID` 是公开标识，本版 Worker 不再使用；`API_CLIENT_ID` 不需要设置。旧的 `OPENAI_API_KEY` 已不再使用，可从 Cloudflare Secrets 中删除。

## 发布与测试

修改 `worker/src/index.js` 后，在 Cloudflare 编辑器更新并部署同名 Worker。网页代码单独推送到 GitHub 的 `main` 分支，由 GitHub Actions 发布。登录仓库主页后，未选中记录时点击“智能AI起名”会处理所有未命名记录；在资产台账中勾选记录后点击，则只为选中且有照片的记录重新起名。重新起名时旧名称只用于提示模型避免重复；若模型仍给出相同名称，网页保留原名称。模型返回中文名称和类别关键词；网页按照 `src/asset-types.json` 中的模板分类确定代码，并更新 Microsoft List 的 `Title`、`AssetType`、`AssetTypeCode` 和 `Remark`。无法匹配分类或写入失败的记录保持原样。

本地检查 Worker：`node --test worker/test/index.test.js`。
