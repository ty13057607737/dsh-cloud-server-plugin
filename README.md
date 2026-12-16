# 云服务器插件（Cloud servers）

DeepSeek Harness 插件，在左侧栏加入「云服务器」入口：

- 管理本机保存的 SSH 服务器，测试连接，并为选中的服务器打开专属对话。
- 专属对话落在「云服务器对话」工作区；路径由 Host 按当前机器计算（Windows 为 `~/Documents/云服务器对话`，其他系统为 `~/云服务器对话`，可用 `chatWorkspacePath` 配置覆盖），不存在时自动创建。
- 每台服务器的条目会显示该服务器在「云服务器对话」工作区内已有多少个未归档对话（按入口生成的连接提示里的 `user@host:port` 归属；只读统计，不会创建工作区）。
- 服务器对话每完成一轮模型回答，会自动重命名为 `服务器名【YYYY-MM-DD HH:mm】`（本地时间）；在同一会话继续对话后，每轮回答完成都会更新时间。
- Host 向 Agent 提供 `cloud_servers`（维护清单）和 `cloud_ssh`（执行命令）两个工具，并把服务器清单加入系统提示。
- 服务器记录保存在本机 `~/.dsh/cloud-servers/servers.json`；密码不会进入对话或工具参数。

详细说明见 [docs/DETAIL.md](docs/DETAIL.md)（English: [docs/DETAIL.en.md](docs/DETAIL.en.md)）。

## 从 GitHub 安装

1. 打开 DeepSeek Harness → 左侧 **Plugins**（插件）→ **Add plugin**。
2. 粘贴本仓库地址 `https://github.com/ty13057607737/dsh-cloud-server-plugin`（也接受 `github:ty13057607737/dsh-cloud-server-plugin`），点 **Install**。
3. 安装完成后点 **Enable now**；刷新页面后左侧栏出现「云服务器」。

也可以直接在新会话里对 Agent 说：

> 把这个 GitHub 仓库装成插件：`https://github.com/ty13057607737/dsh-cloud-server-plugin`

Agent 会调用 `plugin_manager` 的 `install_bundle`；Web 端则走插件管理器的 Git 安装流程。安装后它成为 profile 的 Git 依赖，不再需要本机保留源码目录或手动装依赖。

需要指定版本时可以在地址后加 commit，例如 `https://github.com/ty13057607737/dsh-cloud-server-plugin#<40位commit>`。

仓库更新后，在新电脑的 Plugins 页面重新安装一次仓库地址（或指定新的 commit）即可拿到新版；服务器数据不会受影响。

## 本地源码安装（开发）

在 Plugins → Add plugin 里填本目录的绝对路径，或让 Agent 对当前目录执行 `plugin_manager` 的 `install_bundle`。Git 安装和本地 `link:` 安装都直接使用仓库里已提交的文件，**不需要 `node_modules/`，也不需要构建或安装脚本**。

## 依赖

Host 半边用到的 `ssh2` 及纯 JS 依赖（`asn1`、`bcrypt-pbkdf`、`tweetnacl`、`safer-buffer`）已存放在 [`vendor/`](vendor/README.md)，`index.js` 通过相对路径加载它们。因此本包没有 npm 依赖，安装时不会触发依赖安装脚本，也不需要批准 `allowBuilds`。

插件需要 DeepSeek Harness 的插件管理器和 Web 客户端（桌面版 / Web 版均可）。服务器数据不随仓库分发，换机器后请在面板里重新添加，或自行拷贝 `~/.dsh/cloud-servers/servers.json`（其中密码为明文，请谨慎保管）。

---

# Cloud servers (English)

A DeepSeek Harness plugin bundle that adds a **Cloud servers** entry to the left sidebar. It lists SSH servers stored on this machine, adds or edits them, probes a connection, and starts a dedicated conversation for one server. The Host grants the agent two tools, `cloud_servers` and `cloud_ssh`, and adds the inventory to the system prompt. Server records live at `~/.dsh/cloud-servers/servers.json`; passwords never enter the conversation or tool arguments.

Each server row also shows how many unarchived conversations in the **云服务器对话** Workspace started with the panel's server-chat prompt for that server's `user@host:port`. Counting is read-only and never creates the Workspace.

After each completed model answer, a server conversation is renamed to `{server name}【YYYY-MM-DD HH:mm】` in local time; every later completed answer in that conversation refreshes the timestamp.

## Install from GitHub

Open **Plugins** → **Add plugin** in DeepSeek Harness, paste `https://github.com/ty13057607737/dsh-cloud-server-plugin` (the shorthand `github:ty13057607737/dsh-cloud-server-plugin` also works), and choose **Install**, then **Enable now**.

You can also ask an agent in a new session to install the repository as a plugin; it calls `plugin_manager` `install_bundle` with the Git address. To pin a revision, append `#<40-character commit>` to the address.

## Local development

Install the absolute directory path the same way (or link it through `plugin_manager`). Both Git and directory installations use the committed files directly: there is no `node_modules/` requirement, no build step, and no install script.

## Dependencies

The Host half uses `ssh2` and its pure-JavaScript dependencies (`asn1`, `bcrypt-pbkdf`, `tweetnacl`, `safer-buffer`). They are vendored under [`vendor/`](vendor/README.md) and loaded through relative paths in `index.js`. The package declares no npm dependencies, so installation triggers no dependency install scripts and needs no `allowBuilds` approval.

Server records are local to each machine and are not part of this repository. The plugin has been tested with DSH 0.3.0-rc.1.
