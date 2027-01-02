/**
 * Windows-only attention bridge for DeepSeek Harness.
 *
 * DSH keeps its prompts in the Web UI. This host plugin observes the same
 * question, approval, and error events without claiming them, and delegates
 * the native Windows work to a small hidden PowerShell helper.
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'

const HELPER_PATH = fileURLToPath(new URL('./notify.ps1', import.meta.url))
const LOGGER_NAME = 'dsh-unfocused-alert'
const MAX_NOTIFICATION_CHARS = 1800
const NETWORK_ALERT_COOLDOWN_MS = 60_000
const ERROR_ALERT_DEDUPE_MS = 5_000
const FINAL_ERROR_SUPPRESSION_MS = 1_500
const MAX_HELPER_LIFETIME_MINUTES = 15

/**
 * Live notification preferences. Volatile fields take effect without
 * restarting the plugin, and every setting defaults to the previous behavior.
 */
export const Config = z.object({
  chooseOption: z.boolean().default(true).volatile(),
  answerQuestion: z.boolean().default(true).volatile(),
  approval: z.boolean().default(true).volatile(),
  planReview: z.boolean().default(true).volatile(),
  networkDisconnected: z.boolean().default(true).volatile(),
  networkTimeout: z.boolean().default(true).volatile(),
  taskError: z.boolean().default(true).volatile(),
  taskComplete: z.boolean().default(true).volatile(),
  taskbar: z.boolean().default(true).volatile(),
  windowsNotification: z.boolean().default(true).volatile(),
})

const ALERT_TYPE_LABELS = Object.freeze({
  chooseOption: '选择选项',
  answerQuestion: '回答问题',
  approval: '请求授权',
  planReview: '计划确认',
  networkDisconnected: '网络断开',
  networkTimeout: '网络超时',
  taskError: '任务出错',
  taskComplete: '任务完成',
})
const ALERT_TYPE_KEYS = Object.freeze(Object.keys(ALERT_TYPE_LABELS))
const DEFAULT_SETTINGS = Object.freeze({
  ...Object.fromEntries(ALERT_TYPE_KEYS.map(key => [key, true])),
  taskbar: true,
  windowsNotification: true,
})

const NETWORK_CODES = new Set([
  'TRANSPORT',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ECONNABORTED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ENETDOWN',
  'ENETUNREACH',
  'EHOSTUNREACH',
  'EHOSTDOWN',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_SOCKET',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
])

const NETWORK_MESSAGE = /(?:\b(?:network|offline|internet|econnreset|econnrefused|econnaborted|etimedout|enotfound|eai_again|ehostunreach|enetunreach|enetdown|epipe)\b|\b(?:fetch failed|failed to fetch|getaddrinfo|socket hang up|socket closed|connection reset|connection refused|connection closed|connection aborted|connection failed|stream ended (?:before|without)|premature close|other side closed|HTTP2 request did not get a response|WebSocket closed unexpectedly)\b|网络(?:已)?(?:断开|中断|异常|错误|不可用|连接失败)|连接(?:已)?(?:断开|中断|失败|重置|关闭)|无法连接)/i
const TIMEOUT_MESSAGE = /\b(?:timed?\s*out|timeout)\b|超时/i
const CONNECTION_CONTEXT = /\b(?:network|connection|socket|request|fetch|stream|server|upstream)\b|网络|连接|请求|上游/i

/** Resolve the Windows PowerShell executable that is part of Windows. */
function powershellPath() {
  const root = process.env.SystemRoot || process.env.WINDIR || 'C:\\Windows'
  const builtin = join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  return existsSync(builtin) ? builtin : 'powershell.exe'
}

/** Choose the executable whose top-level windows are the DSH desktop windows. */
function desktopExecutable() {
  const advertised = process.env.DSH_NODE_EXECUTABLE
  if (typeof advertised === 'string' && advertised && existsSync(advertised)) return advertised
  return process.execPath
}

