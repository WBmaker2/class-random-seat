export type UpdateHistoryEntry = {
  date: string;
  version: string;
  ko: string;
  en: string;
};

// Contract: append a short, dated entry and update latestImprovedAt for every future app change.
export const UPDATE_HISTORY = {
  developedAt: "2026-03-17",
  latestImprovedAt: "2026-09-03",
  entries: [
    {
      date: "2026-03-17",
      version: "v1.0.0",
      ko: "초기 공개: 학급별 자리표, 랜덤 뽑기, 수업 타이머를 제공합니다.",
      en: "Initial release: class seat plans, random picker, and classroom timer.",
    },
    {
      date: "2026-07-11",
      version: "v1.0.8",
      ko: "운영 안정화: 입력 검증과 기본 접근성, 배포 안전장치를 보강했습니다.",
      en: "Production hardening: strengthened validation, baseline accessibility, and release safety.",
    },
    {
      date: "2026-07-11",
      version: "v1.0.8",
      ko: "저장 개선: 브라우저 저장 복원력과 이식 가능한 백업 형식을 추가했습니다.",
      en: "Persistence: improved browser-storage resilience and portable backups.",
    },
    {
      date: "2026-07-11",
      version: "v1.0.8",
      ko: "데이터 수명주기: 삭제 익명화, 복구 스냅샷, 클라우드 백업 검증을 강화했습니다.",
      en: "Data lifecycle: added deletion anonymization, recovery snapshots, and cloud-backup validation.",
    },
    {
      date: "2026-07-12",
      version: "v1.0.8",
      ko: "수업 타이머: 정확한 시간 계산과 설정 저장을 개선했습니다.",
      en: "Timer: improved accurate timing and persisted timer settings.",
    },
    {
      date: "2026-07-12",
      version: "v1.0.8",
      ko: "반응형 좌석판: 모바일 터치, 키보드 탐색, 좌석 가독성을 보완했습니다.",
      en: "Responsive seat board: improved mobile touch, keyboard navigation, and seat readability.",
    },
    {
      date: "2026-07-12",
      version: "v1.0.8",
      ko: "관리 워크스페이스 재설계: 안전한 데이터 작업, 백업, 학생 일괄 등록을 정리했습니다.",
      en: "Management workspace redesign: organized safe data actions, backups, and bulk student import.",
    },
    {
      date: "2026-07-12",
      version: "v1.1.0",
      ko: "1.1.0 공개: 데이터 복구, 수업 도구, 반응형 관리, 검증 절차를 정리했습니다.",
      en: "1.1.0 release: finalized data recovery, classroom tools, responsive management, and verification.",
    },
    {
      date: "2026-07-12",
      version: "v1.1.0",
      ko: "통합 하드닝: 실제 레거시 백업 이전, 삭제·복구 개인정보 보호, 엄격한 ISO 날짜 검증, StrictMode 인증 가드와 worktree 안전 검증을 보강했습니다.",
      en: "Integration hardening: added real legacy backup migration, deletion/recovery privacy, strict ISO date validation, StrictMode-safe auth, and worktree-safe verification.",
    },
    {
      date: "2026-09-03",
      version: "v1.1.0",
      ko: "랜덤 뽑기 개선: 사이클이 바뀌어도 직전과 같은 학생 순서가 연속하지 않도록 보강했습니다.",
      en: "Random picker: prevented the exact student order from repeating across consecutive draws and cycles.",
    },
    {
      date: "2026-09-03",
      version: "v1.1.0",
      ko: "자리 교체 개선: 학생 이름 카드와 빈자리 카드를 선택해 서로 자리를 바꿀 수 있도록 수정했습니다.",
      en: "Seat swapping: made empty seat cards selectable so named and empty seats can be swapped.",
    },
  ] satisfies UpdateHistoryEntry[],
} as const;
