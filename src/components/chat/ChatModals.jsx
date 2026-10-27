import { useEffect, useRef, useState } from "react";

const SE_NM = { WORD: "표준단어", TERM: "표준용어", DOMAIN: "도메인" };
const RESULT_TONE = { 적합: "ok", 경고: "warn", 위반: "danger" };

export function Modal({ title, onClose, footer, wide, children }) {
    const dialogRef = useRef(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    });

    // 열릴 때 한 번만 첫 입력칸에 포커스, ESC 로 닫기
    useEffect(() => {
        const handleKey = (e) => e.key === "Escape" && onCloseRef.current();
        document.addEventListener("keydown", handleKey);
        dialogRef.current?.querySelector("input, textarea, button:not(.chat-modal-close)")?.focus();
        return () => document.removeEventListener("keydown", handleKey);
    }, []);

    return (
        <div className="chat-modal-dim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
            <div ref={dialogRef} className={"chat-modal" + (wide ? " wide" : "")} role="dialog" aria-modal="true" aria-label={title}>
                <div className="chat-modal-head">
                    <h3>{title}</h3>
                    <button type="button" className="chat-modal-close" aria-label="닫기" onClick={onClose}>×</button>
                </div>
                <div className="chat-modal-body">{children}</div>
                {footer && <div className="chat-modal-foot">{footer}</div>}
            </div>
        </div>
    );
}

