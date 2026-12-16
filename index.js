/**
 * Host half of the cloud-servers bundle.
 *
 * Owns the server registry (name/host/port/user/password), the SSH execution
 * tools the agent calls, the prompt section that tells the agent which servers
 * exist, and the small HTTP endpoint the sidebar panel uses for the same data.
 */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import ssh2 from './vendor/ssh2/lib/index.js'

/** Stable Cordis plugin name. */
export const name = 'cloud-servers'

/** Services this plugin needs before it can register anything. */
export const inject = ['tools']

const DEFAULT_CONNECT_TIMEOUT_MS = 15000
const DEFAULT_COMMAND_TIMEOUT_MS = 60000
const MAX_OUTPUT_CHARS = 60000
const STORE_VERSION = 1

/** Route the browser panel posts to. */
const ROUTE_PATH = '/cloud-servers/api'

/**
 * Compile the authoring parameter map into the open object JSON Schema a tool
 * definition carries. Kept local so the bundle imports no Harness package.
 * @param properties - Per-parameter schema specs with optional `required: true`.
 * @returns Raw object schema with a `required` list when any property needs it.
 */
function compileParameters(properties) {
  const compiled = {}
  const required = []
  for (const [key, spec] of Object.entries(properties)) {
    const node = { type: spec.type }
    if (spec.description) node.description = spec.description
    if (Array.isArray(spec.enum)) node.enum = spec.enum
    compiled[key] = node
    if (spec.required === true) required.push(key)
  }
  return required.length === 0
    ? { type: 'object', properties: compiled }
    : { type: 'object', properties: compiled, required }
}

/**
 * Build a registry-ready tool definition from the same option shape the
 * first-party helper accepts.
 * @param options - Tool name, description, parameters, output, and execute.
 * @returns Definition consumable by `ctx.tools.register`.
 */
function defineTool(options) {
  return {
    name: options.name,
    description: options.description,
    parameters: compileParameters(options.parameters),
    output: {
      schema: {},
      render: options.output.render,
    },
    async execute(args, exec) {
      return options.execute(args ?? {}, exec)
    },
  }
}

/**
 * Resolve the on-disk registry location.
 * @returns Absolute path of the registry file.
 */
function storeFile() {
  const home = process.env.DSH_HOME?.trim() || join(homedir(), '.dsh')
  return join(home, 'cloud-servers', 'servers.json')
}

/**
 * Resolve the directory conversations started from the panel belong to.
 *
 * The bundle is installed from a Git repository or a local directory, so it may
 * sit on a different computer with a different user name and drive layout: the
 * path is computed here, on the Host that runs the plugin, instead of being
 * compiled into the page. The directory is created when missing, because the
 * panel registers it as a Workspace and does not ask the person to prepare it
 * first.
 * @param configured - Optional path from the plugin config (`chatWorkspacePath`).
 * @returns Absolute path of the conversation workspace.
 */
async function ensureChatWorkspace(configured) {
  const chosen = typeof configured === 'string' ? configured.trim() : ''
  const path = chosen || (process.platform === 'win32'
    ? join(homedir(), 'Documents', '云服务器对话')
    : join(homedir(), '云服务器对话'))
  await mkdir(path, { recursive: true })
  return path
}

/**
 * Validate one stored record loosely; older or hand-edited files keep working.
 * @param value - Candidate record.
 * @returns Whether the record carries the fields the tools need.
 */
function isServer(value) {
  return Boolean(value)
    && typeof value === 'object'
    && typeof value.id === 'string'
    && typeof value.host === 'string'
    && value.host.length > 0
    && typeof value.username === 'string'
    && value.username.length > 0
}

/**
 * Read the registry, tolerating a missing or unreadable file.
 * @returns Registry object shaped as `{ version, servers }`.
 */
async function readStore() {
  const file = storeFile()
  try {
    const raw = await readFile(file, 'utf8')
    const parsed = JSON.parse(raw)
    const servers = Array.isArray(parsed?.servers) ? parsed.servers.filter(isServer) : []
    return { version: STORE_VERSION, servers }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { version: STORE_VERSION, servers: [] }
    throw error
  }
}

/**
 * Persist the registry atomically.
 * @param store - Registry object to write.
 * @returns Resolved after the rename commits.
 */
async function writeStore(store) {
  const file = storeFile()
  await mkdir(join(file, '..'), { recursive: true })
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(temp, `${JSON.stringify(store, null, 2)}\n`, 'utf8')
  await rename(temp, file)
}

/**
 * Public projection of one server: never returns the password.
 * @param server - Stored record.
 * @returns Panel-safe fields.
 */
