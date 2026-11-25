import storeCode from "@/js/store/store-code.js";

/* 표준사전 상태 배지 : 사용(초록) · 승인대기/검증필요(주황) · 폐기예정(빨강)
   이름 · 순서는 공통코드 STD_STTS (값은 서버가 검사하므로 고정, 색은 화면이 정한다) */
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

const STTS_DEFAULT = Object.entries(STTS).map(([value, { label }]) => ({ value, label }));

/* 상태 선택지 (렌더할 때 불러 공통코드 이름을 쓴다) */
export function sttsOptions() {
    return storeCode.fixedOptions('STD_STTS', STTS_DEFAULT);
}

export default function StdBadge({ sttsCd }) {
    const stts = STTS[sttsCd];
    const label = stts ? storeCode.getName('STD_STTS', sttsCd, stts.label) : (sttsCd || '-');
    return <span className={`std-badge ${stts?.className ?? ''}`}>{label}</span>;
}
