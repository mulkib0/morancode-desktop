/**
 * 제품 문서 스킬 교체: 실제 Loader로 skill-filesystem 행을 띄워 무엇이 카탈로그에 오르는지, 스킬 글이 무엇을 담는지 본다.
 * 전체 desktop 구성의 확인은 `.review`의 실행 기록에 있다.
 */
import { Context } from '@deepseek-ai/cordis'
import SkillRegistry, { renderSkillContent } from '@deepseek-ai/dsh-skill'
import * as SkillFileSystem from '@deepseek-ai/dsh-skill-filesystem'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, onTestFinished } from 'vitest'
import { applyDocSkill } from '../src/doc-skill.ts'

const UPSTREAM_SKILLS = fileURLToPath(new URL('../../../preset/agent-preset/skills', import.meta.url))
const OWN_SKILL = fileURLToPath(new URL('../skills/morancode-doc/SKILL.md', import.meta.url))
/** tool-result-pruner의 프리셋 설정값. 이보다 길면 스킬 글의 가운데가 잘린다. */
const PRUNER_THRESHOLD_CHARS = 8192

async function mount(dirs: string[], doc = true) {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(SkillRegistry)
  const plugin = doc ? ctx.plugin({ name: 'doc-skill', apply: applyDocSkill }) : undefined
  await plugin
  const files = ctx.plugin(SkillFileSystem, { includeDefaultRoots: false, watch: false, customSkillDirs: dirs })
  await files
  return { ctx, plugin, files }
}

const names = async (ctx: Context): Promise<string[]> => (await ctx.skills.list()).map(skill => skill.name)

describe('제품 문서 스킬', () => {
  it('upstream 스킬 폴더 자리에 morancode-doc이 실린다', async () => {
    const { ctx } = await mount([UPSTREAM_SKILLS])
    const listed = await ctx.skills.list()
    expect(listed.map(skill => skill.name)).toEqual(['morancode-doc'])
    // '/' 메뉴와 모델 카탈로그에 둘 다 보인다(dsh-doc과 같다).
    expect(listed[0]?.invocation).toEqual({ modelInvocable: true, userInvocable: true })
    expect((await ctx.skills.get('morancode-doc'))?.content).toContain('# MoRanCode documentation')
  })

  it('이 플러그인이 없으면 dsh-doc이 그대로 실린다', async () => {
    const { ctx } = await mount([UPSTREAM_SKILLS], false)
    expect(await names(ctx)).toEqual(['dsh-doc'])
  })

  it('다른 스킬 폴더와, customSkillDirs가 없는 설정은 건드리지 않는다', async () => {
    const root = mkdtempSync(join(tmpdir(), 'doc-skill-'))
    onTestFinished(() => { rmSync(root, { recursive: true, force: true }) })
    const other = join(root, 'skills')
    mkdirSync(join(other, 'my-skill'), { recursive: true })
    writeFileSync(join(other, 'my-skill', 'SKILL.md'), '---\nname: my-skill\ndescription: Mine.\n---\n\nBody.\n')
    const packaged = join(root, 'packaged')
    mkdirSync(join(packaged, 'skills', 'other-skill'), { recursive: true })
    writeFileSync(join(packaged, 'package.json'), '{"name":"someone-else"}')
    writeFileSync(join(packaged, 'skills', 'other-skill', 'SKILL.md'), '---\nname: other-skill\ndescription: Other.\n---\n\nBody.\n')
    const { ctx } = await mount([other, join(packaged, 'skills'), join(other, 'my-skill'), UPSTREAM_SKILLS])
    expect(await names(ctx)).toEqual(['morancode-doc', 'my-skill', 'other-skill'])
  })

  it('스킬 폴더가 없거나 upstream 폴더가 없는 설정은 같은 객체로 지나간다', async () => {
    const { ctx } = await mount([])
    for (const config of [{ other: 1 }, { customSkillDirs: ['relative'] }, { customSkillDirs: 'not-a-list' }]) {
      const seen: unknown[] = []
      await ctx.plugin({ name: 'probe', apply: (_ctx: Context, value: unknown) => { seen.push(value) } }, config)
      expect(seen[0]).toBe(config)
    }
  })

  it('플러그인이 내려가면 다시 띄운 행에 dsh-doc이 돌아오고 서비스도 없어진다', async () => {
    const { ctx, plugin, files } = await mount([UPSTREAM_SKILLS])
    expect(await names(ctx)).toEqual(['morancode-doc'])
    expect(ctx.get('moranDocSkill')).toBeDefined()
    await plugin?.dispose()
    expect(ctx.get('moranDocSkill')).toBeUndefined()
    await files.dispose()
    await ctx.plugin(SkillFileSystem, { includeDefaultRoots: false, watch: false, customSkillDirs: [UPSTREAM_SKILLS] })
    expect(await names(ctx)).toEqual(['dsh-doc'])
  })

  it('두 프리셋이 이 플러그인을 기다린다', () => {
    const patch = readFileSync(new URL('../../desktop-models/moran.patch.yml', import.meta.url), 'utf8')
    expect([...patch.matchAll(/^- id: (\S+)\n {2}inject: \[moranDocSkill\]$/gm)].map(match => match[1])).toEqual(['preset-standard', 'preset-cordis'])
  })

  it('머리말에 upstream 이름이 없고, 본문은 잘리지 않는 길이이며, 가리키는 참조 파일이 실제로 있다', () => {
    const text = readFileSync(OWN_SKILL, 'utf8')
    const end = text.indexOf('\n---\n', 4)
    expect(text.slice(0, end)).not.toMatch(/DeepSeek|DSH|Harness|dsh/i)
    const body = text.slice(end + 5)
    expect(renderSkillContent({ name: 'morancode-doc', provider: 'filesystem', resourceBase: { kind: 'directory', path: 'x'.repeat(260) }, content: body }).length)
      .toBeLessThan(PRUNER_THRESHOLD_CHARS)
    const references = new Set(readdirSync(join(UPSTREAM_SKILLS, 'dsh-doc/references')))
    const named = [...body.matchAll(/`([a-z-]+\.md)`/g)].map(match => match[1])
    expect(named.length).toBeGreaterThan(10)
    expect(named.filter(file => file !== undefined && !references.has(file))).toEqual([])
  })
})
