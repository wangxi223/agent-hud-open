# Agent HUD 0.7.13 · 模型检测修改版

本分支基于 Agent HUD 0.7.13 的公开源码，属于非官方修改版。主窗口侧栏显示「模型检测修改版」。官方安装包不包含此功能。源码构建不含官方自动更新和发行版专有的 Web Remote 服务。

## 怎么看检测结果

1. 在主窗口「智能体 → 模型检测」选择智能体和会话，检查会话标注、最近一次调用和是否出现多个模型。所有已接入会话索引的智能体共用此入口。子智能体的调用不会算进主会话。
2. 查看「会话记录」下的详情。Codex 日志可能提供同轮请求模型、推理强度和路由目标，Claude 日志可能提供助手回复标注的模型。其他来源展示各自实际记录的字段。没有记录时无法据此判断路由。
3. 要做行为测试，在「离线指纹检测」选参考库。点击「复制题目」，将原题发给待测智能体，粘贴完整回复。也可以刷新会话，在最近一道题与当前题目完全一致且只有一条有效正文回复（忽略思考过程）时，点击「使用所选会话的匹配回复」（长会话会自动拉取末尾最新消息）。收齐题目后点击「本地检测」；其中 `All Families · Dubias (83)` 支持先填 1～2 题快速排序，补齐 3 题后输出库内校准概率。
4. 在「面板」设置添加或更新「模型核验卡片」。悬浮条展开后，每个智能体最多显示最近两条会话。点击卡片标题进入检测页，点击模型查看会话，点击「复制 ID」复制会话 ID。修改版显示旧版标准卡片时会在内存中升级，只有主动更新卡片才会保存新版模板。

| 参考库 | 样本要求 | 范围 |
| --- | --- | --- |
| GPT · TraceOne | 一组 48 对 JSON 数据 | GPT-5.6 到 GPT-6.3 的部分变体 |
| Gemini · TraceOne | 一组 48 对 JSON 数据 | Antigravity 参考库中的 6 条 Gemini 路由 |
| All Families · Dubias (83) | 1～3 组整数序列（3 题全齐时计算校准概率） | GPT、Claude、Gemini、DeepSeek、Qwen、GLM、Kimi、Grok、MiniMax、MiMo、Seed、Step、HY4 等 83 个模型 |
| Claude / GPT · ModelTrace | 三道题各一组数字 | 部分 Claude 和 GPT，GPT 最高到 6.2 |

指纹评分在设备上运行，不需要填写 API 密钥。自行发送测试题可能消耗所用服务的额度。日志只能反映客户端看到的内容，指纹只能估计回复与参考样本的相似性。未收录的模型、上下文和采样设置都可能影响结果。两类证据都无法证明服务端实际加载的模型权重，也不能单独证明账号性能受到限制。

## Windows 构建和验证

使用仓库指定版本的 Node.js 和 pnpm，准备 Bun、Rust stable、Visual Studio C++ 构建工具、Windows SDK 和 WebView2。在仓库根目录运行以下命令。完整打包流程见 [Windows 构建工作流](../.github/workflows/windows.yml)。

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm run typecheck
pnpm run test:ts
cargo test --locked -p agent-hud-agents --lib
pnpm run build:windows -- --bundle
```

Windows 安装包输出到 `target/release/bundle/nsis`。打开程序后确认侧栏有修改版标识，检测页能切换会话和指纹参考库。可用 `--demo` 启动独立的演示实例检查界面。第三方指纹库的来源和许可证见 [NOTICE](../src/packages/app/src/model-check/vendor/NOTICE.md)。

## 在 Windows x64 上更新已安装的修改版

本地补丁 `Agent-HUD-0.7.13-Model-Check-Mod-Windows-x64.zip` 用于从 0.7.11 修改版升级或更新现有 0.7.13 安装。补丁未使用官方签名。全新安装请使用完整安装包。保留安装目录中原有的 MCP、ACP、卸载程序和 WebView2 加载器。

- 先退出 Agent HUD，备份安装目录里的桌面程序、引擎和用户目录下的 `.agenthud/data`。
- 仅替换 `Agent HUD.exe` 和 `agent-hud-engine.exe`。GNU 版本需要 `WebView2Loader.dll`，仅在安装目录缺少它时从 GNU 补丁中补入。
- 重新启动并检查版本号和「模型检测」入口。修改版继续使用原来的设置和会话索引。当程序位于已安装目录（同级存在 `uninstall.exe` 与 `agent-hud-engine.exe`）时，会自动启用客户端回调（钩子）与 HUD 工具安装。若运行中的 Codex 未重新连接 HUD 工具，可重启 Codex 或新建会话。
- 回退时退出程序，恢复原版桌面程序和引擎，并将 DLL 恢复到修改前的状态。如果主动保存过新版卡片，可以恢复原来的 `presentation.json`。保留当前会话数据库，避免丢失安装之后的记录。
