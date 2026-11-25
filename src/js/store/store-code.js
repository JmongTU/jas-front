import { store } from '@/js/store/store.js'

// 로그인 시 받은 codeList : [{ codeId, dtlCodeId, dtlCodeNm, dtlCodeDc, sortOrd }]
//   → 메인코드(codeId)별 Select 옵션 [{ value, label }] 로 변환
function toOptions(codeList, codeId) {
    if (!codeId) return [];
    return (codeList || [])
        .filter((item) => item.codeId === codeId)
        .map((item) => ({ value: item.dtlCodeId, label: item.dtlCodeNm }));
}

export default {
    // 컴포넌트 렌더 중에 호출 (store 구독 → 코드가 갱신되면 자동으로 다시 그려진다)
    useOptions: function (codeId) {
        const codeList = store((state) => state.data.codeList);
        return toOptions(codeList, codeId);
    },

    // 렌더 밖에서 한 번만 읽을 때 (이벤트 핸들러, Grid render 등)
    getOptions: function (codeId) {
        return toOptions(store.getState().get('codeList'), codeId);
    },

    // 하위코드 값 → 하위코드명 (없으면 fallback, 그것도 없으면 값 그대로)
    getName: function (codeId, value, fallback) {
        return this.getOptions(codeId).find((option) => option.value === value)?.label ?? fallback ?? value;
    },

    /* ── 화면 기본값과 함께 쓰기 (공통코드가 아직 없어도 화면이 동작하도록) ──
       코드관리에서 바꾼 내용은 코드 저장 뒤(코드관리 화면이 세션 코드를 다시 받음) 다시 그려지는 화면부터 반영된다 */

    // 자유 목록 : 공통코드가 있으면 그 하위코드 전체, 없으면 기본 선택지
    listOptions: function (codeId, fallback = []) {
        const options = this.getOptions(codeId);
        return options.length > 0 ? options : fallback;
    },

    // 고정 값 : 값은 기본 선택지 그대로 (서버 로직이 값에 따라 갈린다), 이름 · 순서만 공통코드에서
    //   공통코드에 없는 값은 기본 이름으로 뒤에 붙인다. 공통코드에만 있는 값은 쓰지 않는다
    fixedOptions: function (codeId, fallback = []) {
        const options = this.getOptions(codeId);
        if (options.length === 0) return fallback;
        const order = new Map(options.map((option, i) => [option.value, i]));
        return fallback
            .map((option, i) => ({
                value: option.value,
                label: options[order.get(option.value)]?.label ?? option.label,
                rank: order.has(option.value) ? order.get(option.value) : options.length + i,
            }))
            .sort((a, b) => a.rank - b.rank)
            .map(({ value, label }) => ({ value, label }));
    },
};
