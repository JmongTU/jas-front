import { useEffect, useState, useImperativeHandle } from "react";
import apiCall from "@/js/api-call.js";
import { v4 as uuidv4 } from "uuid";
import Button from "@/components/form/Button.jsx";
import storeMenu from "@/js/store/store-menu.js";

/**
 * tree : { idField, parentField, storageKey? }
 *   - 조회 결과를 부모 → 자식 순서로 정렬하고 행마다 _lvl(깊이), _hasChild 를 붙인다
 *   - headers 중 tree: true 인 열에 들여쓰기 + 접기/펼치기 버튼 표시
 *   - 접힘 상태는 localStorage(storageKey, 기본 apiUrl)에 저장해 다시 열어도 유지
 *   - pagination 은 최상위 행 기준 (최상위 N개 + 그 하위 행이 한 페이지)
 */
export default function Grid({ headers = [], apiUrl = '', param = {}, pagination = 0, rowClick = ()=>{}, rowButtons, onSave, onLoad, rowFilter, tree, ref }) {
    const [dataList, setDataList] = useState([]);
    const [orgData, setOrgData] = useState([]);
    const [page, setPage] = useState(1);
    const [checked, setChecked] = useState({});
    const treeStorageKey = tree ? `grid-tree-collapsed:${tree.storageKey ?? apiUrl}` : null;
    const [collapsed, setCollapsed] = useState(() => loadCollapsed(treeStorageKey));

    useImperativeHandle(ref, () => ({
        // keepPage : 저장/이동 후 재조회처럼 보던 페이지를 유지할 때
        doSearch({ keepPage = false } = {}) {
            getDataList(keepPage);
        },
        expandAll() {
            setCollapsed(new Set());
        },
        collapseAll() {
            setCollapsed(new Set(dataList.filter((row) => row._hasChild).map((row) => treeId(row))));
        },
    }));

    useEffect(() => {
        getDataList();
    }, [apiUrl]);

    useEffect(() => {
        saveCollapsed(treeStorageKey, collapsed);
    }, [treeStorageKey, collapsed]);

    const treeId = (row) => String(row[tree.idField]);
    const treeParentId = (row) => row[tree.parentField] == null ? null : String(row[tree.parentField]);

    // 접힌 행 아래(손자까지)는 숨김 : dataList 는 트리 순서라 부모가 항상 먼저 나온다
    const hiddenIds = new Set();
    if (tree) {
        dataList.forEach((row) => {
            const parentId = treeParentId(row);
            if (collapsed.has(parentId) || hiddenIds.has(parentId)) hiddenIds.add(treeId(row));
        });
    }

    const visible = dataList.filter((row) =>
        row._status !== 'D'
        && (!rowFilter || rowFilter(row))
        && !(tree && hiddenIds.has(treeId(row))));

    // 페이지 단위 : 일반 그리드는 행, 트리 그리드는 최상위 행 + 그 하위 행 묶음
    const pageUnits = tree ? groupByRoot(visible) : visible.map((row) => [row]);
    const totalPage = pagination > 0 ? Math.max(1, Math.ceil(pageUnits.length / pagination)) : 1;
    const curPage = Math.min(page, totalPage);
    const filtered = pagination > 0
        ? pageUnits.slice((curPage - 1) * pagination, curPage * pagination).flat()
        : visible;

    function getDataList(keepPage = false) {
        apiCall.get(apiUrl, param,
            (res) => {
                const rows = (tree ? toTreeRows(res, tree) : res).map((row) => ({
                    ...row,
                    '_status': '',
                    '_key': uuidv4(),
                }));
                setDataList(rows);
                setOrgData(rows);
                if (!keepPage) setPage(1);
                if (onLoad) onLoad(rows);
            },
            () => {
                alert('데이터를 불러오는 중 에러가 발생하였습니다.');
            }
        );
    }

    function toggleTree(id) {
        setCollapsed((prev) => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
        });
    }

    function toggleCheck(key) {
        setChecked((prev) => ({ ...prev, [key]: !prev[key] }));
    }

    function addRow() {
        const emptyRow = {};
        headers.filter((h) => h.edit).forEach((h) => {
            emptyRow[h.field] = h.edit.default ?? "";
        });
        const row = {'_key': uuidv4(), '_status': 'C', ...emptyRow,}
        setDataList([...dataList, row]);
    }

    function delRow() {
        setDataList((prev) => prev
            .filter((row) => !(checked[row._key] && row._status === 'C'))
            .map((row) => checked[row._key] ? { ...row, _status: 'D' } : row)
        );
        setChecked({});
    }

    function changeCell(key, field, value) {
        setDataList((prev) => prev.map((row) => {
            if (row._key !== key) return row;

            const next = { ...row, [field]: value };
            if (row._status === 'C') return next;

            const org = orgData.find((r) => r._key === key);
            const changed = headers
                .filter((h) => h.edit)
                .some((h) => String(next[h.field] ?? '') !== String(org?.[h.field] ?? ''));

            return { ...next, _status: changed ? 'U' : '' };
        }));
    }

    function save() {
        const addRows = dataList.filter((d) => d._status === 'C');
        const delRows = dataList.filter((d) => d._status === 'D');
        const updRows = dataList.filter((d) => d._status === 'U');
        const requiredHeaders = headers.filter((h) => h.edit?.required === true);

        // 변경한 행 종류에 맞는 권한 확인 : 추가=C, 수정=U, 삭제=D (칸 입력은 막지 않으므로 저장할 때 막는다)
        const needAuth = [addRows.length && 'C', updRows.length && 'U', delRows.length && 'D'].filter(Boolean);
        if (needAuth.length > 0 && !storeMenu.hasAuth(needAuth)) {
            alert("권한이 없습니다.");
            return false;
        }

        const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

        const missing = [...addRows, ...updRows].some((row) =>
            requiredHeaders.some((h) => isEmpty(row[h.field]))
        );

        if (missing) {
            alert("필수값을 입력해주세요.");
            return false;
        }

        const changes = {
            "addRows": addRows,
            "delRows": delRows,
            "updRows": updRows,
        };

        if (onSave) onSave(changes);
    }

    function cellContent(item, data) {
        // render(row, { changeCell(field, value) }) : 이 행의 다른 칸 값을 바꿀 수 있다
        if (item.render) return item.render(data, { changeCell: (field, value) => changeCell(data._key, field, value) });
        if (item.edit === undefined) return data[item.field];
        // edit.createOnly : 신규 행에서만 입력 가능 (PK 컬럼 등)
        if (item.edit.createOnly && data._status !== 'C') return data[item.field];
        if (item.edit.type === 'checkbox') {
            // 값은 'Y' / 'N' 으로 저장
            return (
                <input
                    type="checkbox"
                    checked={data[item.field] === 'Y'}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => changeCell(data._key, item.field, e.target.checked ? 'Y' : 'N')}
                />
            );
        }
        if (item.edit.type === 'select') {
            // edit.options : [{ value, label }]
            return (
                <select
                    className="grid-input"
                    value={data[item.field] ?? ""}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => changeCell(data._key, item.field, e.target.value)}
                >
                    {(item.edit.options ?? []).map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                </select>
            );
        }
        return (
            <input
                className="grid-input"
                type={item.edit.type === 'number' ? 'number' : 'text'}
                value={data[item.field] ?? ""}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => changeCell(data._key, item.field, e.target.value)}
            />
        );
    }

    // 트리 열 : 깊이만큼 들여쓰기 + 접기/펼치기 버튼
    function treeCell(item, data) {
        const lvl = data._lvl ?? 1;
        const id = data._lvl ? treeId(data) : null;
        const isCollapsed = collapsed.has(id);
        return (
            <span className="grid-tree-cell" style={{ paddingLeft: (lvl - 1) * 18 }}>
                {data._hasChild ? (
                    <button type="button" className="grid-tree-toggle"
                            title={isCollapsed ? '하위 펼치기' : '하위 접기'}
                            aria-expanded={!isCollapsed}
                            onClick={(e) => { e.stopPropagation(); toggleTree(id); }}/>
                ) : (
                    <span className="grid-tree-toggle"/>
                )}
                {lvl > 1 && <span className="grid-tree-line">└</span>}
                {cellContent(item, data)}
            </span>
        );
    }

    return (
        <div>
            {rowButtons && (
                <div className="board-buttons">
                    <div className="btn-right">
                        {rowButtons[0] === 'C' && ( <Button variant="search" size="sm" validate={['C']} onClick={addRow}>추가</Button> )}
                        {rowButtons[1] === 'D' && ( <Button variant="danger" size="sm" validate={['D']} onClick={delRow}>삭제</Button> )}
                        {rowButtons[2] === 'U' && ( <Button variant="reset" size="sm" onClick={save}>저장</Button> )}
                    </div>
                </div>
            )}
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                        <tr>
                            {rowButtons && rowButtons[1] === 'D' && <th className="col-check"></th>}
                            {headers.map((item) => (
                                <th key={item.title}>{item.title}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                    {visible.length === 0 && (
                        <tr>
                            <td colSpan={headers.length + (rowButtons && rowButtons[1] === 'D' ? 1 : 0)} className="empty">검색 결과가 없습니다.</td>
                        </tr>
                    )}
                    {filtered.map((data) => (
                        <tr key={data._key} onClick={ () => rowClick(data)}>
                            {rowButtons && rowButtons[1] === 'D' && (
                                <td className="col-check" onClick={(e) => e.stopPropagation()}>
                                    <input
                                        type="checkbox"
                                        checked={!!checked[data._key]}
                                        onChange={() => toggleCheck(data._key)}
                                    />
                                </td>
                            )}

                            {headers.map((item) => (
                                <td key={item.field + "-" + data._key} className={item.className}>
                                    {tree && item.tree ? treeCell(item, data) : cellContent(item, data)}
                                </td>
                            ))}
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>

            {pagination > 0 && (
                <div className="pagination">
                    <button className="pg-btn" disabled={curPage === 1} onClick={() => setPage(curPage - 1)}>‹</button>
                    {[-2, -1, 0, 1, 2].map((n) => {
                        const nowPage = curPage + n;
                        if (nowPage < 1 || nowPage > totalPage) {
                            return null;
                        }
                        return (
                            <button
                                key={nowPage}
                                className={"pg-btn" + (0 === n ? " active" : "")}
                                onClick={() => setPage(nowPage)}
                            >
                                {nowPage}
                            </button>
                        );
                    })}
                    <button className="pg-btn" disabled={curPage === totalPage} onClick={() => setPage(curPage + 1)}>›</button>
                </div>
            )}
        </div>
    );
}

/**
 * 평탄 목록 → 트리 순서(부모 바로 아래 자식) + _lvl, _hasChild
 * 같은 부모 안에서는 조회 순서를 유지한다. 부모를 찾을 수 없는 행은 최상위로 본다
 */
function toTreeRows(rows, { idField, parentField }) {
    const ROOT = '\u0000root';
    const ids = new Set(rows.map((row) => String(row[idField])));
    const childrenOf = new Map();
    rows.forEach((row) => {
        const parentId = row[parentField] == null ? null : String(row[parentField]);
        const key = parentId !== null && ids.has(parentId) && parentId !== String(row[idField]) ? parentId : ROOT;
        if (!childrenOf.has(key)) childrenOf.set(key, []);
        childrenOf.get(key).push(row);
    });

    const result = [];
    const visited = new Set();
    const walk = (key, lvl) => {
        (childrenOf.get(key) || []).forEach((row) => {
            const id = String(row[idField]);
            if (visited.has(id)) return;   // 순환 데이터 방어
            visited.add(id);
            result.push({ ...row, _lvl: lvl, _hasChild: childrenOf.has(id) });
            walk(id, lvl + 1);
        });
    };
    walk(ROOT, 1);
    // 순환으로 최상위에 닿지 못한 행도 누락 없이 최상위로 표시
    rows.filter((row) => !visited.has(String(row[idField])))
        .forEach((row) => result.push({ ...row, _lvl: 1, _hasChild: false }));
    return result;
}

// 최상위 행(_lvl 1)마다 그 아래 행을 묶는다. 트리 밖 행(신규 추가 행 등)은 단독 묶음
function groupByRoot(rows) {
    const groups = [];
    rows.forEach((row) => {
        if (!row._lvl || row._lvl === 1 || groups.length === 0) groups.push([row]);
        else groups[groups.length - 1].push(row);
    });
    return groups;
}

function loadCollapsed(storageKey) {
    if (!storageKey) return new Set();
    try {
        return new Set(JSON.parse(localStorage.getItem(storageKey) || '[]'));
    } catch {
        return new Set();
    }
}

function saveCollapsed(storageKey, collapsed) {
    if (!storageKey) return;
    try {
        localStorage.setItem(storageKey, JSON.stringify([...collapsed]));
    } catch {
        // 저장 불가(사생활 보호 모드 등)면 이번 화면에서만 유지
    }
}
