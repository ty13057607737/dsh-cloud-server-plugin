# Cloud servers

The **Cloud servers** entry in the left sidebar keeps SSH servers in one place and lets the agent run commands on them during a conversation.

## What the panel does

- **Add server**: name, host (IP or domain), port, SSH user, password, and a short note.
- **Test connection**: opens one SSH connection from the Host with ssh2 and runs a probe; the result shows in each row's status pill.
- **Open chat**: starts a session in the **云服务器对话** Workspace whose composer already holds this server's connection details. Press Enter and the agent runs `cloud_ssh` first to verify the connection.
- **Edit / delete**: leaving the password empty keeps the stored one.

## Agent tools

- `cloud_servers`: `list`, `test`, `add`, `update`, `remove`.
- `cloud_ssh`: runs one command on a named server and returns stdout, stderr, and the exit code.

The system prompt carries the current inventory (name, `user@host:port`, note) so the agent knows which name to pass to `cloud_ssh`.

## Data and boundaries

- Conversations always land in the **云服务器对话** Workspace: the page reuses a Workspace with that title; otherwise it asks the Host for this machine's path (`~/Documents/云服务器对话` on Windows, `~/云服务器对话` elsewhere, or the `chatWorkspacePath` config), creates the directory when missing, and registers it (Host creation is idempotent per path). The default Workspace no longer receives cloud-server conversations.
- Server records live on this machine at `~/.dsh/cloud-servers/servers.json`; the password stays in that file, never in the conversation or in tool arguments.
- The panel talks to the Host through the loopback endpoint `/cloud-servers/api`, which only accepts same-origin requests carrying `x-dsh-cloud: 1`.
- Password authentication only, non-interactive commands only; there is no interactive terminal.
- Connect timeout defaults to 15 seconds and the command timeout to 60 seconds; both are configurable in the bundle patch.

## Dependencies

The Host half uses `ssh2` and its pure-JavaScript dependencies (`asn1`, `bcrypt-pbkdf`, `tweetnacl`, `safer-buffer`). They are vendored under the plugin's `vendor/` directory and loaded through relative paths from `index.js`. The package declares no npm dependencies, so Git and local-directory installations run no dependency install scripts and need no `allowBuilds` approval; `node_modules/` is no longer needed.

Server records are local to each machine and are not distributed with the plugin repository. Add the servers again in the panel on a new machine, or copy `~/.dsh/cloud-servers/servers.json` yourself.
