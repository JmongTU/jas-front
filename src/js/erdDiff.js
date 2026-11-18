/**
 * 두 커밋 비교에서 한쪽 내용(view)에 상대와 달라진 줄을 표시한다
 *   view : 서버가 내려 주는 { fields:[{label, value}], itemsLabel, items:[{key, text}] }
 *   role 'to'   (이후) : 이전에 없던 줄은 added, 내용이 바뀐 줄은 changed
 *   role 'from' (이전) : 이후에 없어진 줄은 removed, 내용이 바뀐 줄은 changed
 *   상대(other)가 없으면(추가 / 삭제된 항목) 표시하지 않는다
 */
export function markView(view, other, role) {
    if (!view) return null;

    const otherFields = new Map((other?.fields ?? []).map((f) => [f.label, f.value]));
    const otherItems = new Map((other?.items ?? []).map((i) => [i.key, i.text]));

    return {
        ...view,
        fields: view.fields.map((f) => ({ ...f, changed: !!other && otherFields.get(f.label) !== f.value })),
        items: view.items.map((i) => ({
            ...i,
            mark: !other ? '' : !otherItems.has(i.key) ? (role === 'to' ? 'added' : 'removed') : otherItems.get(i.key) !== i.text ? 'changed' : '',
        })),
    };
}

// 변경 종류별 색 (ERD 비교 화면)
export const DIFF_COLORS = { ADD: '#3f9b4b', MODIFY: '#e8890c', DELETE: '#d4503c', MOVE: '#9aa08f' };
