/* 표준사전 상태 배지 : 사용(초록) · 승인대기/검증필요(주황) · 폐기예정(빨강) */
const STTS = {
    USE: { label: '사용', className: 'use' },
    PENDING: { label: '승인대기', className: 'pending' },
    VERIFY: { label: '검증필요', className: 'pending' },
    DEPRECATED: { label: '폐기예정', className: 'deprecated' },
};

/* 표준 출처 : 자체 표준 + 원천 사전 4종 (HOWS_D403_001 적용 우선순위 순) */
export const SRC_OPTIONS = [
    { value: 'JAS', label: '자체 표준' },
    { value: 'MCEE', label: '기후부 (1순위)' },
    { value: 'KECO', label: '환경공단 (2순위)' },
    { value: 'MOIS', label: '행정안전부 (3순위)' },
    { value: 'HWIS2', label: '2차 (4순위)' },
];

export const STTS_OPTIONS = Object.entries(STTS).map(([value, { label }]) => ({ value, label }));

export default function StdBadge({ sttsCd }) {
    const stts = STTS[sttsCd] || { label: sttsCd || '-', className: '' };
    return <span className={`std-badge ${stts.className}`}>{stts.label}</span>;
}
