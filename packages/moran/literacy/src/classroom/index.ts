/**
 * AI 리터러시 반 서비스의 Service Definition과 그 규칙. 제공자 패키지와 Host 소비자는 `@morancode/literacy`에서 이 이름들을 가져온다.
 * @module @morancode/literacy/classroom
 */

export { CLASSROOM_SERVER_ERROR_CODES, classroomErrorOf, LiteracyClassroomError } from './errors.ts'
export type { ClassroomErrorOptions } from './errors.ts'
export type { ClassroomClientErrorCode, ClassroomCopy, ClassroomErrorCode, ClassroomServerErrorCode } from './model.ts'
export {
  BLOB_CONTENT_TYPES,
  checkVersionFiles,
  CONTRACT_LIMITS,
  extensionOf,
  LESSON_MANIFEST,
  lessonFileKind,
  measureBytes,
  normalizeLessonPath,
  TEXT_EXTENSIONS,
} from './files.ts'
export type { MeasuredVersionFile } from './files.ts'
export { lessonFolderPath, readVersionFolder, writeVersionFolder } from './folders.ts'
export { CLASSROOM_ERROR_COPY } from './locales.ts'
export { LiteracyClassroomRemote } from './remote.ts'
export type { ClassroomRemoteRoots } from './remote.ts'
export {
  compareCursor,
  compareVersionLabels,
  controlReaches,
  foldClassState,
  foldControlState,
  generateLessonCode,
  LESSON_CODE_ALPHABET,
  nextSeoulMidnight,
  nextVersionLabel,
  normalizeLessonCode,
  pollClassroom,
  watchAccepts,
} from './rules.ts'
export type { TeacherControlAudience } from './rules.ts'
export { LiteracyClassroom, readClassroomAvailability, requireClassroom } from './service.ts'
export { classControlActionSchema } from '../runtime/schema.ts'