/* 카드 상세 목록 (전체 결과 보기 · 위반 목록 보기 · 유사어 보기) */
export function ListModal({ table, onClose, onDownload }) {
    const hasResult = table.rows.some((row) => RESULT_TONE[row.result]);
    const [filter, setFilter] = useState(() =>
        hasResult && table.rows.some((row) => row.result !== "적합") ? "NOT_OK" : "ALL");

    const rows = table.rows.filter((row) => {
        if (filter === "ALL") return true;
        if (filter === "NOT_OK") return row.result !== "적합";
        return row.result === filter;
    });

    return (
        <Modal
            title={table.title}
            wide
            onClose={onClose}
            footer={<>
                {onDownload && <button type="button" className="chat-btn" onClick={onDownload}>엑셀 다운로드</button>}
                <button type="button" className="chat-btn ghost" onClick={onClose}>닫기</button>
            </>}
        >
            {hasResult && (
                <div className="chat-filter" role="group" aria-label="결과 구분">
                    {[["NOT_OK", "위반 · 경고"], ["위반", "위반"], ["경고", "경고"], ["적합", "적합"], ["ALL", "전체"]].map(([value, label]) => (
                        <button
                            key={value}
                            type="button"
                            className={"chat-btn" + (filter === value ? " primary" : " ghost")}
                            aria-pressed={filter === value}
                            onClick={() => setFilter(value)}
                        >
                            {label} {value === "ALL" ? table.rows.length : table.rows.filter((r) => value === "NOT_OK" ? r.result !== "적합" : r.result === value).length}
                        </button>
                    ))}
                </div>
            )}

            <div className="chat-table-wrap">
                <table className="chat-table">
                    <thead>
                        <tr>{table.columns.map((column) => <th key={column.field}>{column.title}</th>)}</tr>
                    </thead>
                    <tbody>
                        {rows.length === 0 && (
                            <tr><td colSpan={table.columns.length} className="empty">결과가 없습니다.</td></tr>
                        )}
                        {rows.map((row, index) => (
                            <tr key={index}>
                                {table.columns.map((column) => (
                                    <td key={column.field} className={["colNm", "recommend", "engAbbrNm"].includes(column.field) ? "mono" : undefined}>
                                        {column.field === "result" && RESULT_TONE[row.result]
                                            ? <span className={`chat-result ${RESULT_TONE[row.result]}`}>{row.result}</span>
                                            : String(row[column.field] ?? "")}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </Modal>
    );
}

/* 초안 수정 : 명칭 · 영문약어 · 도메인 · 설명 */
export function DraftModal({ request, onClose, onSave }) {
    const [items, setItems] = useState(() => request.items.map((item) => ({ ...item })));

    function change(itemSn, field, value) {
        setItems((prev) => prev.map((item) => item.itemSn === itemSn ? { ...item, [field]: value } : item));
    }

    function field(item, name, label, options = {}) {
        return (
            <div className={"chat-field" + (options.full ? " full" : "")}>
                <label htmlFor={`draft-${item.itemSn}-${name}`}>
                    {label}{options.required && <span className="req">*</span>}
                </label>
                {options.textarea
                    ? <textarea
                        id={`draft-${item.itemSn}-${name}`}
                        value={item[name] ?? ""}
                        readOnly={options.readOnly}
                        onChange={(e) => change(item.itemSn, name, e.target.value)}
                    />
                    : <input
                        id={`draft-${item.itemSn}-${name}`}
                        value={item[name] ?? ""}
                        readOnly={options.readOnly}
                        placeholder={options.placeholder}
                        onChange={(e) => change(item.itemSn, name, options.upper ? e.target.value.toUpperCase() : e.target.value)}
                    />}
            </div>
        );
    }

    return (
        <Modal
            title={`초안 수정 (${items.length}건)`}
            wide
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button type="button" className="chat-btn primary" onClick={() => onSave(items)}>저장</button>
            </>}
        >
            <p className="chat-modal-desc">필수 항목(<span className="tone-danger">*</span>)을 채운 뒤 저장하고, 카드의 [일괄 신청]으로 접수하세요. 영문약어는 대문자 · 숫자 · _ 만 사용할 수 있습니다.</p>

            {items.map((item, index) => {
                const reuse = item.newYn === "N";
                return (
                    <div className="chat-item" key={item.itemSn}>
                        <div className="chat-item-head">
                            <b>{"①②③④⑤⑥⑦⑧⑨⑩"[index] || index + 1} {SE_NM[item.itemSe]}</b>
                            {item.llmYn === "Y" && <span className="chat-item-tag ai">AI 추천</span>}
                            {reuse && <span className="chat-item-tag">기존 도메인 재사용</span>}
                        </div>

                        {item.itemSe === "DOMAIN" ? (
                            <div className="chat-item-grid">
                                {field(item, "koNm", "도메인명", { required: true, readOnly: reuse })}
                                {field(item, "engAbbrNm", "약어", { required: true, readOnly: reuse, upper: true, placeholder: "예) DTTM" })}
                                {field(item, "dataType", "데이터 타입", { required: !reuse, readOnly: reuse, upper: true, placeholder: "예) TIMESTAMP, VARCHAR(20)" })}
                                {field(item, "itemDc", "설명", { required: !reuse, readOnly: reuse })}
                            </div>
                        ) : (
                            <div className="chat-item-grid">
                                {field(item, "koNm", "한글명", { required: true })}
                                {field(item, "engNm", "영문명")}
                                {field(item, "engAbbrNm", "영문약어", { required: true, upper: true, placeholder: "예) CUST_REG_DTTM" })}
                                {item.itemSe === "TERM"
                                    ? field(item, "dmnAbbr", "도메인", { required: true, upper: true, placeholder: "예) DTTM" })
                                    : <div></div>}
                                {field(item, "itemDc", "설명", { required: true, textarea: true, full: true })}
                            </div>
                        )}

                        {item.basedOn && <div className="chat-item-sub">AI 추천 근거 단어 : {item.basedOn}</div>}
                        {item.simNm && (
                            <div className="chat-item-sub">
                                유사 항목 : {item.simNm} ({item.simAbbr}) · {Math.round(Number(item.simScore) * 100)}%
                            </div>
                        )}
                        {item.note && <div className="chat-item-note">{item.note}</div>}
                    </div>
                );
            })}
        </Modal>
    );
}

/* 건별 승인 : 항목마다 승인 / 반려, 유사 항목을 동의어로 등록 */
export function ApproveModal({ request, onClose, onSubmit }) {
    const { req, items } = request;
    const [decisions, setDecisions] = useState(() =>
        Object.fromEntries(items.map((item) => [item.itemSn, { decision: "APPROVE", synonymYn: "N" }])));

    function change(itemSn, key, value) {
        setDecisions((prev) => ({ ...prev, [itemSn]: { ...prev[itemSn], [key]: value } }));
    }

    const approveCnt = Object.values(decisions).filter((d) => d.decision === "APPROVE").length;
    const rejectCnt = items.length - approveCnt;

    return (
        <Modal
            title={`건별 승인 · ${req.reqNo}`}
            wide
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button
                    type="button"
                    className="chat-btn primary"
                    onClick={() => onSubmit(items.map((item) => ({ itemSn: item.itemSn, ...decisions[item.itemSn] })))}
                >
                    처리 (승인 {approveCnt} · 반려 {rejectCnt})
                </button>
            </>}
        >
            <p className="chat-modal-desc">신청자 {req.reqUserNm} · {req.submitDt} 접수. 반려 항목은 표준사전에 등록되지 않습니다.</p>

            {items.map((item) => {
                const decision = decisions[item.itemSn];
                return (
                    <div className="chat-item" key={item.itemSn}>
                        <div className="chat-item-head">
                            <span className="chat-item-tag">{SE_NM[item.itemSe]}</span>
                            <b>{item.koNm}</b>
                            <span className="mono">{item.engAbbrNm}</span>
                            {item.newYn === "N" && <span className="chat-item-tag">재사용</span>}
                        </div>
                        {item.itemDc && <div className="chat-item-sub">설명 : {item.itemDc}</div>}
                        {item.itemSe === "TERM" && <div className="chat-item-sub">도메인 : {item.dmnAbbr}</div>}
                        {item.itemSe === "DOMAIN" && item.dataType && <div className="chat-item-sub">데이터 타입 : {item.dataType}</div>}

                        <div className="chat-decision">
                            <label>
                                <input
                                    type="radio"
                                    name={`decision-${item.itemSn}`}
                                    checked={decision.decision === "APPROVE"}
                                    onChange={() => change(item.itemSn, "decision", "APPROVE")}
                                /> 승인
                            </label>
                            <label>
                                <input
                                    type="radio"
                                    name={`decision-${item.itemSn}`}
                                    checked={decision.decision === "REJECT"}
                                    onChange={() => change(item.itemSn, "decision", "REJECT")}
                                /> 반려
                            </label>
                            {item.simNm && item.itemSe !== "DOMAIN" && item.newYn !== "N" && (
                                <label>
                                    <input
                                        type="checkbox"
                                        disabled={decision.decision !== "APPROVE"}
                                        checked={decision.synonymYn === "Y"}
                                        onChange={(e) => change(item.itemSn, "synonymYn", e.target.checked ? "Y" : "N")}
                                    /> 유사 항목 {item.simNm}({item.simAbbr}) 을 동의어로 등록
                                </label>
                            )}
                        </div>
                    </div>
                );
            })}
        </Modal>
    );
}

/* 반려 : 사유 필수 */
export function RejectModal({ request, onClose, onSubmit }) {
    const [reason, setReason] = useState("");

    return (
        <Modal
            title={`반려 · ${request.req.reqNo}`}
            onClose={onClose}
            footer={<>
                <button type="button" className="chat-btn ghost" onClick={onClose}>취소</button>
                <button
                    type="button"
                    className="chat-btn primary"
                    disabled={!reason.trim()}
                    onClick={() => onSubmit(reason.trim())}
                >반려</button>
            </>}
        >
            <p className="chat-modal-desc">
                {request.items.length}건 ({request.items.map((i) => i.koNm).join(" / ")})을 모두 반려합니다. 사유는 신청 채널에 함께 알립니다.
            </p>
            <div className="chat-field">
                <label htmlFor="reject-reason">반려 사유<span className="req">*</span></label>
                <textarea
                    id="reject-reason"
                    value={reason}
                    maxLength={1000}
                    placeholder="예) 약어가 기존 표준과 중복됩니다."
                    onChange={(e) => setReason(e.target.value)}
                />
            </div>
        </Modal>
    );
}