function publicServer(server) {
  return {
    id: server.id,
    name: server.name || server.host,
    host: server.host,
    port: server.port || 22,
    username: server.username,
    note: server.note || '',
    hasPassword: typeof server.password === 'string' && server.password.length > 0,
    lastTest: server.lastTest || null,
  }
}

/**
 * Find one server by id, then by exact name (case-insensitive), then by host.
 * @param servers - Registry records.
 * @param reference - Id or name from a tool call.
 * @returns Matching record or undefined.
 */
function findServer(servers, reference) {
  if (typeof reference !== 'string' || reference.length === 0) return undefined
  const byId = servers.find(server => server.id === reference)
  if (byId) return byId
  const lowered = reference.trim().toLowerCase()
  return servers.find(server => String(server.name || '').toLowerCase() === lowered)
    ?? servers.find(server => server.host.toLowerCase() === lowered)
}

/**
 * Append one stream chunk while keeping the accumulated text bounded.
 * @param current - Accumulated text.
 * @param chunk - New chunk.
 * @returns Accumulated text within the output budget.
 */
function appendChunk(current, chunk) {
  const next = current + String(chunk)
  return next.length > MAX_OUTPUT_CHARS ? next.slice(next.length - MAX_OUTPUT_CHARS) : next
}

/**
 * Run one command over SSH with password authentication.
 * @param server - Stored server record.
 * @param command - Remote command line.
 * @param options - Timeouts in milliseconds.
 * @returns Settled execution result, never a rejection.
 */
function runCommand(server, command, options) {
  return new Promise((resolve) => {
    const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
    const commandTimeoutMs = options.commandTimeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS
    const startedAt = Date.now()
    const conn = new ssh2.Client()
    let settled = false
    let timer

    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { conn.end() } catch {}
      resolve({ ...result, durationMs: Date.now() - startedAt })
    }

    timer = setTimeout(() => {
      finish({ ok: false, error: `连接或命令在 ${commandTimeoutMs}ms 内没有完成`, stdout: '', stderr: '', exitCode: null })
    }, commandTimeoutMs)

    conn.on('ready', () => {
      conn.exec(command, (error, stream) => {
        if (error) {
          finish({ ok: false, error: `执行命令失败：${error.message}`, stdout: '', stderr: '', exitCode: null })
          return
        }
        let stdout = ''
        let stderr = ''
        stream.on('data', (chunk) => { stdout = appendChunk(stdout, chunk) })
        if (stream.stderr) stream.stderr.on('data', (chunk) => { stderr = appendChunk(stderr, chunk) })
        stream.on('close', (code, signal) => {
          finish({ ok: true, exitCode: typeof code === 'number' ? code : null, signal: signal || null, stdout, stderr })
        })
        stream.on('error', (streamError) => {
          finish({ ok: false, error: `命令流失败：${streamError.message}`, stdout, stderr, exitCode: null })
        })
      })
    })
    conn.on('error', (error) => {
      finish({ ok: false, error: `SSH 连接失败：${error.message}`, stdout: '', stderr: '', exitCode: null })
    })
    conn.on('close', () => {
      if (!settled) finish({ ok: false, error: 'SSH 连接已关闭', stdout: '', stderr: '', exitCode: null })
    })
    try {
      conn.connect({
        host: server.host,
        port: Number(server.port) || 22,
        username: server.username,
        password: server.password,
        readyTimeout: connectTimeoutMs,
        tryKeyboard: false,
      })
    } catch (error) {
      finish({ ok: false, error: `SSH 连接失败：${error.message}`, stdout: '', stderr: '', exitCode: null })
    }
  })
}

/**
 * Run a quick connectivity probe for one server.
 * @param server - Stored server record.
 * @param options - Timeouts in milliseconds.
 * @returns Probe result.
 */
async function probe(server, options) {
  const result = await runCommand(server, 'printf cloud-servers-ok; uname -s', options)
  const ok = result.ok && result.exitCode === 0 && String(result.stdout).includes('cloud-servers-ok')
  return {
    ok,
    message: ok ? '连接成功' : (result.error || String(result.stderr || '').trim() || '连接失败'),
    durationMs: result.durationMs,
  }
}

/**
 * Persist the outcome of one probe against the record as it stands now, so a
 * concurrent save or delete is never rolled back by a stale snapshot.
 * @param id - Server id.
 * @param result - Probe result.
 * @param persist - Writer that also refreshes the cached inventory.
 * @returns Updated public projection, or undefined when the record vanished.
 */
