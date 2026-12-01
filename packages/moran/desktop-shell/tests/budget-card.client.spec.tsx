// @vitest-environment jsdom
/** 예산 소진 카드: 게이트웨이 402(`QUOTA`) 알림만 맡고, 시트의 카드 문구를 그리며, 확인으로 알림을 내린다. */
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { QuotaNoticeOwnerProps } from '@deepseek-ai/dsh-client-ui-chat/client'
import { apply, inject } from '../src/client/index.ts'
import { BudgetCard } from '../src/client/BudgetCard.tsx'
import type { MoranBudgetCardProps } from '../src/client/contract.ts'
import { en, ko, type MoranShellKey } from '../src/client/locales.ts'

function QuotaStub({ renderSlot }: PropsRenderSlots<'shell.quota-notice'>): null {
  void renderSlot
  return null
}

const owners = new Set<Fiber>()
afterEach(async () => {
  cleanup()
  try {
    for (const owner of owners) await owner.dispose()
  } finally {
    owners.clear()
  }
})

async function registeredEntry() {
  const root = new Context()
  let ctx: Context | undefined
  const owner = root.plugin((owned: Context) => { ctx = owned })
  owners.add(owner)
  await owner.await()
  if (ctx === undefined) throw new Error('the budget card fixture owner did not activate')
  await ctx.plugin(SlotRegistry).await()
  ctx.provide('shortcuts', { catalog: createSnapshotStore([]) } as never)
  ctx.provide('layout', { toggleSidebar: vi.fn(), selectPanel: vi.fn() })
  ctx.provide('uiWorkspace', { startSession: vi.fn() } as never)
  ctx.provide('connection', { state: createSnapshotStore('connected'), reconnect: vi.fn() } as never)
  ctx.provide('uiSession', { provide: () => () => {} } as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({ name: 'root', children: { 'shell.quota-notice': { kind: 'chain', scope: 'root' } } }, QuotaStub)
  const fiber = ctx.plugin({ inject: [...inject], apply })
  await fiber.await()
  return { ctx, slots, fiber, entry: slots.entries('shell.quota-notice').find(entry => entry.component === BudgetCard) }
}

function notice(code: QuotaNoticeOwnerProps['code']): QuotaNoticeOwnerProps {
  return { code, message: '요청 한도를 모두 사용했어요', dismiss: vi.fn(), keepOpen: vi.fn(() => () => {}) }
}

function renderCard(matched: QuotaNoticeOwnerProps, dict: Record<MoranShellKey, string> = ko) {
  const t = (key: MoranShellKey) => dict[key]
  render(<BudgetCard {...({ matched, t } as never as MoranBudgetCardProps)} />)
}

describe('budget exhausted card', () => {
  it('claims the gateway quota notice and declines account balance notices', async () => {
    const { entry } = await registeredEntry()
    expect(entry).toBeDefined()
    const select = entry!.select as (owner: QuotaNoticeOwnerProps) => QuotaNoticeOwnerProps | null
    const quota = notice('QUOTA')
    expect(select(quota)).toBe(quota)
    expect(select(notice('ACCOUNT_QUOTA'))).toBeNull()
  })

  it('withdraws its claim when the shell fiber is disposed', async () => {
    const { slots, fiber } = await registeredEntry()
    expect(slots.entries('shell.quota-notice').some(entry => entry.component === BudgetCard)).toBe(true)
    await fiber.dispose()
    expect(slots.entries('shell.quota-notice').some(entry => entry.component === BudgetCard)).toBe(false)
  })

  it('shows the badge, title, body, and one confirm button from the copy canon', () => {
    renderCard(notice('QUOTA'))
    const dialog = screen.getByRole('dialog', { name: '사용할 수 있는 예산이 없어요' })
    expect(dialog.textContent).toContain('예산 소진')
    expect(screen.getByRole('heading', { name: '사용할 수 있는 예산이 없어요' })).toBeTruthy()
    expect(dialog.textContent).toContain('지금 사용할 수 있는 예산이 없어 새 작업을 시작할 수 없어요. 자세한 내용은 MoRan에서 확인하세요.')
    expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual(['확인'])
  })

  it('takes the notice down on confirm and on Escape', () => {
    const confirmed = notice('QUOTA')
    renderCard(confirmed, en)
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(confirmed.dismiss).toHaveBeenCalledTimes(1)
    cleanup()
    const escaped = notice('QUOTA')
    renderCard(escaped)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(escaped.dismiss).toHaveBeenCalledTimes(1)
  })
})
