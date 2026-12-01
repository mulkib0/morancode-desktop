/**
 * 예산 소진 카드(리브랜딩 시트 '예산 소진 카드', 문구 정본 `budget`). 게이트웨이가 402를 주어
 * `@morancode/desktop-models`가 `QUOTA`로 실패를 알리면 ui-chat이 앱 전체 알림 하나를 `shell.quota-notice`에 내놓고,
 * 이 카드가 기본 토스트 대신 그것을 맡는다. 금액·다시 되는 때는 그리지 않는다(시트의 카드에 그런 칸이 없다).
 */
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { MoranBudgetCardProps } from './contract.ts'
import { ShellIcon } from './icons.tsx'
import css from './BudgetCard.module.css'

/**
 * 카드 하나를 가운데에 띄운다. 확인·Escape·바깥 누르기가 알림을 내린다.
 * @param props - 맡은 알림(내리기)과 로케일 자리.
 * @returns 열린 카드.
 */
export function BudgetCard({ matched, t }: MoranBudgetCardProps) {
  const { dismiss } = matched
  return (
    <Modal open headless title={t('budget.title')} onClose={dismiss} className={css.card as string}>
      <span className={css.badge}>
        <ShellIcon name="x" size={12} />
        {t('budget.badge')}
      </span>
      <h2 className={css.title}>{t('budget.title')}</h2>
      <p className={css.body}>{t('budget.body')}</p>
      <div className={css.actions}>
        <button type="button" className={css.confirm} data-modal-autofocus onClick={() => { dismiss() }}>
          {t('budget.confirm')}
        </button>
      </div>
    </Modal>
  )
}
