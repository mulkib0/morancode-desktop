/** MoRan 포크: 기본 작업 폴더는 <문서>/MoRanCode/default-workspace다(upstream은 deepseek-harness). */
import { describe, expect, it, vi } from 'vitest'
import type { NativeCommandRunner } from '@deepseek-ai/dsh-native-command'
import { defaultWorkspaceDirectory } from '../src/default-directory.ts'

describe('MoRan default workspace directory', () => {
  it.each([
    ['darwin', '/Users/a/문서/\n', '/Users/a/문서/MoRanCode/default-workspace'],
    ['win32', 'D:\\Redirected Documents\r\n', 'D:\\Redirected Documents\\MoRanCode\\default-workspace'],
    ['linux', '/home/a/My Documents\n', '/home/a/My Documents/MoRanCode/default-workspace'],
  ] as const)('names the %s default workspace after the product', async (platform, stdout, path) => {
    const run = vi.fn<NativeCommandRunner>(async () => ({ stdout, stderr: '' }))
    await expect(defaultWorkspaceDirectory(undefined, new AbortController().signal, { platform, run })).resolves.toBe(path)
  })

  it('places it under the configured Documents directory (MORAN_DOCUMENTS_DIR in the layer)', async () => {
    const run = vi.fn<NativeCommandRunner>()
    await expect(defaultWorkspaceDirectory('/isolated/Documents', new AbortController().signal, { platform: 'darwin', run }))
      .resolves.toBe('/isolated/Documents/MoRanCode/default-workspace')
    expect(run).not.toHaveBeenCalled()
  })
})
