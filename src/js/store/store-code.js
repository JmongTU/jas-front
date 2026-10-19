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

    // 하위코드 값 → 하위코드명 (없으면 값 그대로)
    getName: function (codeId, value) {
        return this.getOptions(codeId).find((option) => option.value === value)?.label ?? value;
    },
};
