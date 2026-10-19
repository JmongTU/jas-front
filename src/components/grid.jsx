import { useEffect, useState, useImperativeHandle } from "react";
import apiCall from "@/js/api-call.js";
import { v4 as uuidv4 } from "uuid";

export default function Grid({ headers = [], apiUrl = '', param = {}, pagination = 0, rowClick = ()=>{}, rowButtons, onSave, onLoad, rowFilter, ref }) {
    const [dataList, setDataList] = useState([]);
    const [orgData, setOrgData] = useState([]);
    const [page, setPage] = useState(1);
    const totalPage = pagination > 0 ? Math.ceil(dataList.length / pagination) : 1;
    const [checked, setChecked] = useState({});

    useImperativeHandle(ref, () => ({
        doSearch() {
            getDataList();
        },
    }));

    useEffect(() => {
        getDataList();
    }, [apiUrl]);

    const visible = dataList.filter((row) => row._status !== 'D' && (!rowFilter || rowFilter(row)));
    const filtered = pagination > 0
        ? visible.slice((page - 1) * pagination, page * pagination)
        : visible;

    function getDataList() {
        apiCall.get(apiUrl, param,
            (res) => {
                const rows = res.map((row) => ({
                    ...row,
                    '_status': '',
                    '_key': uuidv4(),
                }));
                setDataList(rows);
                setOrgData(rows);
                setPage(1);
                if (onLoad) onLoad(rows);
            },
            (err) => {
                alert('데이터를 불러오는 중 에러가 발생하였습니다.');
            }
        );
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

    return (
        <div>
            {rowButtons && (
                <div className="board-buttons">
                    <div className="btn-right">
                        {rowButtons[0] === 'C' && ( <button className="btn-search sm" onClick={addRow}>추가</button> )}
                        {rowButtons[1] === 'D' && ( <button className="btn-danger sm" onClick={delRow}>삭제</button> )}
                        {rowButtons[2] === 'U' && ( <button className="btn-reset sm" onClick={save}>저장</button> )}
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
                                    {
                                        item.render ? (
                                            // render(row, { changeCell(field, value) }) : 이 행의 다른 칸 값을 바꿀 수 있다
                                            item.render(data, { changeCell: (field, value) => changeCell(data._key, field, value) })
                                        ) : item.edit !== undefined && item.edit.createOnly && data._status !== 'C' ? (
                                            // edit.createOnly : 신규 행에서만 입력 가능 (PK 컬럼 등)
                                            data[item.field]
                                        ) : item.edit !== undefined && item.edit.type === 'checkbox' ? (
                                            // 값은 'Y' / 'N' 으로 저장
                                            <input
                                                type="checkbox"
                                                checked={data[item.field] === 'Y'}
                                                onClick={(e) => e.stopPropagation()}
                                                onChange={(e) => changeCell(data._key, item.field, e.target.checked ? 'Y' : 'N')}
                                            />
                                        ) : item.edit !== undefined && item.edit.type === 'select' ? (
                                            // edit.options : [{ value, label }]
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
                                        ) : item.edit !== undefined ? (
                                            <input
                                                className="grid-input"
                                                type={item.edit.type === 'number' ? 'number' : 'text'}
                                                value={data[item.field] ?? ""}
                                                onClick={(e) => e.stopPropagation()}
                                                onChange={(e) => changeCell(data._key, item.field, e.target.value)}
                                            />
                                        ) : (
                                            data[item.field]
                                        )
                                    }

                                </td>
                            ))}
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>

            {pagination > 0 && (
                <div className="pagination">
                    <button className="pg-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
                    {[-2, -1, 0, 1, 2].map((n) => {
                        const nowPage = page + n;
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
                    <button className="pg-btn" disabled={page === totalPage} onClick={() => setPage(page + 1)}>›</button>
                </div>
            )}
        </div>
    );
}