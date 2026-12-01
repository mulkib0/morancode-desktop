/** 패키징이 Host처럼 따로 pack하는 MoRan 패키지(`packages/moran/*`)를 찾는다. */

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** MoRan 패키지를 두는 저장소 상대 폴더. */
export const MORAN_PACKAGES_DIRECTORY = 'packages/moran'

/** pack할 MoRan 패키지 하나. */
export interface MoranPackage {
  /** 저장소 루트에서 본 패키지 폴더(`packages/moran/<폴더>`). */
  readonly directory: string
  /** `package.json`의 `name`. */
  readonly name: string
}

/**
 * `packages/moran/` 바로 아래에서 `package.json`이 있는 폴더를 모두 찾는다.
 *
 * MoRan 패키지는 `private: true`라 dsh 릴리스 계열 pack에 들어가지 않는다. 패키징은 이 목록을
 * Host처럼 하나씩 pack해 dsh 묶음 폴더에 넣고, 묶음 선택은 dsh와 Host의 의존 그래프를 따라 필요한 것만 고른다.
 * private이 아닌 패키지는 릴리스 계열과 겹치므로 실패로 알린다.
 * @param repositoryRoot - 저장소 루트.
 * @returns 폴더 이름 순으로 정렬한 패키지. 폴더가 없으면 빈 배열.
 */
export function moranPackages(repositoryRoot: string): MoranPackage[] {
  const root = join(repositoryRoot, MORAN_PACKAGES_DIRECTORY)
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(root, entry.name, 'package.json')))
    .map(entry => entry.name)
    .sort()
    .map((folder) => {
      const directory = `${MORAN_PACKAGES_DIRECTORY}/${folder}`
      const manifest = JSON.parse(readFileSync(join(repositoryRoot, directory, 'package.json'), 'utf8')) as {
        name?: unknown
        private?: unknown
      }
      if (typeof manifest.name !== 'string' || manifest.name === '') {
        throw new Error(`desktop package: ${directory}/package.json has no name`)
      }
      if (manifest.private !== true) {
        throw new Error(`desktop package: ${manifest.name} must be private; MoRan packages are packed outside the dsh release family`)
      }
      return { directory, name: manifest.name }
    })
}
