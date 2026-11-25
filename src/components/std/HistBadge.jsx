import storeCode from "@/js/store/store-code.js";

/* 표준 변경 이력 배지 · 선택지 (변경 이력 조회 · 변경 상세 · 처리 이력)
   이름 · 순서는 공통코드 STD_CHG_TY · STD_PRCS_STTS (값은 서버 로직이 정하므로 고정, 색은 화면이 정한다) */

/* 변경 유형 : 서버(StdHistDao.xml)가 구분 · 상태 · 직전 차수와 비교해 정한다 */
const CHG_TY = {
    NEW: { label: '신규', className: 'use' },
    RENAME: { label: '명칭 변경', className: 'pending' },
    ATTR: { label: '속성 변경', className: 'info' },
    MERGE: { label: '통합', className: 'merge' },
    DISUSE: { label: '폐기', className: 'deprecated' },
};

/* 신청 · 신청 항목의 처리 결과 */
const PRCS = {
    APPROVED: { label: '승인', className: 'use' },
    PARTIAL: { label: '부분승인', className: 'pending' },
    REJECTED: { label: '반려', className: 'deprecated' },
    REUSE: { label: '기존 재사용', className: 'info' },
    WAIT: { label: '대기', className: 'pending' },
    DRAFT: { label: '초안', className: '' },
    CANCEL: { label: '취소', className: '' },
};

export const STD_SE_OPTIONS = [
    { value: 'WORD', label: '표준단어' },
    { value: 'TERM', label: '표준용어' },
    { value: 'DOMAIN', label: '도메인' },
];

const CHG_TY_DEFAULT = Object.entries(CHG_TY).map(([value, { label }]) => ({ value, label }));
const PRCS_DEFAULT = ['APPROVED', 'PARTIAL', 'REJECTED'].map((value) => ({ value, label: PRCS[value].label }));

/* 선택지 (렌더할 때 불러 공통코드 이름을 쓴다) */
export function chgTyOptions() {
    return storeCode.fixedOptions('STD_CHG_TY', CHG_TY_DEFAULT);
}

/* 처리 이력 검색은 끝난 신청(승인 · 부분승인 · 반려)만 */
export function prcsOptions() {
    return storeCode.fixedOptions('STD_PRCS_STTS', PRCS_DEFAULT);
}

function Badge({ map, codeId, code }) {
    const item = map[code];
    const label = item ? storeCode.getName(codeId, code, item.label) : (code || '-');
    return <span className={`std-badge ${item?.className ?? ''}`}>{label}</span>;
}

export function ChgTyBadge({ chgTy }) {
    return <Badge map={CHG_TY} codeId="STD_CHG_TY" code={chgTy}/>;
}

export function PrcsBadge({ sttsCd }) {
    return <Badge map={PRCS} codeId="STD_PRCS_STTS" code={sttsCd}/>;
}

/* 'YYYY-MM-DD' (기간 검색 기본값) */
export function dateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/* 기본 기간 : 오늘부터 months 개월 전 ~ 오늘 */
export function defaultPeriod(months) {
    const to = new Date();
    const from = new Date(to);
    from.setMonth(from.getMonth() - months);
    return { fromDt: dateStr(from), toDt: dateStr(to) };
}