async function recordTest(id, result, persist) {
  const fresh = await readStore()
  const target = fresh.servers.find(item => item.id === id)
  if (!target) return undefined
  target.lastTest = { ok: result.ok, message: result.message, at: new Date().toISOString() }
  await persist(fresh)
  return publicServer(target)
}

/**
 * Build the model-facing server inventory text.
 * @param servers - Registry records.
 * @returns Prompt section body.
 */
function inventoryText(servers) {
  if (servers.length === 0) {
    return [
      '## Cloud servers',
      'No cloud server is configured yet. The person can add one in the left sidebar "Cloud servers" panel.',
    ].join('\n')
  }
  const lines = servers.map((server) => {
    const label = server.name || server.host
    const note = server.note ? ` - ${server.note}` : ''
    return `- ${label} (${server.username}@${server.host}:${server.port || 22})${note}`
  })
  return [
    '## Cloud servers',
    'The person manages remote servers in the left sidebar "Cloud servers" panel. Operate them with the `cloud_ssh` tool (server name, then the command); `cloud_servers` lists, adds, tests, or removes entries. Never print stored passwords.',
    ...lines,
  ].join('\n')
}

/**
 * Read a JSON request body with a hard size bound.
 * @param req - Incoming request.
 * @returns Parsed JSON object.
 */
async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 512 * 1024) throw new Error('body too large')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim().length === 0) return {}
  return JSON.parse(text)
}

/**
 * Answer one request with JSON.
 * @param res - Response to write.
 * @param status - HTTP status.
 * @param payload - JSON-serializable body.
 */
