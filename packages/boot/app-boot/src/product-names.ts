/**
 * Names shown in terminal diagnostics and package-operation logs. A packaged application that ships this
 * runtime under its own command sets `DSH_COMMAND_NAME` and `DSH_PRODUCT_NAME` for the process; without
 * them every message keeps the dsh wording. Package names, manifest keys, and environment names are not display names.
 */

type Environment = Readonly<Record<string, string | undefined>>

/**
 * Name of the terminal command, used as the diagnostic prefix and in suggested commands.
 * @param env - Environment that may carry `DSH_COMMAND_NAME`.
 * @returns The configured command name, or `dsh`.
 */
export function commandName(env: Environment = process.env): string {
  return env.DSH_COMMAND_NAME || 'dsh'
}

/**
 * Name of the application in a sentence.
 * @param upstream - Wording used when no product name is configured.
 * @param env - Environment that may carry `DSH_PRODUCT_NAME`.
 * @returns The configured product name, or `upstream`.
 */
export function productName(upstream: string, env: Environment = process.env): string {
  return env.DSH_PRODUCT_NAME || upstream
}

/**
 * Command that manages one profile's plugins, as suggested in diagnostics. A renamed product manages only
 * its own profile and accepts no profile option.
 * @param profile - Profile whose plugins the command manages.
 * @param env - Environment that may carry `DSH_COMMAND_NAME`.
 * @returns `<command> plugin` for a renamed command, otherwise `dsh plugin --profile <profile>`.
 */
export function pluginCommand(profile: string, env: Environment = process.env): string {
  return env.DSH_COMMAND_NAME ? `${env.DSH_COMMAND_NAME} plugin` : `dsh plugin --profile ${profile}`
}

/**
 * Name of the runtime before a runtime version. A renamed product adds `runtime` because its own version differs.
 * @param upstream - Wording used when no product name is configured.
 * @param env - Environment that may carry `DSH_PRODUCT_NAME`.
 * @returns `<product> runtime`, or `upstream`.
 */
export function runtimeName(upstream: string, env: Environment = process.env): string {
  return env.DSH_PRODUCT_NAME ? `${env.DSH_PRODUCT_NAME} runtime` : upstream
}

/**
 * Option that names the runtime version in version-exemption commands; both spellings are accepted.
 * @param env - Environment that may carry `DSH_PRODUCT_NAME`.
 * @returns `--runtime-version` for a renamed product, otherwise `--dsh-version`.
 */
export function runtimeVersionOption(env: Environment = process.env): string {
  return env.DSH_PRODUCT_NAME ? '--runtime-version' : '--dsh-version'
}
