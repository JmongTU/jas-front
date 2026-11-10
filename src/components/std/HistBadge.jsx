/* 표준 변경 이력 배지 · 선택지 (변경 이력 조회 · 변경 상세 · 처리 이력) */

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

export const CHG_TY_OPTIONS = Object.entries(CHG_TY).map(([value, { label }]) => ({ value, label }));

export const PRCS_OPTIONS = ['APPROVED', 'PARTIAL', 'REJECTED'].map((value) => ({ value, label: PRCS[value].label }));

function Badge({ map, code }) {
    const item = map[code] || { label: code || '-', className: '' };
    return <span className={`std-badge ${item.className}`}>{item.label}</span>;
}

export function ChgTyBadge({ chgTy }) {
    return <Badge map={CHG_TY} code={chgTy}/>;
}

export function PrcsBadge({ sttsCd }) {
    return <Badge map={PRCS} code={sttsCd}/>;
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