/** Read the desktop app's registered Windows notification identity. */
function desktopAppId() {
  const candidates = []
  if (typeof process.execPath === 'string') {
    candidates.push(join(dirname(process.execPath), 'resources', 'app', 'package.json'))
    candidates.push(join(dirname(process.execPath), 'resources', 'app.asar', 'package.json'))
  }
  const installDir = process.env.DSH_INSTALL_DIR
  if (typeof installDir === 'string' && installDir) {
    candidates.push(join(installDir, '..', '..', '..', 'package.json'))
    candidates.push(join(installDir, '..', '..', '..', '..', 'package.json'))
  }
  for (const candidate of candidates) {
    try {
      const manifest = JSON.parse(readFileSync(candidate, 'utf8'))
      const id = manifest?.dshDesktopAppId
      if (typeof id === 'string' && /^[A-Za-z0-9._-]{1,128}$/.test(id)) return id
    } catch {
      // Try the next installation layout.
    }
  }
  return 'com.deepseek.dsh'
}

function cleanText(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function clipText(text, limit = MAX_NOTIFICATION_CHARS) {
  if (text.length <= limit) return text
  return `${text.slice(0, Math.max(0, limit - 1))}…`
}

function localizedText(value) {
  if (typeof value === 'string') return cleanText(value)
  if (value === null || typeof value !== 'object') return ''
  const entries = Object.entries(value)
  const chinese = entries.find(([locale, text]) => /^zh(?:[-_]|$)/i.test(locale) && cleanText(text))
  if (chinese) return cleanText(chinese[1])
  const english = entries.find(([locale, text]) => /^en(?:[-_]|$)/i.test(locale) && cleanText(text))
  if (english) return cleanText(english[1])
  for (const [, text] of entries) {
    if (typeof text === 'string' && cleanText(text)) return cleanText(text)
  }
  return ''
}

function readSetting(config, key) {
  const field = config?.[key]
  const value = field !== null && typeof field === 'object' && typeof field.get === 'function'
    ? field.get()
    : field
  return typeof value === 'boolean' ? value : DEFAULT_SETTINGS[key]
}

function readSettings(config) {
  return Object.fromEntries(Object.keys(DEFAULT_SETTINGS).map(key => [key, readSetting(config, key)]))
}

function deliveryFor(settings, type) {
  if (settings[type] !== true) return null
  if (type === 'taskComplete') {
    return settings.windowsNotification === true
      ? { taskbar: false, windowsNotification: true }
      : null
  }
  if (settings.taskbar !== true && settings.windowsNotification !== true) return null
  return {
    taskbar: settings.taskbar === true,
    windowsNotification: settings.windowsNotification === true,
  }
}

function networkKind(codes, message) {
  const upperCodes = (Array.isArray(codes) ? codes : [codes])
    .filter(code => typeof code === 'string')
    .map(code => code.toUpperCase())
  if (upperCodes.includes('TIMEOUT')) return 'timeout'
  if (upperCodes.some(code => NETWORK_CODES.has(code))) return 'disconnected'

  const text = cleanText(message)
  if (TIMEOUT_MESSAGE.test(text) && CONNECTION_CONTEXT.test(text)) return 'timeout'
  if (NETWORK_MESSAGE.test(text)) return 'disconnected'
  return null
}

function extractError(error) {
  const messages = []
  const codes = []
  const seen = new Set()

  const addMessage = (text) => {
    const cleaned = cleanText(text)
    if (cleaned && !messages.includes(cleaned)) messages.push(cleaned)
  }
  const addCode = (code) => {
    if (typeof code === 'string' && code.trim() && !codes.includes(code.trim())) codes.push(code.trim())
  }
  const visit = (value, depth) => {
    if (value === null || value === undefined || depth > 4) return
    if (typeof value === 'string') {
      addMessage(value)
      return
    }
    if (typeof value !== 'object') return
    if (seen.has(value)) return
    seen.add(value)
    addCode(value.code)
    if (typeof value.message === 'string') addMessage(value.message)
    else if (typeof value.name === 'string') addMessage(value.name)
    if (value.cause !== undefined) visit(value.cause, depth + 1)
    if (value.failure !== undefined) visit(value.failure, depth + 1)
    if (Array.isArray(value.errors)) {
      for (const nested of value.errors) visit(nested, depth + 1)
    }
  }
  visit(error, 0)

  let text = ''
  for (const part of messages) {
    if (!text) {
      text = part
    } else if (!text.includes(part) && !part.includes(text)) {
      text += `\n原因：${part}`
    }
  }
  if (!text) {
    if (error !== undefined) {
      try {
        text = cleanText(JSON.stringify(error))
      } catch {
        text = cleanText(String(error))
      }
    }
  }
  return { message: clipText(text || '未提供错误详情。'), codes }
}

function buildQuestionAlert(request) {
  const questions = Array.isArray(request?.questions)
    ? request.questions.filter(question => question !== null && typeof question === 'object')
    : []
  if (questions.length === 0) return null

  const kinds = questions.map(question => question.intent?.kind)
  let type = 'answerQuestion'
  if (kinds.includes('approval')) type = 'approval'
  else if (kinds.includes('plan-review')) type = 'planReview'
  else if (questions.some(question => Array.isArray(question.options) && question.options.length > 0)) type = 'chooseOption'
  const label = ALERT_TYPE_LABELS[type]

  const lines = questions.slice(0, 6).map((question, index) => {
    const intent = question.intent
    const displayQuestion = localizedText(intent?.display?.question)
    const prompt = displayQuestion || cleanText(question.question) || cleanText(question.header) || '未提供问题内容'
    let block = `${index + 1}. ${prompt}`

    const options = Array.isArray(question.options)
      ? question.options
        .map(option => cleanText(option?.label))
        .filter(Boolean)
      : []
    if (options.length > 0) {
      block += `\n   选项：${options.slice(0, 12).map((label, optionIndex) => `${optionIndex + 1}）${label}`).join('  ')}`
    }

    const intentDetail = localizedText(intent?.display?.detail)
    const detail = intentDetail || cleanText(question.detail)
    if (detail) {
      block += `\n   ${intent?.kind === 'plan-review' ? '计划摘要' : '说明'}：${clipText(detail, 450)}`
    }
    return clipText(block, 700)
  })
  if (questions.length > 6) lines.push(`…另有 ${questions.length - 6} 个问题，请在 DSH 中查看。`)

  return {
    type,
    alert: {
      title: `DSH · ${label}`,
      body: clipText(`类型：${label}\n${lines.join('\n')}`),
    },
  }
}

function buildApprovalAlert(request) {
  const tool = cleanText(request?.toolName) || '未知工具'
  const reason = localizedText(request?.displayReason) || cleanText(request?.reason)
  const lines = [
    '类型：请求授权',
    `工具：${tool}`,
    reason ? `内容：${reason}` : `内容：AI 请求授权执行工具「${tool}」。`,
  ]
  return {
    type: 'approval',
    alert: { title: `DSH · ${ALERT_TYPE_LABELS.approval}`, body: clipText(lines.join('\n')) },
  }
}

function buildErrorAlert(details, prefix = '') {
  const kind = networkKind(details.codes, details.message)
  const type = kind === 'timeout' ? 'networkTimeout' : kind === 'disconnected' ? 'networkDisconnected' : 'taskError'
  const label = ALERT_TYPE_LABELS[type]
  const code = details.codes.filter(code => code && code !== 'UNKNOWN').slice(0, 3).join(', ')
  const lines = [`类型：${label}`, `内容：${prefix}${details.message}`]
  if (code) lines.push(`错误代码：${code}`)
  return {
    type,
    alert: { title: `DSH · ${label}`, body: clipText(lines.join('\n')) },
  }
}

function buildTaskCompleteAlert(sessionTitle = '') {
  const label = ALERT_TYPE_LABELS.taskComplete
  const title = cleanText(sessionTitle) || '未命名会话'
  return {
    type: 'taskComplete',
    alert: {
      title: `DSH · ${label}`,
      body: clipText(`会话：${title}\n类型：${label}\n内容：任务已成功完成，请回到 DSH 查看结果。`),
    },
  }
}

export function createNotifier(ctx, config = {}, { spawnProcess = spawn } = {}) {
  const logger = ctx.logger(LOGGER_NAME)
  const psExecutable = powershellPath()
  const dshExecutable = desktopExecutable()
  const appId = desktopAppId()
  const children = new Map()
  const seenRequestObjects = new WeakSet()
  const networkAlerts = new Map()
  const errorAlerts = new Map()
  const lastAgentError = new Map()
  let disposed = false

  const nowMs = () => Date.now()

  function prune(map, maxAgeMs) {
    const now = nowMs()
    for (const [key, at] of map) {
      if (now - at > maxAgeMs) map.delete(key)
    }
  }

  function claimNetworkAlert(sessionKey) {
    prune(networkAlerts, NETWORK_ALERT_COOLDOWN_MS)
    const now = nowMs()
    const previous = networkAlerts.get(sessionKey)
    if (previous !== undefined && now - previous < NETWORK_ALERT_COOLDOWN_MS) return false
    networkAlerts.set(sessionKey, now)
    return true
  }

  function claimErrorAlert(key) {
    prune(errorAlerts, ERROR_ALERT_DEDUPE_MS)
    const now = nowMs()
    const previous = errorAlerts.get(key)
    if (previous !== undefined && now - previous < ERROR_ALERT_DEDUPE_MS) return false
    errorAlerts.set(key, now)
    return true
  }

  function logWarning(message, error) {
    try {
      const detail = error instanceof Error ? (error.stack || error.message) : String(error ?? '')
      logger.warn(detail ? `${message}: ${detail}` : message)
    } catch {
      // A logging failure must never disturb the task event being observed.
    }
  }

  function removeStopFile(path) {
    if (!path) return
    try {
      unlinkSync(path)
    } catch {
      // It may already have been removed by the helper.
    }
  }

  function stopChild(stopFile) {
    if (!stopFile) return
    try {
      writeFileSync(stopFile, '', 'utf8')
    } catch {
      // The process-liveness check in the helper still ends it.
    }
  }

  function spawnAlert(result, delivery) {
    const alert = result?.alert
    if (disposed || !alert?.body || !delivery) return false
    if (delivery.taskbar !== true && delivery.windowsNotification !== true) return false
    const stopFile = join(tmpdir(), `dsh-attention-${process.pid}-${randomUUID()}.stop`)
    const payload = {
      title: clipText(alert.title || 'DSH 提醒', 120),
      body: clipText(alert.body),
      appId,
      dshExe: dshExecutable,
      parentPid: process.pid,
      stopFile,
      maxLifetimeMinutes: MAX_HELPER_LIFETIME_MINUTES,
      taskbar: delivery.taskbar,
      windowsNotification: delivery.windowsNotification,
    }

    let child
    try {
      child = spawnProcess(psExecutable, [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-WindowStyle',
        'Hidden',
        '-Sta',
        '-File',
        HELPER_PATH,
      ], {
        windowsHide: true,
        stdio: ['pipe', 'ignore', 'ignore'],
        env: process.env,
      })
    } catch (error) {
      logWarning('could not start the Windows attention helper', error)
      return false
    }

    children.set(child, { stopFile, type: result.type, taskbar: delivery.taskbar })
    child.once('error', (error) => {
      children.delete(child)
      removeStopFile(stopFile)
      logWarning('Windows attention helper failed', error)
    })
    child.once('close', () => {
      children.delete(child)
      removeStopFile(stopFile)
    })
    child.stdin.on('error', () => {})
    child.unref()
    child.stdin.end(Buffer.from(JSON.stringify(payload), 'utf8').toString('base64'))
    return true
  }

  function alertIfEnabled(result) {
    if (!result) return false
    const settings = readSettings(config)
    const delivery = deliveryFor(settings, result.type)
    if (!delivery) return false
    return spawnAlert(result, delivery)
  }

  function onUserQuestions(request) {
    try {
      if (request && typeof request === 'object') {
        if (seenRequestObjects.has(request)) return
        seenRequestObjects.add(request)
      }
      alertIfEnabled(buildQuestionAlert(request))
    } catch (error) {
      logWarning('could not observe a user question request', error)
    }
  }

  function onApproval(request) {
    try {
      if (request && typeof request === 'object') {
        if (seenRequestObjects.has(request)) return
        seenRequestObjects.add(request)
      }
      alertIfEnabled(buildApprovalAlert(request))
    } catch (error) {
      logWarning('could not observe an approval request', error)
    }
  }

  function onAgentRequestFinish(payload) {
    try {
      const reason = payload?.reason
      if (reason?.kind !== 'error' && reason?.kind !== 'aborted') return
      const failure = reason.failure
      if (!failure || typeof failure !== 'object') return
      const details = {
        message: cleanText(failure.message) || '模型请求失败。',
        codes: typeof failure.code === 'string' ? [failure.code] : [],
      }
      if (networkKind(details.codes, details.message) === null) return
      const context = [cleanText(payload?.config?.provider), details.codes[0]].filter(Boolean).join(' · ')
      const prefix = context ? `[${context}] ` : ''
      const result = buildErrorAlert(details, prefix)
      const settings = readSettings(config)
      const delivery = deliveryFor(settings, result.type)
      if (!delivery) return
      const sessionKey = String(payload?.agent?.id ?? 'unknown')
      if (!claimNetworkAlert(sessionKey)) return
      spawnAlert(result, delivery)
    } catch (error) {
      logWarning('could not observe a model request finish', error)
    }
  }

  function onAgentError(payload) {
    try {
      const details = extractError(payload?.error)
      const kind = networkKind(details.codes, details.message)
      const result = buildErrorAlert(details)
      const settings = readSettings(config)
      const delivery = deliveryFor(settings, result.type)
      if (!delivery) return
      const sessionKey = String(payload?.agent?.id ?? 'unknown')
      lastAgentError.set(sessionKey, nowMs())
      prune(lastAgentError, FINAL_ERROR_SUPPRESSION_MS * 4)
      if (kind !== null) {
        if (!claimNetworkAlert(sessionKey)) return
      } else if (!claimErrorAlert(`agent:${sessionKey}:${details.message}`)) {
        return
      }
      spawnAlert(result, delivery)
    } catch (error) {
      logWarning('could not observe an agent error', error)
    }
  }

  function onApiSessionError(sessionId, message) {
    try {
      const sessionKey = String(sessionId ?? 'unknown')
      const now = nowMs()
      const fromAgentError = lastAgentError.get(sessionKey)
      if (fromAgentError !== undefined && now - fromAgentError <= FINAL_ERROR_SUPPRESSION_MS) return
      const details = {
        message: cleanText(message) || '任务执行失败，未提供错误详情。',
        codes: [],
      }
      const kind = networkKind(details.codes, details.message)
      const result = buildErrorAlert(details)
      const settings = readSettings(config)
      const delivery = deliveryFor(settings, result.type)
      if (!delivery) return
      if (kind !== null) {
        if (!claimNetworkAlert(sessionKey)) return
      } else if (!claimErrorAlert(`api:${sessionKey}:${details.message}`)) {
        return
      }
      spawnAlert(result, delivery)
    } catch (error) {
      logWarning('could not observe a session error', error)
    }
  }

  function onSessionEvent(session, event) {
    try {
      if (event?.type !== 'turn/end' || event.data?.reason?.kind !== 'completed') return
      const header = session?.header
      if (header?.origin === 'subagent') return
      if (typeof header?.delegationDepth === 'number' && header.delegationDepth > 0) return
      let title = ''
      try {
        title = ctx.get?.('sessionTitle')?.get?.(session)?.title ?? ''
      } catch {
        // The title service is optional; the completion reminder still works without it.
      }
      alertIfEnabled(buildTaskCompleteAlert(title))
    } catch (error) {
      logWarning('could not observe a completed turn', error)
    }
  }

  function onSettingsChanged() {
    const settings = readSettings(config)
    for (const state of children.values()) {
      if (settings[state.type] !== true || (state.taskbar && settings.taskbar !== true)) {
        stopChild(state.stopFile)
      }
    }
  }

  function dispose() {
    disposed = true
    for (const state of children.values()) {
      stopChild(state.stopFile)
    }
    networkAlerts.clear()
    errorAlerts.clear()
    lastAgentError.clear()
  }

  return {
    onUserQuestions,
    onApproval,
    onAgentRequestFinish,
    onAgentError,
    onApiSessionError,
    onSessionEvent,
    onSettingsChanged,
    dispose,
  }
}

/** Host plugin body: observe events and leave their decisions untouched. */
export function apply(ctx, config) {
  if (process.platform !== 'win32') return

  const notifier = createNotifier(ctx, config)
  ctx.effect(() => () => notifier.dispose(), 'dsh-unfocused-alert: pending Windows alerts')
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'dsh-unfocused-alert: custom settings page')
  })
  ctx.on('loader/volatile-update', () => {
    notifier.onSettingsChanged()
  })

  ctx.on('user-questions/request', (request, next) => {
    notifier.onUserQuestions(request)
    return next()
  }, { prepend: true, global: true })

  ctx.on('approval/request', (request, next) => {
    notifier.onApproval(request)
    return next()
  }, { prepend: true, global: true })

  ctx.on('agent/request-finish', (payload, next) => {
    notifier.onAgentRequestFinish(payload)
    return next()
  }, { prepend: true, global: true })

  ctx.on('agent/error', (payload) => {
    notifier.onAgentError(payload)
  }, { prepend: true, global: true })

  ctx.on('api-session/error', (sessionId, message) => {
    notifier.onApiSessionError(sessionId, message)
  }, { prepend: true, global: true })

  ctx.on('session/event', (session, event) => {
    notifier.onSessionEvent(session, event)
  })
}
