/**
 * Account settings section (`settings.section`, id `account`): the place
 * ui-settings-account's section took upstream, whose row the MoRan layer
 * disables because it reads the DeepSeek account. A signed-in run shows who
 * is signed in (role, school, and a student's classroom; for a training-code run, the training's name and the days
 * left), switch-account, and sign-out; a run that started without
 * signing in shows a sign-in prompt. Every action restarts the app through
 * the Desktop shell's own confirmation dialog.
 */
import { Button } from '@deepseek-ai/dsh-client-ui-primitives'
import { accountDisplayName, accountInitial, runAccountAction, trainingDaysLeft } from './account.ts'
import type { MoranAccountSectionProps } from './contract.ts'
import css from './AccountSection.module.css'

/**
 * Render the account section. The plugin registers it only once the sign-in state is known, so any state other than
 * `account` renders as a run without an account.
 * @param props - the sign-in state hook, the Desktop shell's account actions, and the locale seat.
 * @returns the section.
 */
export function AccountSection({ useAccount, accountActions, t }: MoranAccountSectionProps) {
  const state = useAccount(value => value)
  if (state.kind !== 'account') {
    return (
      <section className={css.section} aria-label={t('account.nav')}>
        <div className={css.signedOut}>
          <div className={css.copy}>
            <span className={css.name}>{t('account.signedOut.title')}</span>
            <span className={css.secondary}>{t('account.signedOut.description')}</span>
          </div>
          <Button variant="primary" className={css.action} onClick={() => { runAccountAction(accountActions, 'signIn') }}>
            {t('account.signIn.moran')}
          </Button>
        </div>
      </section>
    )
  }
  const { account } = state
  const role = account.role === 'teacher' ? t('account.role.teacher') : t('account.role.student')
  const affiliation = account.organization === null ? role : t('account.affiliation', { role, organization: account.organization })
  const daysLeft = account.training === undefined ? null : trainingDaysLeft(account.training)
  const secondary = account.training !== undefined
    ? daysLeft === null ? t('account.training') : t('account.training.left', { days: String(daysLeft) })
    : account.classroom === null ? affiliation : t('account.classroom', { affiliation, classroom: account.classroom })
  return (
    <section className={css.section} aria-label={t('account.nav')}>
      <div className={css.identity}>
        <span className={css.avatar} aria-hidden="true">{accountInitial(account)}</span>
        <div className={css.copy}>
          <span className={css.name}>{accountDisplayName(account)}</span>
          <span className={css.secondary}>{secondary}</span>
        </div>
      </div>
      <div className={css.rows}>
        <div className={css.row}>
          <div className={css.copy}>
            <span>{t('account.switch')}</span>
            <span className={css.secondary}>{t('account.switch.description')}</span>
          </div>
          <Button variant="outline" className={css.action} onClick={() => { runAccountAction(accountActions, 'switch') }}>
            {t('account.switch')}
          </Button>
        </div>
        <div className={css.divider} />
        <div className={css.row}>
          <div className={css.copy}>
            <span>{t('account.signOut')}</span>
            <span className={css.secondary}>{t('account.signOut.description')}</span>
          </div>
          <Button variant="outline" className={css.action} onClick={() => { runAccountAction(accountActions, 'signOut') }}>
            {t('account.signOut')}
          </Button>
        </div>
      </div>
    </section>
  )
}