function sendJson(res, status, payload) {
  const body = `${JSON.stringify(payload)}\n`
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/**
 * Reject cross-site browser requests; the panel is same-origin.
 * @param origin - Origin header value.
 * @returns Whether the origin belongs to this machine.
 */
function isLocalOrigin(origin) {
  if (typeof origin !== 'string' || origin.length === 0) return true
  // Electron shells and sandboxed pages send the opaque `null` origin; the
  // route listens on loopback only and still requires the panel header.
  if (origin === 'null') return true
  try {
    const url = new URL(origin)
    // The desktop shell serves the app from its own privileged scheme; that page
    // still runs on this machine and talks to this loopback listener.
    if (url.protocol === 'dsh-app:') return true
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
    const host = url.hostname
    return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host.endsWith('.localhost')
  } catch {
    return false
  }
}

/**
 * Host half entry.
 * @param ctx - Cordis host context.
 * @param config - Resolved plugin config.
 */
export async function apply(ctx, config) {
  const connectTimeoutMs = Number(config?.connectTimeoutMs) || DEFAULT_CONNECT_TIMEOUT_MS
  const commandTimeoutMs = Number(config?.commandTimeoutMs) || DEFAULT_COMMAND_TIMEOUT_MS
  const chatWorkspacePath = typeof config?.chatWorkspacePath === 'string' ? config.chatWorkspacePath : ''
  const limits = { connectTimeoutMs, commandTimeoutMs }
  // Prompt sections resolve synchronously, so the inventory is cached here and
  // refreshed after every registry write.
  let inventory = []
  try {
    inventory = (await readStore()).servers
  } catch {
    inventory = []
  }
  const refreshInventory = async () => {
    inventory = (await readStore()).servers
    return inventory
  }
  const persist = async (store) => {
    await writeStore(store)
    await refreshInventory()
  }
  // Last requests the browser panel made, so a failed panel can be diagnosed
  // from the Host without reading the browser console.
  const panelLog = []
  const preflightLog = []

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'cloud_servers',
    description: 'List, add, update, test, or remove the cloud servers the person configured in the left sidebar "Cloud servers" panel.',
    parameters: {
      action: { type: 'string', required: true, description: 'One of: list, test, add, update, remove' },
      id: { type: 'string', description: 'Server id or name; required for test, update, and remove' },
      name: { type: 'string', description: 'Display name for add and update' },
      host: { type: 'string', description: 'Host or IP address for add and update' },
      port: { type: 'number', description: 'SSH port, default 22' },
      username: { type: 'string', description: 'SSH user for add and update' },
      password: { type: 'string', description: 'SSH password; omit on update to keep the stored one' },
      note: { type: 'string', description: 'Short note about the server' },
    },
    output: {
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }],
    },
    async execute(args) {
      const store = await readStore()
      const action = String(args.action || 'list').toLowerCase()
      if (action === 'list') {
        return { ok: true, servers: store.servers.map(publicServer) }
      }
      if (action === 'test') {
        const server = findServer(store.servers, args.id)
        if (!server) return { ok: false, error: `没有找到服务器：${args.id ?? ''}` }
        const result = await probe(server, limits)
        const updated = await recordTest(server.id, result, persist)
        return { ok: result.ok, server: updated, message: result.message, durationMs: result.durationMs }
      }
      if (action === 'remove') {
        const server = findServer(store.servers, args.id)
        if (!server) return { ok: false, error: `没有找到服务器：${args.id ?? ''}` }
        store.servers = store.servers.filter(item => item.id !== server.id)
        await persist(store)
        return { ok: true, removed: server.id, servers: store.servers.map(publicServer) }
      }
      if (action !== 'add' && action !== 'update') {
        return { ok: false, error: `不支持的操作：${action}` }
      }
      const isAdd = action === 'add'
      const existing = isAdd ? undefined : findServer(store.servers, args.id)
      if (!isAdd && !existing) return { ok: false, error: `没有找到服务器：${args.id ?? ''}` }
      const host = String(args.host ?? existing?.host ?? '').trim()
      const username = String(args.username ?? existing?.username ?? '').trim()
      if (!host) return { ok: false, error: 'host 不能为空' }
      if (!username) return { ok: false, error: 'username 不能为空' }
      const record = existing ?? { id: randomUUID(), createdAt: new Date().toISOString() }
      const nextPort = Number(args.port ?? existing?.port ?? 22) || 22
      const connectionChanged = !existing
        || existing.host !== host
        || (Number(existing.port) || 22) !== nextPort
        || existing.username !== username
      record.name = String(args.name ?? existing?.name ?? host).trim() || host
      record.host = host
      record.port = nextPort
      record.username = username
      record.note = String(args.note ?? existing?.note ?? '').trim()
      if (connectionChanged) delete record.lastTest
      if (typeof args.password === 'string' && args.password.length > 0) record.password = args.password
      record.updatedAt = new Date().toISOString()
      if (isAdd) store.servers.push(record)
      else store.servers = store.servers.map(item => (item.id === record.id ? record : item))
      await persist(store)
      return { ok: true, server: publicServer(record), servers: store.servers.map(publicServer) }
    },
  })), 'cloud-servers: cloud_servers tool')

  ctx.effect(() => ctx.tools.register(defineTool({
    name: 'cloud_ssh',
    description: 'Run one command on a configured cloud server over SSH and return its stdout, stderr, and exit code.',
    parameters: {
      server: { type: 'string', required: true, description: 'Server name or id as shown in the "Cloud servers" panel' },
      command: { type: 'string', required: true, description: 'Shell command to run on the remote host' },
      timeoutMs: { type: 'number', description: 'Optional command deadline in milliseconds' },
    },
    output: {
      render: (_args, value) => [{ type: 'text', text: typeof value?.text === 'string' ? value.text : JSON.stringify(value, null, 2) }],
    },
    async execute(args) {
      const store = await readStore()
      const server = findServer(store.servers, args.server)
      if (!server) return { ok: false, text: `没有找到服务器：${args.server}` }
      if (!server.password) return { ok: false, text: `服务器「${server.name || server.host}」还没有保存密码，请先在左侧「云服务器」面板里填写。` }
      const result = await runCommand(server, String(args.command), {
        connectTimeoutMs,
        commandTimeoutMs: Number(args.timeoutMs) || commandTimeoutMs,
      })
      const parts = []
      if (result.error) parts.push(`错误：${result.error}`)
      parts.push(`服务器：${server.name || server.host}（${server.username}@${server.host}:${server.port || 22}）`)
      parts.push(`退出码：${result.exitCode === null ? '无' : result.exitCode}`)
      parts.push(`耗时：${result.durationMs}ms`)
      if (result.stdout) parts.push(`stdout:\n${result.stdout}`)
      if (result.stderr) parts.push(`stderr:\n${result.stderr}`)
      if (!result.stdout && !result.stderr && !result.error) parts.push('（没有输出）')
      return {
        ok: Boolean(result.ok),
        exitCode: result.exitCode,
        stdout: result.stdout,
        stderr: result.stderr,
        error: result.error ?? null,
        text: parts.join('\n'),
      }
    },
  })), 'cloud-servers: cloud_ssh tool')

  ctx.inject(['systemPrompt'], (promptCtx) => {
    promptCtx.effect(() => promptCtx.systemPrompt.section({
      name: 'cloud-servers:inventory',
      order: 5000,
      text: () => inventoryText(inventory),
    }), 'cloud-servers: prompt section')
  })

  const handle = async (req, res) => {
    const origin = req.headers.origin
    if (req.method === 'OPTIONS') {
      preflightLog.push({ at: new Date().toISOString(), origin: origin ?? null })
      if (preflightLog.length > 20) preflightLog.shift()
    }
    if (typeof origin === 'string' && origin.length > 0) {
      if (!isLocalOrigin(origin)) {
        sendJson(res, 403, { ok: false, error: 'Forbidden origin' })
        return
      }
      // A loopback page may spell the same Host as localhost or 127.0.0.1; that
      // spelling difference still counts as cross-origin for the browser.
      res.setHeader('access-control-allow-origin', origin)
      res.setHeader('vary', 'Origin')
    }
    if (req.method === 'OPTIONS') {
      res.setHeader('access-control-allow-methods', 'POST, OPTIONS')
      res.setHeader('access-control-allow-headers', 'content-type, x-dsh-cloud')
      res.setHeader('access-control-max-age', '600')
      res.writeHead(204)
      res.end()
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed' })
      return
    }
    if (req.headers['x-dsh-cloud'] !== '1') {
      sendJson(res, 403, { ok: false, error: 'Forbidden' })
      return
    }
    let body
    try {
      body = await readJsonBody(req)
    } catch (error) {
      sendJson(res, 400, { ok: false, error: error.message })
      return
    }
    const method = String(body?.method || '')
    const params = body?.params && typeof body.params === 'object' ? body.params : {}
    try {
      const store = await readStore()
      if (method === 'diag') {
        sendJson(res, 200, { ok: true, lastCalls: panelLog.slice(-5), preflights: preflightLog.slice(-5) })
        return
      }
      panelLog.push({ at: new Date().toISOString(), method, origin: origin ?? null, referer: req.headers.referer ?? null })
      if (panelLog.length > 20) panelLog.shift()
      if (method === 'chat-workspace') {
        sendJson(res, 200, { ok: true, path: await ensureChatWorkspace(chatWorkspacePath) })
        return
      }
      if (method === 'list') {
        sendJson(res, 200, { ok: true, servers: store.servers.map(publicServer) })
        return
      }
      if (method === 'test') {
        const server = findServer(store.servers, params.id)
        if (!server) {
          sendJson(res, 200, { ok: false, error: '没有找到服务器' })
          return
        }
        const result = await probe(server, limits)
        const updated = await recordTest(server.id, result, persist)
        sendJson(res, 200, { ok: result.ok, server: updated, message: result.message, durationMs: result.durationMs })
        return
      }
      if (method === 'remove') {
        const server = findServer(store.servers, params.id)
        if (!server) {
          sendJson(res, 200, { ok: false, error: '没有找到服务器' })
          return
        }
        store.servers = store.servers.filter(item => item.id !== server.id)
        await persist(store)
        sendJson(res, 200, { ok: true, servers: store.servers.map(publicServer) })
        return
      }
      if (method === 'save') {
        const input = params.server && typeof params.server === 'object' ? params.server : {}
        const existing = input.id ? findServer(store.servers, input.id) : undefined
        const host = String(input.host ?? existing?.host ?? '').trim()
        const username = String(input.username ?? existing?.username ?? '').trim()
        if (!host || !username) {
          sendJson(res, 200, { ok: false, error: '主机和用户名不能为空' })
          return
        }
        const record = existing ?? { id: randomUUID(), createdAt: new Date().toISOString() }
        const nextPort = Number(input.port ?? existing?.port ?? 22) || 22
        const connectionChanged = !existing
          || existing.host !== host
          || (Number(existing.port) || 22) !== nextPort
          || existing.username !== username
        record.name = String(input.name ?? existing?.name ?? host).trim() || host
        record.host = host
        record.port = nextPort
        record.username = username
        record.note = String(input.note ?? existing?.note ?? '').trim()
        if (connectionChanged) delete record.lastTest
        if (typeof input.password === 'string' && input.password.length > 0) record.password = input.password
        record.updatedAt = new Date().toISOString()
        if (existing) store.servers = store.servers.map(item => (item.id === record.id ? record : item))
        else store.servers.push(record)
        await persist(store)
        sendJson(res, 200, { ok: true, server: publicServer(record), servers: store.servers.map(publicServer) })
        return
      }
      sendJson(res, 200, { ok: false, error: `未知操作：${method}` })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: error instanceof Error ? error.message : String(error) })
    }
  }

  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(
      () => webCtx.webServer.register({ kind: 'exact', path: ROUTE_PATH, handler: handle }),
      'cloud-servers: panel route',
    )
  })
}
