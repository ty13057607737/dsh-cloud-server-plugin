/**
 * Browser half of the cloud-servers bundle: the "Cloud servers" entry in the
 * left sidebar and the page it opens. The page lists the servers registered on
 * the Host, adds or edits them, probes a connection, and starts a dedicated
 * conversation whose agent can run commands on the selected server.
 */
window.__ModuleLoader__.load({
  id: '@local/cloud-servers',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'cloudServers'
    const PANEL_ID = 'cloud-servers'
    const ROUTE = 'cloud-servers/api'
    const FOCUS_REFRESH_MS = 3000
    /** How long to wait for the Workspace list before registering the target path. */
    const WORKSPACE_WAIT_MS = 8000

    /**
     * Workspace that conversations started from this page belong to. The
     * conversation never lands in the default Workspace: the page reuses the
     * registered Workspace with this title, then the path the Host resolves for
     * this machine, and only then registers that path (Host creation is
     * idempotent per path). Only the title is fixed here: the bundle is
     * installed from a Git repository or a local directory that may be used on
     * another computer, so no absolute path is compiled into the page.
     */
    const CHAT_WORKSPACE = {
      title: '云服务器对话',
    }

    const en = {
      'panel.title': 'Cloud servers',
      'page.title': 'Cloud servers',
      'page.subtitle': 'Connect to a server, check that it answers, and open a conversation that can operate it.',
      'action.add': 'Add server',
      'action.save': 'Save',
      'action.cancel': 'Cancel',
      'action.test': 'Test connection',
      'action.testing': 'Testing…',
      'action.chat': 'Open chat',
      'action.edit': 'Edit',
      'action.delete': 'Delete',
      'action.confirmDelete': 'Delete server',
      'action.retry': 'Retry',
      'empty.title': 'No server yet',
      'empty.body': 'Add a server with its address, SSH user, and password. The password stays on this machine.',
      'field.name': 'Name',
      'field.nameHint': 'prod-web, test-box…',
      'field.host': 'Host',
      'field.hostHint': '203.0.113.10 or example.com',
      'field.port': 'Port',
      'field.username': 'User',
      'field.usernameHint': 'root',
      'field.password': 'Password',
      'field.passwordKeep': 'Leave empty to keep the saved password',
      'field.note': 'Note',
      'field.noteHint': 'What this server runs',
      'form.addTitle': 'Add server',
      'form.editTitle': 'Edit server',
      'status.ok': 'Connected',
      'status.failed': 'Connection failed',
      'status.untested': 'Not tested',
      'badge.passwordSet': 'Password saved',
      'badge.noPassword': 'No password',
      'note.storage': 'Server records live in the local DSH data directory (~/.dsh/cloud-servers/servers.json); passwords are never written into the conversation.',
      'card.chatCount': 'This server has {count} conversations in the workspace',
      'card.chatCountPending': 'Counting conversations for this server in the workspace…',
      'card.chatCountError': 'Conversation count for this server is temporarily unavailable',
      'card.chatCountTitle': 'Counts sessions in the 云服务器对话 workspace by the connection address in their first user message. Archived sessions are excluded.',
      'error.load': 'Could not read the server list.',
      'error.required': 'Host and user are required.',
      'error.port': 'Port must be a number between 1 and 65535.',
      'error.busy': 'Another server is being tested. Wait for it to finish.',
      'confirm.delete': 'Delete this server?',
      'toast.saved': 'Saved',
      'toast.deleted': 'Deleted',
      'toast.testOk': '{name}: connection ok ({ms}ms)',
      'toast.testFail': '{name}: {message}',
      'chat.needPassword': '{name} has no saved password yet. Choose Edit and set one first.',
      'chat.startFailed': 'Could not start a session: {message}',
      'chat.promptIntro': 'I want to work on the cloud server "{name}" ({user}@{host}:{port}). First check the connection with cloud_ssh by running "uname -a && uptime", then tell me the server status. After that, follow my instructions to operate the server.',
    }

    const zh = {
      'panel.title': '云服务器',
      'page.title': '云服务器',
      'page.subtitle': '连接服务器、测试连通性，并打开一个能直接操作它的对话。',
      'action.add': '添加服务器',
      'action.save': '保存',
      'action.cancel': '取消',
      'action.test': '测试连接',
      'action.testing': '测试中…',
      'action.chat': '进入对话',
      'action.edit': '编辑',
      'action.delete': '删除',
      'action.confirmDelete': '确认删除',
      'action.retry': '重试',
      'empty.title': '还没有服务器',
      'empty.body': '添加服务器地址、SSH 用户名和密码。密码只保存在本机。',
      'field.name': '名称',
      'field.nameHint': '生产 Web、测试机…',
      'field.host': '主机',
      'field.hostHint': '203.0.113.10 或 example.com',
      'field.port': '端口',
      'field.username': '用户名',
      'field.usernameHint': 'root',
      'field.password': '密码',
      'field.passwordKeep': '留空则保留已保存的密码',
      'field.note': '备注',
      'field.noteHint': '这台服务器跑什么',
      'form.addTitle': '添加服务器',
      'form.editTitle': '编辑服务器',
      'status.ok': '连接正常',
      'status.failed': '连接失败',
      'status.untested': '未测试',
      'badge.passwordSet': '已保存密码',
      'badge.noPassword': '未设置密码',
      'note.storage': '服务器记录保存在本机 DSH 数据目录（~/.dsh/cloud-servers/servers.json）；密码不会写进对话记录。',
      'card.chatCount': '该服务器，工作区内已有 {count} 个对话',
      'card.chatCountPending': '该服务器，工作区内对话数加载中…',
      'card.chatCountError': '该服务器，工作区内对话数暂时无法读取',
      'card.chatCountTitle': '统计范围：「云服务器对话」工作区；按会话首条用户消息里的连接地址归属服务器，不包含已归档会话。',
      'error.load': '读取服务器列表失败。',
      'error.required': '主机和用户名不能为空。',
      'error.port': '端口必须是 1 到 65535 之间的数字。',
      'error.busy': '正在测试另一台服务器，请等它结束。',
      'confirm.delete': '删除这台服务器？',
      'toast.saved': '已保存',
      'toast.deleted': '已删除',
      'toast.testOk': '{name}：连接成功（{ms}ms）',
      'toast.testFail': '{name}：{message}',
      'chat.needPassword': '「{name}」还没有保存密码，请先点「编辑」填写。',
      'chat.startFailed': '无法新开会话：{message}',
      'chat.promptIntro': '我要操作云服务器「{name}」（{user}@{host}:{port}）。请先用 cloud_ssh 执行 "uname -a && uptime" 测试连接，然后用中文告诉我服务器状态；之后就按我的指令在服务器上操作。',
    }

    const CSS = `
.cs-root {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: 28px 24px 64px;
  color: var(--dsw-alias-label-primary, #1f2329);
  background: var(--dsw-alias-bg-base, transparent);
}
.cs-inner { max-width: 880px; margin: 0 auto; }
.cs-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
.cs-title { margin: 0; font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: 0.1px; }
.cs-subtitle { margin: 6px 0 0; max-width: 560px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary, #646a73); }
.cs-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(31,35,41,.14));
  background: transparent;
  color: var(--dsw-alias-label-primary, #1f2329);
  font: inherit;
  font-size: 13px;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}
.cs-btn:hover { background: var(--dsw-alias-bg-layer-2, rgba(31,35,41,.06)); }
.cs-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4d6bfe); outline-offset: 2px; }
.cs-btn[disabled] { opacity: .55; cursor: default; }
.cs-btn-danger { color: var(--dsw-alias-state-error-primary, #d83931); }
.cs-btn-sm { height: 28px; padding: 0 10px; font-size: 12px; }
.cs-notice { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 20px; background: var(--dsw-alias-bg-layer-2, rgba(31,35,41,.06)); color: var(--dsw-alias-label-primary, #1f2329); }
.cs-notice-ok { color: var(--dsw-alias-state-success-primary, #2ea121); }
.cs-notice-fail { color: var(--dsw-alias-state-error-primary, #d83931); }
.cs-list { display: flex; flex-direction: column; gap: 10px; }
.cs-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(31,35,41,.14));
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1, #fff);
}
.cs-card-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.cs-card-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.cs-name { font-size: 14px; line-height: 20px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-addr { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cs-badges { display: flex; align-items: center; gap: 8px; flex: none; }
.cs-card-count { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); }
.cs-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex: none; flex-wrap: wrap; }
.cs-pill { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px; line-height: 1; background: var(--dsw-alias-bg-layer-2, rgba(31,35,41,.06)); color: var(--dsw-alias-label-secondary, #646a73); flex: none; }
.cs-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-label-secondary, #8f959e); }
.cs-dot-ok { background: var(--dsw-alias-state-success-primary, #2ea121); }
.cs-dot-fail { background: var(--dsw-alias-state-error-primary, #d83931); }
.cs-empty {
  display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 40px 24px; text-align: center;
  border: 1px dashed var(--dsw-alias-border-l2, rgba(31,35,41,.24)); border-radius: 12px;
  color: var(--dsw-alias-label-secondary, #646a73);
}
.cs-empty-title { font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary, #1f2329); }
.cs-empty-body { font-size: 13px; line-height: 20px; max-width: 420px; }
.cs-empty-actions { margin-top: 8px; }
.cs-form { margin-bottom: 18px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1, rgba(31,35,41,.14)); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, #fff); }
.cs-form-title { margin: 0 0 12px; font-size: 14px; font-weight: 600; }
.cs-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.cs-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.cs-label { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary, #646a73); }
.cs-input {
  box-sizing: border-box; width: 100%; height: 32px; padding: 0 10px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(31,35,41,.14)); border-radius: 8px;
  background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #1f2329);
  font: inherit; font-size: 13px;
}
.cs-input:focus { outline: none; border-color: var(--dsw-alias-brand-primary, #4d6bfe); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 24%, transparent); }
.cs-input[aria-invalid='true'] { border-color: var(--dsw-alias-state-error-primary, #d83931); }
.cs-hint { margin: 0; font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary, #646a73); }
.cs-form-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.cs-foot { margin-top: 20px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary, #646a73); }
.cs-confirm { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary, #646a73); }
@media (max-width: 760px) {
  .cs-root { padding: 20px 16px 48px; }
  .cs-card { flex-direction: column; align-items: stretch; }
  .cs-badges { justify-content: flex-start; }
  .cs-grid { grid-template-columns: minmax(0, 1fr); }
  .cs-header { flex-direction: column; }
}
`

    /**
     * Endpoint candidates in preference order.
     *
     * The page's own origin is the only origin that reaches the Host: the Web GUI
     * serves the page from the Host itself, and the Desktop shell serves it from
     * `dsh-app://app` and proxies every non-asset path of that origin to its Host
     * (rewriting the request's Host, Origin, and credential headers on the way).
     * The loopback URL the shell advertises as `__DSH_TRANSPORT__.streamBaseUrl`
     * is not usable from the page: the Host's browser-trust fence refuses a
     * request whose Origin is not its own http(s) authority, and that refusal
     * carries no CORS headers, so the browser reports it as a network failure.
     * It stays a last resort for a shell that serves the page from `file:`.
     * @returns Candidate endpoint URLs, de-duplicated.
     */
    function apiCandidates() {
      const urls = [`/${ROUTE}`]
      const location = window.location
      if (location.protocol === 'file:') {
        const transport = window.__DSH_TRANSPORT__
        const base = transport && typeof transport.streamBaseUrl === 'string'
          ? transport.streamBaseUrl.replace(/\/+$/, '')
          : ''
        if (/^https?:/i.test(base)) urls.push(`${base}/${ROUTE}`)
      }
      return [...new Set(urls)]
    }

    /** Call the panel endpoint, trying each candidate transport in turn. */
    async function callApi(method, params) {
      const candidates = apiCandidates()
      if (candidates.length === 0) throw new Error('Host HTTP origin is unavailable')
      const failures = []
      for (const url of candidates) {
        let response
        try {
          response = await fetch(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-dsh-cloud': '1' },
            credentials: 'same-origin',
            body: JSON.stringify({ method, params: params || {} }),
          })
        } catch (networkFailure) {
          failures.push(`${url}: ${networkFailure.message}`)
          continue
        }
        let payload = null
        try { payload = await response.json() } catch { payload = null }
        if (!response.ok) {
          failures.push(`${url}: HTTP ${response.status}${payload && payload.error ? ` ${payload.error}` : ''}`)
          continue
        }
        if (!payload) {
          failures.push(`${url}: empty response`)
          continue
        }
        return payload
      }
      const location = window.location
      throw new Error(`${failures.join(' | ')} [page ${location.protocol}//${location.host}]`)
    }

    /** Status pill for a server's last probe. */
    function StatusPill({ t, server }) {
      const last = server.lastTest
      let tone = 'idle'
      let label = t('status.untested')
      if (last && last.ok === true) { tone = 'ok'; label = t('status.ok') }
      else if (last && last.ok === false) { tone = 'fail'; label = t('status.failed') }
      const title = last && last.at ? `${last.message || label} · ${new Date(last.at).toLocaleString()}` : label
      return h('span', { className: 'cs-pill', title },
        h('span', { className: `cs-dot${tone === 'ok' ? ' cs-dot-ok' : tone === 'fail' ? ' cs-dot-fail' : ''}` }),
        label)
    }

    /** One labelled field. */
    function Field({ id, label, hint, invalid, children }) {
      return h('div', { className: 'cs-field' },
        h('label', { className: 'cs-label', htmlFor: id }, label),
        children,
        hint ? h('p', { className: 'cs-hint', id: `${id}-hint` }, hint) : null,
        invalid ? h('p', { className: 'cs-hint', id: `${id}-error` }, invalid) : null)
    }

    /** The panel page. */
    function CloudServersPage(props) {
      const t = props.t
      const startChat = props.startChat
      const [status, setStatus] = useState('loading')
      const [servers, setServers] = useState([])
      const [chatCounts, setChatCounts] = useState({})
      const [countsStatus, setCountsStatus] = useState('loading')
      const [loadError, setLoadError] = useState(null)
      const [draft, setDraft] = useState(null)
      const [draftErrors, setDraftErrors] = useState({})
      const [saving, setSaving] = useState(false)
      const [busyId, setBusyId] = useState(null)
      const [pendingDelete, setPendingDelete] = useState(null)
      const [notice, setNotice] = useState(null)
      const mounted = useRef(true)
      const savingRef = useRef(false)
      const confirmRef = useRef(null)
      const lastFocusRefresh = useRef(0)
      const nameInputRef = useRef(null)
      const countsRequest = useRef(0)

      useEffect(() => {
        mounted.current = true
        return () => { mounted.current = false }
      }, [])

      const reloadCounts = useCallback(async () => {
        const request = countsRequest.current + 1
        countsRequest.current = request
        try {
          const payload = await callApi('counts', {})
          if (!mounted.current || request !== countsRequest.current) return
          if (payload && payload.ok !== false && payload.available !== false
            && payload.counts && typeof payload.counts === 'object') {
            setChatCounts(payload.counts)
            setCountsStatus('ready')
          } else {
            setCountsStatus('error')
          }
        } catch {
          // Counts are ancillary; keep the server list usable when they fail.
          if (mounted.current && request === countsRequest.current) setCountsStatus('error')
        }
      }, [])

      const reload = useCallback(async () => {
        void reloadCounts()
        try {
          const payload = await callApi('list')
          if (!mounted.current) return
          setServers(Array.isArray(payload.servers) ? payload.servers : [])
          setStatus('ready')
          setLoadError(null)
        } catch (loadFailure) {
          if (!mounted.current) return
          setStatus('error')
          setLoadError(loadFailure.message || '')
        }
      }, [reloadCounts])

      useEffect(() => { void reload() }, [reload])

      // Another window, the agent's tools, or this page can change the registry;
      // refresh when the page regains focus, throttled so tabbing cannot spam the Host.
      useEffect(() => {
        const onFocus = () => {
          const now = Date.now()
          if (now - lastFocusRefresh.current < FOCUS_REFRESH_MS) return
          lastFocusRefresh.current = now
          void reload()
        }
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [reload])

      useEffect(() => {
        if (!notice) return undefined
        const timer = setTimeout(() => { if (mounted.current) setNotice(null) }, 4000)
        return () => clearTimeout(timer)
      }, [notice])

      useEffect(() => {
        if (pendingDelete && confirmRef.current) confirmRef.current.focus()
      }, [pendingDelete])

      const openAdd = () => {
        setPendingDelete(null)
        setDraftErrors({})
        setDraft({ id: '', name: '', host: '', port: '22', username: 'root', password: '', note: '' })
        setTimeout(() => { if (nameInputRef.current) nameInputRef.current.focus() }, 0)
      }

      const openEdit = (server) => {
        setPendingDelete(null)
        setDraftErrors({})
        setDraft({
          id: server.id,
          name: server.name || '',
          host: server.host || '',
          port: String(server.port || 22),
          username: server.username || '',
          password: '',
          note: server.note || '',
        })
        setTimeout(() => { if (nameInputRef.current) nameInputRef.current.focus() }, 0)
      }

      const validateDraft = (candidate) => {
        const errors = {}
        if (!String(candidate.host || '').trim()) errors.host = t('error.required')
        if (!String(candidate.username || '').trim()) errors.username = t('error.required')
        const port = Number(candidate.port)
        if (!Number.isInteger(port) || port < 1 || port > 65535) errors.port = t('error.port')
        return errors
      }

      const save = async () => {
        if (!draft || savingRef.current) return
        const errors = validateDraft(draft)
        if (Object.keys(errors).length > 0) {
          setDraftErrors(errors)
          return
        }
        savingRef.current = true
        setSaving(true)
        try {
          const payload = await callApi('save', {
            server: {
              id: draft.id || undefined,
              name: String(draft.name || '').trim(),
              host: String(draft.host || '').trim(),
              port: Number(draft.port),
              username: String(draft.username || '').trim(),
              password: draft.password,
              note: String(draft.note || '').trim(),
            },
          })
          if (payload.ok === false) throw new Error(payload.error || t('error.load'))
          if (!mounted.current) return
          setServers(Array.isArray(payload.servers) ? payload.servers : [])
          setDraft(null)
          setDraftErrors({})
          setNotice({ tone: 'ok', text: t('toast.saved') })
          void reloadCounts()
        } catch (saveFailure) {
          if (mounted.current) setNotice({ tone: 'fail', text: saveFailure.message || t('error.load') })
        } finally {
          savingRef.current = false
          if (mounted.current) setSaving(false)
        }
      }

      const test = async (server) => {
        if (busyId) {
          setNotice({ tone: 'fail', text: t('error.busy') })
          return
        }
        setBusyId(server.id)
        setNotice(null)
        try {
          const payload = await callApi('test', { id: server.id })
          if (!mounted.current) return
          if (payload.server) {
            setServers(previous => previous.map(item => (item.id === payload.server.id ? payload.server : item)))
          } else {
            await reload()
          }
          const name = server.name || server.host
          if (payload.ok) {
            setNotice({ tone: 'ok', text: t('toast.testOk', { name, ms: String(payload.durationMs ?? '') }) })
          } else {
            setNotice({ tone: 'fail', text: t('toast.testFail', { name, message: payload.message || payload.error || t('status.failed') }) })
          }
        } catch (testFailure) {
          if (mounted.current) setNotice({ tone: 'fail', text: t('toast.testFail', { name: server.name || server.host, message: testFailure.message }) })
        } finally {
          if (mounted.current) setBusyId(null)
        }
      }

      const remove = async (server) => {
        if (busyId) {
          setNotice({ tone: 'fail', text: t('error.busy') })
          return
        }
        setBusyId(server.id)
        try {
          const payload = await callApi('remove', { id: server.id })
          if (!mounted.current) return
          if (payload.ok === false) throw new Error(payload.error || t('error.load'))
          if (payload.servers) setServers(payload.servers)
          setPendingDelete(null)
          setNotice({ tone: 'ok', text: t('toast.deleted') })
        } catch (removeFailure) {
          if (mounted.current) setNotice({ tone: 'fail', text: removeFailure.message || t('error.load') })
        } finally {
          if (mounted.current) setBusyId(null)
        }
      }

      const enterChat = (server) => {
        if (!server.hasPassword) {
          setNotice({ tone: 'fail', text: t('chat.needPassword', { name: server.name || server.host }) })
          return
        }
        const prompt = t('chat.promptIntro', {
          name: server.name || server.host,
          user: server.username,
          host: server.host,
          port: String(server.port || 22),
        })
        void (async () => {
          let failure = null
          try { failure = await startChat(prompt) } catch (startFailure) {
            failure = startFailure instanceof Error ? startFailure.message : String(startFailure)
          }
          if (failure && mounted.current) {
            setNotice({ tone: 'fail', text: t('chat.startFailed', { message: failure }) })
          }
        })()
      }

      const header = h('div', { className: 'cs-header' },
        h('div', null,
          h('h1', { className: 'cs-title' }, t('page.title')),
          h('p', { className: 'cs-subtitle' }, t('page.subtitle'))),
        h('button', { type: 'button', className: 'cs-btn', onClick: openAdd }, t('action.add')))

      const rows = servers.map((server) => {
        const confirming = pendingDelete === server.id
        const busy = busyId === server.id
        const chatCount = chatCounts[server.id]
        const countText = countsStatus === 'ready' && typeof chatCount === 'number'
          ? t('card.chatCount', { count: String(chatCount) })
          : countsStatus === 'loading'
            ? t('card.chatCountPending')
            : t('card.chatCountError')
        return h('div', { className: 'cs-card', key: server.id },
          h('div', { className: 'cs-card-main' },
            h('div', { className: 'cs-card-title' },
              h('span', { className: 'cs-name', title: server.name || server.host }, server.name || server.host),
              h(StatusPill, { t, server })),
            h('div', { className: 'cs-addr', title: `${server.username}@${server.host}:${server.port || 22}` },
              `${server.username}@${server.host}:${server.port || 22}`),
            h('div', { className: 'cs-badges' },
              h('span', { className: 'cs-pill' }, server.hasPassword ? t('badge.passwordSet') : t('badge.noPassword')),
              server.note ? h('span', { className: 'cs-note', title: server.note }, server.note) : null),
            h('div', { className: 'cs-card-count', title: t('card.chatCountTitle') }, countText)),
          h('div', { className: 'cs-actions' },
            h('button', {
              type: 'button',
              className: 'cs-btn cs-btn-sm',
              disabled: Boolean(busyId),
              onClick: () => enterChat(server),
            }, t('action.chat')),
            h('button', {
              type: 'button',
              className: 'cs-btn cs-btn-sm',
              disabled: Boolean(busyId),
              onClick: () => { void test(server) },
            }, busy ? t('action.testing') : t('action.test')),
            h('button', {
              type: 'button',
              className: 'cs-btn cs-btn-sm',
              disabled: Boolean(busyId),
              onClick: () => openEdit(server),
            }, t('action.edit')),
            confirming
              ? h('span', {
                className: 'cs-confirm',
                onKeyDown: (event) => { if (event.key === 'Escape') setPendingDelete(null) },
              },
              t('confirm.delete'),
              h('button', {
                type: 'button',
                ref: confirmRef,
                className: 'cs-btn cs-btn-sm cs-btn-danger',
                disabled: Boolean(busyId),
                onClick: () => { void remove(server) },
              }, t('action.confirmDelete')),
              h('button', { type: 'button', className: 'cs-btn cs-btn-sm', onClick: () => setPendingDelete(null) }, t('action.cancel')))
              : h('button', {
                type: 'button',
                className: 'cs-btn cs-btn-sm cs-btn-danger',
                disabled: Boolean(busyId),
                onClick: () => setPendingDelete(server.id),
              }, t('action.delete'))))
      })

      const body = status === 'loading'
        ? h('div', { className: 'cs-empty', 'aria-busy': 'true' }, h('div', { className: 'cs-empty-title' }, '…'))
        : status === 'error'
          ? h('div', { className: 'cs-empty', role: 'alert' },
            h('div', { className: 'cs-empty-title' }, t('error.load')),
            h('div', { className: 'cs-empty-body' }, loadError || ''),
            h('div', { className: 'cs-empty-actions' },
              h('button', { type: 'button', className: 'cs-btn', onClick: () => { void reload() } }, t('action.retry'))))
          : servers.length === 0
            ? h('div', { className: 'cs-empty' },
              h('div', { className: 'cs-empty-title' }, t('empty.title')),
              h('div', { className: 'cs-empty-body' }, t('empty.body')),
              h('div', { className: 'cs-empty-actions' },
                h('button', { type: 'button', className: 'cs-btn', onClick: openAdd }, t('action.add'))))
            : h('div', { className: 'cs-list' }, rows)

      const form = draft
        ? h('form', {
          className: 'cs-form',
          onSubmit: (event) => { event.preventDefault(); void save() },
        },
        h('h2', { className: 'cs-form-title' }, draft.id ? t('form.editTitle') : t('form.addTitle')),
        h('div', { className: 'cs-grid' },
          h(Field, { id: 'cs-name', label: t('field.name') },
            h('input', {
              id: 'cs-name',
              ref: nameInputRef,
              className: 'cs-input',
              value: draft.name,
              placeholder: t('field.nameHint'),
              onChange: event => setDraft({ ...draft, name: event.target.value }),
            })),
          h(Field, { id: 'cs-host', label: t('field.host'), invalid: draftErrors.host },
            h('input', {
              id: 'cs-host',
              className: 'cs-input',
              value: draft.host,
              placeholder: t('field.hostHint'),
              'aria-invalid': draftErrors.host ? 'true' : 'false',
              'aria-describedby': draftErrors.host ? 'cs-host-error' : undefined,
              onChange: (event) => {
                setDraft({ ...draft, host: event.target.value })
                if (draftErrors.host) setDraftErrors({ ...draftErrors, host: undefined })
              },
            })),
          h(Field, { id: 'cs-port', label: t('field.port'), invalid: draftErrors.port },
            h('input', {
              id: 'cs-port',
              className: 'cs-input',
              value: draft.port,
              inputMode: 'numeric',
              'aria-invalid': draftErrors.port ? 'true' : 'false',
              'aria-describedby': draftErrors.port ? 'cs-port-error' : undefined,
              onChange: (event) => {
                setDraft({ ...draft, port: event.target.value })
                if (draftErrors.port) setDraftErrors({ ...draftErrors, port: undefined })
              },
            })),
          h(Field, { id: 'cs-user', label: t('field.username'), invalid: draftErrors.username },
            h('input', {
              id: 'cs-user',
              className: 'cs-input',
              value: draft.username,
              placeholder: t('field.usernameHint'),
              'aria-invalid': draftErrors.username ? 'true' : 'false',
              'aria-describedby': draftErrors.username ? 'cs-user-error' : undefined,
              onChange: (event) => {
                setDraft({ ...draft, username: event.target.value })
                if (draftErrors.username) setDraftErrors({ ...draftErrors, username: undefined })
              },
            })),
          h(Field, { id: 'cs-pass', label: t('field.password'), hint: draft.id ? t('field.passwordKeep') : null },
            h('input', {
              id: 'cs-pass',
              className: 'cs-input',
              type: 'password',
              value: draft.password,
              autoComplete: 'new-password',
              onChange: event => setDraft({ ...draft, password: event.target.value }),
            })),
          h(Field, { id: 'cs-note', label: t('field.note') },
            h('input', {
              id: 'cs-note',
              className: 'cs-input',
              value: draft.note,
              placeholder: t('field.noteHint'),
              onChange: event => setDraft({ ...draft, note: event.target.value }),
            }))),
        h('div', { className: 'cs-form-actions' },
          h('button', {
            type: 'button', className: 'cs-btn', disabled: saving,
            onClick: () => { setDraft(null); setDraftErrors({}) },
          }, t('action.cancel')),
          h('button', {
            type: 'submit', className: 'cs-btn', disabled: saving,
          }, saving ? '…' : t('action.save'))))
        : null

      return h('div', { className: 'cs-root' },
        h('style', null, CSS),
        h('div', { className: 'cs-inner' },
          header,
          notice
            ? h('p', {
              className: `cs-notice ${notice.tone === 'ok' ? 'cs-notice-ok' : 'cs-notice-fail'}`,
              role: 'status',
            }, notice.text)
            : null,
          form,
          body,
          h('p', { className: 'cs-foot' }, t('note.storage'))))
    }

    /** Sidebar glyph: a cloud with a terminal prompt. */
    function CloudServersIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': 'true', focusable: 'false', style: { display: 'block' },
      },
      h('path', {
        d: 'M4.6 12.4h6.9a2.75 2.75 0 0 0 .36-5.48 3.65 3.65 0 0 0-7-1.1A2.55 2.55 0 0 0 4.6 12.4Z',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinejoin: 'round',
      }),
      h('path', { d: 'M6.5 8.4 8 9.7l-1.5 1.3', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { d: 'M9 11h1.6', stroke: 'currentColor', strokeWidth: 1.2, strokeLinecap: 'round' }))
    }

    /** Compare Workspace paths regardless of separator style or trailing slash. */
    function normalizeWorkspacePath(value) {
      return String(value || '').replace(/[\\/]+/g, '\\').replace(/\\+$/, '').toLowerCase()
    }

    /**
     * Resolve the Workspace a cloud-server conversation belongs to, leaving the
     * default Workspace untouched: reuse the Workspace with the target title,
     * then the path the Host resolves for this machine, and register that path
     * only when nothing is listed yet.
     * @param ctx - Client plugin context with the `workspaces` service.
     * @returns Workspace id to open the conversation in.
     */
    async function resolveChatWorkspace(ctx) {
      const source = ctx.workspaces.list
      let snapshot = source.getSnapshot()
      if (snapshot.phase !== 'ready') {
        snapshot = await new Promise((resolve) => {
          let settled = false
          let timer = 0
          let unsubscribe = () => {}
          function finish() {
            if (settled) return
            settled = true
            clearTimeout(timer)
            unsubscribe()
            resolve(source.getSnapshot())
          }
          timer = setTimeout(finish, WORKSPACE_WAIT_MS)
          unsubscribe = source.subscribe(() => {
            if (source.getSnapshot().phase === 'ready') finish()
          })
          if (source.getSnapshot().phase === 'ready') finish()
        })
      }
      const items = Array.isArray(snapshot.items) ? snapshot.items : []
      const byTitle = items.find(item => item.title === CHAT_WORKSPACE.title)
      if (byTitle) return byTitle.workspaceId
      let target = ''
      try {
        const reply = await callApi('chat-workspace')
        if (reply && reply.ok !== false && typeof reply.path === 'string') target = reply.path.trim()
      } catch (error) {
        // The Host resolves the path; the panel's own list call uses the same
        // route, so this only happens when the Host endpoint is unreachable.
        console.warn('[cloud-servers] could not resolve the chat workspace path', error)
      }
      if (target) {
        const wantedPath = normalizeWorkspacePath(target)
        const listed = items.find(item => normalizeWorkspacePath(item.path) === wantedPath)
        if (listed) return listed.workspaceId
        const created = await ctx.workspaces.create({ path: target })
        return created.workspaceId
      }
      // Falling back to a listed Workspace keeps "Open chat" usable instead of
      // failing outright when the Host cannot answer.
      if (items.length > 0) return items[0].workspaceId
      throw new Error('No Workspace is available to start the conversation')
    }

    return {
      inject: ['slots', 'locale', 'layout', 'uiWorkspace', 'workspaces'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'cloud-servers: dictionaries')
        const t = ctx.locale.bind(NS)

        let chatWorkspace
        const chatWorkspaceId = () => {
          if (!chatWorkspace) {
            chatWorkspace = resolveChatWorkspace(ctx).catch((error) => {
              chatWorkspace = undefined
              throw error
            })
          }
          return chatWorkspace
        }

        const liveChatWorkspaceId = async () => {
          let workspaceId = await chatWorkspaceId()
          const snapshot = ctx.workspaces.list.getSnapshot()
          if (snapshot.phase === 'ready' && !snapshot.items.some(item => item.workspaceId === workspaceId)) {
            chatWorkspace = undefined
            workspaceId = await chatWorkspaceId()
          }
          return workspaceId
        }

        const startChat = async (prompt) => {
          try {
            const workspaceId = await liveChatWorkspaceId()
            ctx.uiWorkspace.startSession(workspaceId, { prompt, whenDraftExists: 'append' })
            return null
          } catch (error) {
            console.error('[cloud-servers] could not start a session', error)
            return error instanceof Error ? error.message : String(error)
          }
        }

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ startChat, t }),
        }, CloudServersPage))

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: () => t('panel.title'),
          locale: NS,
        }, CloudServersIcon))
      },
    }
  },
})
