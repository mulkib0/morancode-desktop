/** Tests for the session sandbox ceiling: its fold, idempotent write path, clamp, and escalation refusal. */

import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SESSION_FORMAT_VERSION, Session, SessionId } from '@deepseek-ai/dsh-session'
import { SandboxCeilingError } from '@deepseek-ai/dsh-sandbox'
import SandboxPolicyService, { setSandboxMode } from '@deepseek-ai/dsh-sandbox-policy'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'

async function mounted(mode: 'read-only' | 'workspace-write' | 'danger-full-access' = 'workspace-write') {
  const ctx = new Context()
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SandboxPolicyService, { mode, workspaceRoot: '/ws' })
  return ctx
}

function session(id: string): Session {
  const sessionId = SessionId(id)
  return Session.create(sessionId, undefined, { version: SESSION_FORMAT_VERSION, id: sessionId, createdAt: 0, isSeeded: false })
}

const eventsOf = (s: Session) => s.snapshotEvents()
const typesOf = (s: Session) => eventsOf(s).map(event => event.type)

describe('sandbox ceiling', () => {
  it('records only changes and lifts with null', async () => {
    const ctx = await mounted('read-only')
    const s = session('ceiling-idempotent')
    expect(ctx.sandboxPolicy.ceilingOf(s)).toBeUndefined()
    ctx.sandboxPolicy.setCeiling(s, null)
    expect(typesOf(s)).toEqual([])
    ctx.sandboxPolicy.setCeiling(s, 'workspace-write')
    ctx.sandboxPolicy.setCeiling(s, 'workspace-write')
    expect(typesOf(s)).toEqual(['sandbox/ceiling'])
    expect(ctx.sandboxPolicy.ceilingOf(s)).toBe('workspace-write')
    ctx.sandboxPolicy.setCeiling(s, null)
    expect(ctx.sandboxPolicy.ceilingOf(s)).toBeUndefined()
    expect(typesOf(s)).toEqual(['sandbox/ceiling', 'sandbox/ceiling'])
  })

  it('narrows a wider standing mode in the log when the ceiling is set', async () => {
    const ctx = await mounted('danger-full-access')
    const s = session('ceiling-clamps-default')
    ctx.sandboxPolicy.setCeiling(s, 'read-only')
    expect(typesOf(s)).toEqual(['sandbox/ceiling', 'sandbox/mode'])
    expect(ctx.sandboxPolicy.overrideOf(s)).toBe('read-only')

    const narrower = session('ceiling-keeps-narrower')
    setSandboxMode(narrower, 'read-only')
    ctx.sandboxPolicy.setCeiling(narrower, 'workspace-write')
    expect(typesOf(narrower)).toEqual(['sandbox/mode', 'sandbox/ceiling'])
  })

  it('clamps a later wider override at resolution and rejects a wider explicit mode', async () => {
    const ctx = await mounted('read-only')
    const s = session('ceiling-resolve')
    ctx.sandboxPolicy.setCeiling(s, 'workspace-write')
    setSandboxMode(s, 'danger-full-access')
    expect(ctx.sandboxPolicy.resolve({ session: s }).mode).toBe('workspace-write')
    expect(ctx.sandboxPolicy.resolve({ session: s, mode: 'workspace-write' }).mode).toBe('workspace-write')
    const error = (() => {
      try { ctx.sandboxPolicy.resolve({ session: s, mode: 'danger-full-access' }) } catch (caught) { return caught }
      return undefined
    })()
    expect(error).toBeInstanceOf(SandboxCeilingError)
    expect(error).toMatchObject({ code: 'SANDBOX_CEILING_EXCEEDED', mode: 'danger-full-access', ceiling: 'workspace-write' })
    // Agentless calls and other sessions carry no ceiling.
    expect(ctx.sandboxPolicy.resolve({ mode: 'danger-full-access' }).mode).toBe('danger-full-access')
    expect(ctx.sandboxPolicy.resolve({ session: session('other'), mode: 'danger-full-access' }).mode).toBe('danger-full-access')
  })

  it('replays the ceiling from the log', async () => {
    const ctx = await mounted('danger-full-access')
    const s = session('ceiling-replay')
    ctx.sandboxPolicy.setCeiling(s, 'read-only')
    const replayed = Session.create(SessionId('ceiling-replayed'), eventsOf(s))
    expect(ctx.sandboxPolicy.ceilingOf(replayed)).toBe('read-only')
    expect(ctx.sandboxPolicy.resolve({ session: replayed }).mode).toBe('read-only')
  })
})
