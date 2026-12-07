# 智能AI起名后台

仓库网页继续由 GitHub Pages 发布，Cloudflare Worker `warehouse-ai-name` 保管 OpenAI API 密钥并调用图像模型。后台地址是 `https://warehouse-ai-name.luluu22235.workers.dev`，已在网页中预置。Worker 目前通过 Cloudflare 编辑器手动部署，GitHub 推送不会自动更新 Worker。

## 登录与使用范围

无需新建 Microsoft Entra 应用或申请额外 API 权限。网页使用现有 Microsoft 365 登录获取 Microsoft Graph `User.Read` 令牌，调用 AI 时将该令牌交给 Worker。Worker 只把令牌送到 Microsoft Graph `/me?$select=id`，由 Graph 验证令牌并返回用户 ID；Worker 不解析或自行验证 Graph 令牌。只有用户 ID 在 `ALLOWED_OIDS` 名单内，才会调用 OpenAI。网页地址检查只限制浏览器来源，不能代替用户身份核对。

用户的 Graph 令牌会在这次请求中经过 Cloudflare Worker，请确保 Worker 由受信任的账号维护。照片经 Worker 转交 OpenAI，Worker 不保存照片，OpenAI 请求设置 `store: false`。每次成功识别会产生 API 用量。

## Cloudflare 设置

在 Worker 的 Settings → Variables and Secrets 中维护：

| 名称 | 类型 | 内容 |
| --- | --- | --- |
| `OPENAI_API_KEY` | Secret | 系统专用 OpenAI API 密钥 |
| `ALLOWED_OIDS` | Secret | 允许使用 AI 的 Microsoft 用户对象 ID，多个用英文逗号分隔 |
| `OPENAI_MODEL` | Variable，可选 | 默认 `gpt-5.4-mini`；可换成账户可用的视觉模型 |

前两项已作为加密 Secret 保存。当前名单只包含最初设置的一个工作账号；需要给其他同事开放 AI 时，将他们在主页“连接设置”看到的用户 ID 加入同一个 Secret。不要把密钥、令牌或名单放进公开仓库。之前预置的 `TENANT_ID`、`SPA_CLIENT_ID` 是公开标识，本版 Worker 不再使用；`API_CLIENT_ID` 不需要设置。

## 发布与测试

修改 `worker/src/index.js` 后，在 Cloudflare 编辑器更新并部署同名 Worker。网页代码单独推送到 GitHub 的 `main` 分支，由 GitHub Actions 发布。登录仓库主页后，点击“智能AI起名”，先选一条带照片的“待命名”记录验证。识别成功后，网页会更新 Microsoft List 的 `Title` 和 `Remark`；未识别或失败的记录保持原样。

本地检查 Worker：`node --test worker/test/index.test.js`。
