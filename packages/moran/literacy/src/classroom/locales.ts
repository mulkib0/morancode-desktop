/**
 * 반 서비스 실패 코드별 안내 문구(한국어 · 영어). 오류 글(`message`)은 한국어 문구이고, Remote 실패의 `details.copy`에
 * 두 언어를 함께 실어 Client가 화면 언어에 맞춰 고른다. 문구에는 토큰 · 주소 · 서버 원문을 넣지 않는다.
 * @module @morancode/literacy/classroom/locales
 */

import type { ClassroomCopy, ClassroomErrorCode } from './model.ts'

/** 실패 코드 → 문구. 코드를 더하면 여기도 더해야 타입 검사를 통과한다. */
export const CLASSROOM_ERROR_COPY: Readonly<Record<ClassroomErrorCode, ClassroomCopy>> = {
  literacy_disabled: { ko: '반 기능은 아직 쓸 수 없어요.', en: 'Class features aren’t available yet.' },
  invalid_token: { ko: '로그인이 끝났어요. 다시 로그인해 주세요.', en: 'Your sign-in expired. Sign in again.' },
  invalid_request: { ko: '요청 내용이 올바르지 않아요.', en: 'The request isn’t valid.' },
  role_forbidden: { ko: '이 계정 역할로는 할 수 없는 일이에요.', en: 'Your account role can’t do this.' },
  classroom_inactive: { ko: '반이 지금 쉬고 있어요. 선생님께 문의해 주세요.', en: 'Your class is inactive. Ask your teacher.' },
  classroom_forbidden: { ko: '맡은 반이 아니에요.', en: 'This isn’t one of your classes.' },
  not_found: { ko: '찾을 수 없어요.', en: 'Not found.' },
  code_not_found: { ko: '수업 코드를 찾을 수 없어요.', en: 'Lesson code not found.' },
  file_type_blocked: { ko: '수업에 넣을 수 없는 파일 형식이에요.', en: 'This file type can’t go in a lesson.' },
  invalid_path: { ko: '파일 이름이나 경로를 쓸 수 없어요.', en: 'This file name or path can’t be used.' },
  lesson_manifest_missing: { ko: '수업 폴더에 lesson.yml이 없어요.', en: 'The lesson folder has no lesson.yml.' },
  too_large: { ko: '파일이 너무 커요.', en: 'The file is too large.' },
  too_many_files: { ko: '파일이 너무 많아요.', en: 'There are too many files.' },
  upload_missing: { ko: '올리지 못한 자료가 있어요. 다시 올려 주세요.', en: 'Some materials didn’t upload. Try again.' },
  integrity: { ko: '올린 자료가 손상됐어요. 다시 올려 주세요.', en: 'An uploaded material was damaged. Try again.' },
  version_expired: { ko: '올리기 시간이 지났어요. 다시 올려 주세요.', en: 'The upload expired. Try again.' },
  version_not_ready: { ko: '아직 확정되지 않은 버전이에요.', en: 'This version isn’t finished yet.' },
  lesson_locked: { ko: '아직 열리지 않은 수업이에요.', en: 'This lesson isn’t open yet.' },
  lesson_not_added: { ko: '먼저 수업을 추가해 주세요.', en: 'Add the lesson first.' },
  deployment_closed: { ko: '닫힌 수업이에요.', en: 'This lesson is closed.' },
  watch_scope: { ko: '이 수업은 대화를 선생님에게 보여 주지 않아요.', en: 'This lesson doesn’t share conversations with teachers.' },
  submission_reviewed: { ko: '선생님이 이미 피드백을 돌려준 제출이에요.', en: 'Your teacher already reviewed this submission.' },
  remix_forbidden: { ko: '고쳐 쓰기를 허용하지 않은 수업이에요.', en: 'This lesson doesn’t allow remixing.' },
  rate_limited: { ko: '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.', en: 'Too many tries. Wait a moment and try again.' },
  server_error: { ko: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.', en: 'Something went wrong on the server. Try again later.' },
  backend_unavailable: { ko: '자료 저장소에 닿지 못했어요. 잠시 뒤에 다시 해 주세요.', en: 'File storage is unavailable. Try again later.' },
  classroom_unavailable: { ko: '반 기능을 켜지 않은 실행이에요.', en: 'Class features aren’t turned on in this app.' },
  signed_out: { ko: 'moran.school에 로그인해야 해요.', en: 'Sign in to moran.school first.' },
  account_changed: { ko: '다른 계정으로 로그인이 바뀌었어요. 앱을 다시 시작해 주세요.', en: 'You signed in with another account. Restart the app.' },
  origin_mismatch: { ko: '로그인한 서버와 반 서버가 달라요.', en: 'The class server doesn’t match your sign-in server.' },
  network: { ko: '서버에 닿지 못했어요. 인터넷 연결을 확인해 주세요.', en: 'Couldn’t reach the server. Check your connection.' },
  invalid_response: { ko: '서버 응답을 읽지 못했어요.', en: 'The server response couldn’t be read.' },
  transfer_failed: { ko: '자료를 주고받지 못했어요. 다시 해 주세요.', en: 'Couldn’t transfer materials. Try again.' },
  download_integrity: { ko: '내려받은 자료가 신고된 내용과 달라요.', en: 'A downloaded material doesn’t match its record.' },
}
