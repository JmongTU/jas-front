import { useCallback, useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeMenu from "@/js/store/store-menu.js";
import storeSession from "@/js/store/store-session.js";
import { Modal } from "@/components/chat/ChatModals.jsx";
import Pagination from "@/components/Pagination.jsx";
import { ACTION, FAIL_STEP, FP_REQ, STTS, fpReqLabel, fpReqOptions, onApiError, scanSttsLabel } from "@/js/secure.js";

/* =========================================================
   시큐어코딩 화면 부품 (views/secure/*)
   - ScanTable   : 점검 목록 (결과 보기 / 실패 사유 / 삭제)
   - ResultModal : 점검 결과 (룰별 건수, 탐지 목록, 오탐 처리 : 같은 줄은 다음 점검부터 자동 오탐)
   - FailModal   : 점검 실패 사유 (실패 단계 · 메시지)
   - FpPanel     : 오탐으로 등록한 탐지 목록, 해제
   - RulePanel   : 점검 룰 사용 여부 (모든 프로젝트 공통)
   버튼은 지금 화면의 메뉴 권한(삭제 D · 오탐 처리 · 해제 · 룰 사용 U)이 있을 때만 쓸 수 있다. 백엔드도 같은 기준으로 막는다
   ========================================================= */

export function SttsBadge({ sttsCd }) {
    const stts = { className: STTS[sttsCd]?.className ?? "", label: scanSttsLabel(sttsCd) };
    return <span className={`std-badge ${stts.className}`}>{stts.label}</span>;
}

export function ActionBadge({ actionSe }) {
    const action = ACTION[actionSe] || { label: actionSe, tone: "muted" };
    return <span className={`std-type ${action.tone}`}>{action.label}</span>;
}

/* ───────── 점검 실패 사유 : 프로젝트 · 점검명 · 원본 파일 · 점검일시 · 실패 단계 · 실패 메시지 ───────── */

export function FailModal({ scan, onClose }) {
    const rows = [
        ["프로젝트", scan.projectNm || "-"],
        ["점검명", scan.scanNm],
        ["원본 파일", scan.fileNm || "-"],
        ["점검 파일 유형", scan.fileExts || "-"],
        ["점검일시", scan.endDt ? `${scan.crtDt} ~ ${scan.endDt}` : scan.crtDt],
        ["점검자", scan.creatrNm || "-"],
        ["실패 단계", FAIL_STEP[scan.failStep] || scan.failStep || "-"],
    ];
    return (
        <Modal title="점검 실패 사유" onClose={onClose}
               footer={<button type="button" className="chat-btn primary" onClick={onClose}>확인</button>}>
            <p className="chat-modal-desc">{scan.projectNm ? `${scan.projectNm} / ` : ""}{scan.scanNm}</p>
            <table className="sec-fail-table">
                <tbody>
                    {rows.map(([label, value]) => (
                        <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>
                    ))}
                    <tr>
                        <th scope="row">실패 메시지</th>
                        <td><div className="sec-fail">{scan.failRsn || "사유가 남아 있지 않습니다."}</div></td>
                    </tr>
                </tbody>
            </table>
        </Modal>
    );
}

export function ScanTable({ scans, running, onRefresh, onResult, onFail, onDelete, emptyText = "점검 결과가 없습니다." }) {
    const canDelete = storeMenu.hasAuth(["D"]);
    return (
        <>
            <div className="board-buttons">
                <div className="btn-left std-sub">{running ? "점검 진행 중 · 3초마다 자동으로 갱신합니다." : ""}</div>
                <div className="btn-right">
                    <button className="btn-reset" onClick={onRefresh}>새로고침</button>
                </div>
            </div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                    <tr>
                        <th>프로젝트</th><th>점검명</th><th>점검일시</th><th>상태</th>
                        <th className="right">파일</th><th className="right">탐지</th><th className="right">즉시 수정</th><th className="right">우선 검토</th>
                        <th className="center">관리</th>
                    </tr>
                    </thead>
                    <tbody>
                    {scans.length === 0 && <tr><td colSpan={9} className="empty">{emptyText}</td></tr>}
                    {scans.map((s) => (
                        <tr key={s.scanSn}>
                            <td>{s.projectNm}</td>
                            <td>{s.scanNm}<div className="std-sub">{s.fileNm}</div></td>
                            <td>{s.crtDt}<div className="std-sub">{s.creatrNm}</div></td>
                            <td><SttsBadge sttsCd={s.sttsCd}/></td>
                            <td className="right">{s.fileCnt.toLocaleString()}</td>
                            <td className="right">{s.findingCnt.toLocaleString()}</td>
                            <td className="right sec-fix">{s.fixCnt.toLocaleString()}</td>
                            <td className="right sec-review">{s.reviewCnt.toLocaleString()}</td>
                            <td className="center">
                                <span className="std-row-btns">
                                    {s.sttsCd === "DONE" && <button type="button" className="chat-btn" onClick={() => onResult(s)}>결과 보기</button>}
                                    {s.sttsCd === "FAIL" && <button type="button" className="chat-btn" onClick={() => onFail(s)}>실패 사유</button>}
                                    {(s.sttsCd === "WAIT" || s.sttsCd === "RUNNING") && <span className="std-sub">점검 중…</span>}
                                    {canDelete && s.sttsCd !== "WAIT" && s.sttsCd !== "RUNNING" &&
                                        <button type="button" className="chat-btn danger" onClick={() => onDelete(s)}>삭제</button>}
                                </span>
                            </td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* 오탐 신청 상태 배지 */
export function FpReqBadge({ sttsCd }) {
    if (!FP_REQ[sttsCd]) return null;
    return <span className={`std-type ${FP_REQ[sttsCd].tone}`}>{fpReqLabel(sttsCd)}</span>;
}

/* 사유 입력 칸 : 오탐 처리(관리자) · 오탐 신청(사용자) · 반려(관리자) */
const FP_INPUT = {
    fp: { placeholder: "오탐 사유 (선택)", button: "오탐 처리", required: false },
    req: { placeholder: "오탐이라고 보는 이유 (필수) 예) 테스트 코드, 외부 입력이 아닌 상수값", button: "오탐 신청", required: true },
    reject: { placeholder: "반려 사유 (필수)", button: "반려", required: true },
};

/* ───────── 결과 보기 : 룰별 건수 + 탐지 목록 + 오탐 처리 · 신청 ───────── */
export function ResultModal({ scan, onClose }) {
    const [filter, setFilter] = useState({ actionSe: "", fpYn: "", ruleId: "", keyword: "" });
    const [detail, setDetail] = useState(null);
    const [fpTarget, setFpTarget] = useState(null);     // 사유 입력 중 { findingSn, mode : fp · req · reject }
    const [fpRsn, setFpRsn] = useState("");
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 50;
    // 오탐 처리는 다음 점검부터 같은 줄을 자동으로 빼는 관리 작업이라 오탐 관리 메뉴의 수정(U) 권한이 있어야 한다 (관리자)
    // 권한이 없는 사용자는 오탐 신청 → 관리자가 승인 · 반려
    const canFp = storeMenu.hasAuth(["U"], "/secure/FpManage");
    const userId = storeSession.getUserId();

    const load = useCallback((next) => {
        apiCall.get("/secure/scan/detail", { scanSn: scan.scanSn, ...next }, (res) => {
            setDetail(res);
            setPage(1);
        }, onApiError);
    }, [scan.scanSn]);

    useEffect(() => {
        load(filter);
    }, []);     // 처음 한 번 (이후는 필터를 바꿀 때 직접 조회)

    function changeFilter(key, value) {
        const next = { ...filter, [key]: value };
        setFilter(next);
        if (key !== "keyword") load(next);
    }

    function done() {
        setFpTarget(null);
        setFpRsn("");
        load(filter);
    }

    function saveFp(finding, fpYn) {
        apiCall.put("/secure/finding/fp", { scanSn: finding.scanSn, findingSn: finding.findingSn, fpYn, fpRsn }, done, onApiError);
    }

    const reqKey = (f) => ({ ruleId: f.ruleId, filePath: f.filePath, lineHash: f.lineHash });

    function submitInput(f) {
        const mode = fpTarget.mode;
        if (FP_INPUT[mode].required && !fpRsn.trim()) {
            alert(mode === "req" ? "오탐이라고 보는 이유를 입력해 주세요." : "반려 사유를 입력해 주세요.");
            return;
        }
        if (mode === "fp") saveFp(f, "Y");
        else if (mode === "req") apiCall.post("/secure/fp/req", { scanSn: f.scanSn, findingSn: f.findingSn, reqRsn: fpRsn }, done, onApiError);
        else apiCall.post("/secure/fp/req/process", { ...reqKey(f), aprvYn: "N", rjctRsn: fpRsn }, done, onApiError);
    }

    function approveReq(f) {
        if (!confirm("오탐으로 승인할까요? 다음 점검부터 이 줄은 자동으로 오탐 처리됩니다.")) return;
        apiCall.post("/secure/fp/req/process", { ...reqKey(f), aprvYn: "Y" }, done, onApiError);
    }

    function cancelReq(f) {
        if (!confirm("오탐 신청을 취소할까요?")) return;
        apiCall.post("/secure/fp/req/cancel", reqKey(f), done, onApiError);
    }

    function openInput(f, mode) {
        setFpTarget({ findingSn: f.findingSn, mode });
        setFpRsn("");
    }

    const s = detail?.scan ?? scan;
    const findings = detail?.findings ?? [];
    const totalPage = Math.max(1, Math.ceil(findings.length / PAGE_SIZE));
    const pageRows = findings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return (
        <Modal title={`점검 결과 · ${s.scanNm}`} wide className="sec-result-modal" onClose={onClose}
               footer={<button type="button" className="chat-btn primary" onClick={onClose}>닫기</button>}>
            {/* 요약 : 누르면 그 구분만 */}
            <div className="sec-summary">
                <div><b>{s.fileCnt.toLocaleString()}</b><span>점검 파일</span></div>
                <div><b>{s.findingCnt.toLocaleString()}</b><span>탐지</span></div>
                <button type="button" className={"fix" + (filter.actionSe === "FIX" ? " active" : "")}
                        onClick={() => changeFilter("actionSe", filter.actionSe === "FIX" ? "" : "FIX")}>
                    <b>{s.fixCnt.toLocaleString()}</b><span>즉시 수정</span>
                </button>
                <button type="button" className={"review" + (filter.actionSe === "REVIEW" ? " active" : "")}
                        onClick={() => changeFilter("actionSe", filter.actionSe === "REVIEW" ? "" : "REVIEW")}>
                    <b>{s.reviewCnt.toLocaleString()}</b><span>우선 검토</span>
                </button>
                <button type="button" className={"fp" + (filter.fpYn === "Y" ? " active" : "")}
                        onClick={() => changeFilter("fpYn", filter.fpYn === "Y" ? "" : "Y")}>
                    <b>{s.fpCnt.toLocaleString()}</b><span>오탐</span>
                </button>
            </div>
            <div className="sec-meta">
                <span>📦 {s.fileNm}</span>
                <span>점검 유형 {s.fileExts?.split(",").map((e) => "." + e).join(" ")}</span>
                <span>{s.crtDt} ~ {s.endDt ?? "-"}</span>
            </div>

            {/* 룰별 건수 (누르면 그 룰만) */}
            {(detail?.ruleSummary ?? []).length > 0 && (
                <div className="sec-rule-chips">
                    {(detail?.ruleSummary ?? []).map((r) => (
                        <button key={r.ruleId} type="button"
                                className={"sec-rule-chip " + (ACTION[r.actionSe]?.tone ?? "") + (filter.ruleId === r.ruleId ? " active" : "")}
                                onClick={() => changeFilter("ruleId", filter.ruleId === r.ruleId ? "" : r.ruleId)}>
                            <i className="dot"/>{r.ruleNm} <b>{r.cnt}</b>{r.fpCnt > 0 && <span className="std-sub"> · 오탐 {r.fpCnt}</span>}
                        </button>
                    ))}
                </div>
            )}

            <div className="sec-filter">
                <select value={filter.actionSe} onChange={(e) => changeFilter("actionSe", e.target.value)}>
                    <option value="">전체 구분</option>
                    <option value="FIX">즉시 수정</option>
                    <option value="REVIEW">우선 검토</option>
                    <option value="INFO">참고</option>
                </select>
                <select value={filter.fpYn} onChange={(e) => changeFilter("fpYn", e.target.value)}>
                    <option value="">오탐 포함</option>
                    <option value="N">오탐 제외</option>
                    <option value="Y">오탐만</option>
                </select>
                <input value={filter.keyword} placeholder="파일 경로 / 내용 검색 후 Enter"
                       onChange={(e) => setFilter((prev) => ({ ...prev, keyword: e.target.value }))}
                       onKeyDown={(e) => e.key === "Enter" && load(filter)}/>
                <span className="std-sub">{findings.length.toLocaleString()}건{findings.length >= 2000 && " (최대 2,000건 표시)"}</span>
            </div>

            {/* 탐지 목록 : 한 건 = 카드 한 장 (룰 · 위치 / 코드 줄 / 조치) */}
            <ul className="sec-find-list">
                {pageRows.length === 0 && <li className="sec-find-empty">{detail ? "탐지가 없습니다." : "불러오는 중…"}</li>}
                {pageRows.map((f) => {
                    const slash = f.filePath.lastIndexOf("/");
                    const tone = ACTION[f.actionSe]?.tone ?? "muted";
                    return (
                        <li key={f.findingSn} className={`sec-find ${tone}` + (f.fpYn === "Y" ? " is-fp" : "")}>
                            <div className="sec-find-head">
                                <ActionBadge actionSe={f.actionSe}/>
                                <b className="sec-find-rule">{f.ruleNm}</b>
                                <span className="std-sub">{f.ctgryNm}</span>
                                {f.fpYn === "Y" && <span className="std-type">오탐</span>}
                                {f.fpYn !== "Y" && <FpReqBadge sttsCd={f.reqSttsCd}/>}
                                <span className="sec-find-act">
                                    <FindingActions f={f} canFp={canFp} userId={userId}
                                                    onFp={() => openInput(f, "fp")} onRelease={() => saveFp(f, "N")}
                                                    onReq={() => openInput(f, "req")} onCancel={() => cancelReq(f)}
                                                    onApprove={() => approveReq(f)} onReject={() => openInput(f, "reject")}/>
                                </span>
                            </div>
                            <div className="sec-find-loc" title={f.filePath}>
                                <span className="dir">{f.filePath.slice(0, slash + 1)}</span>
                                <b>{f.filePath.slice(slash + 1)}</b>
                                <span className="ln">: {f.lineNo}</span>
                            </div>
                            <pre className="sec-find-code"><span className="no">{f.lineNo}</span><code>{f.lineCn}</code></pre>
                            {f.guide && <div className="sec-find-guide">💡 {f.guide}</div>}
                            {f.fpYn !== "Y" && f.reqSttsCd === "WAIT" && (
                                <div className="sec-find-req">🙋 {f.reqNm} 님의 오탐 신청 : {f.reqRsn}</div>
                            )}
                            {f.fpYn !== "Y" && f.reqSttsCd === "REJECTED" && (
                                <div className="sec-find-req rejected">↩ 신청 반려 : {f.rjctRsn} <span className="std-sub">(다시 신청할 수 있습니다)</span></div>
                            )}
                            {fpTarget?.findingSn === f.findingSn && (
                                <div className="sec-fp-edit">
                                    <input value={fpRsn} placeholder={FP_INPUT[fpTarget.mode].placeholder} autoFocus maxLength={500}
                                           onChange={(e) => setFpRsn(e.target.value)}
                                           onKeyDown={(e) => e.key === "Enter" && submitInput(f)}/>
                                    <button type="button" className={"chat-btn " + (fpTarget.mode === "reject" ? "danger" : "primary")}
                                            onClick={() => submitInput(f)}>{FP_INPUT[fpTarget.mode].button}</button>
                                    <button type="button" className="chat-btn ghost" onClick={() => setFpTarget(null)}>취소</button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>

            <Pagination page={page} totalPage={totalPage} setPage={setPage} hideSingle />
        </Modal>
    );
}

/* 탐지 한 건의 오탐 버튼
   관리자 : 오탐 처리 · 해제, 대기 중인 신청은 승인 · 반려
   사용자 : 오탐 신청 (반려됐으면 다시 신청), 내가 낸 대기 신청은 취소 */
function FindingActions({ f, canFp, userId, onFp, onRelease, onReq, onCancel, onApprove, onReject }) {
    if (f.fpYn === "Y") {
        return canFp ? <button type="button" className="chat-btn" onClick={onRelease}>오탐 해제</button> : null;
    }
    if (f.reqSttsCd === "WAIT") {
        if (canFp) {
            return <>
                <button type="button" className="chat-btn primary" onClick={onApprove}>승인</button>
                <button type="button" className="chat-btn danger" onClick={onReject}>반려</button>
            </>;
        }
        return f.reqId === userId ? <button type="button" className="chat-btn ghost" onClick={onCancel}>신청 취소</button> : null;
    }
    return canFp
        ? <button type="button" className="chat-btn ghost" onClick={onFp}>오탐 처리</button>
        : <button type="button" className="chat-btn ghost" onClick={onReq}>{f.reqSttsCd === "REJECTED" ? "다시 신청" : "오탐 신청"}</button>;
}

/* ───────── 오탐 관리 ───────── */
export function FpPanel({ reloadKey }) {
    const [keyword, setKeyword] = useState("");
    const [rows, setRows] = useState([]);
    const canRelease = storeMenu.hasAuth(["U"]);

    const load = useCallback((kw) => apiCall.get("/secure/fp", { keyword: kw }, setRows, onApiError), []);
    useEffect(() => {
        load("");
    }, [load, reloadKey]);     // 오탐 신청을 승인하면 다시 조회

    function release(row) {
        if (!confirm("오탐 등록을 해제할까요? 이 줄이 다시 탐지로 집계됩니다.")) return;
        apiCall.post("/secure/fp/release", { ruleId: row.ruleId, filePath: row.filePath, lineHash: row.lineHash },
            () => load(keyword), onApiError);
    }

    return (
        <>
            <div className="board-buttons">
                <div className="btn-left std-sub">오탐 {rows.length}건</div>
                <div className="btn-right">
                    <input className="sec-input sec-search" value={keyword} placeholder="파일 경로 / 내용"
                           onChange={(e) => setKeyword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && load(keyword)}/>
                    <button className="btn-search" onClick={() => load(keyword)}>🔍 조회</button>
                </div>
            </div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                    <tr><th>룰</th><th>위치</th><th>내용</th><th>사유</th><th>등록</th><th className="center">관리</th></tr>
                    </thead>
                    <tbody>
                    {rows.length === 0 && <tr><td colSpan={6} className="empty">오탐으로 등록한 탐지가 없습니다.</td></tr>}
                    {rows.map((r) => (
                        <tr key={`${r.ruleId}|${r.filePath}|${r.lineHash}`}>
                            <td>{r.ruleNm}<div className="std-sub">{r.ctgryNm}</div></td>
                            <td className="sec-path">{r.filePath}</td>
                            <td><code className="sec-code">{r.lineCn}</code></td>
                            <td>{r.fpRsn || "-"}</td>
                            <td>{r.creatrNm}<div className="std-sub">{r.crtDt}</div></td>
                            <td className="center">{canRelease ? <button type="button" className="chat-btn danger" onClick={() => release(r)}>해제</button> : "-"}</td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ───────── 오탐 신청 : 사용자가 결과 팝업에서 낸 신청을 관리자가 승인 · 반려 ───────── */
export function FpReqPanel({ onChanged }) {
    const [param, setParam] = useState({ sttsCd: "WAIT", keyword: "" });
    const [rows, setRows] = useState([]);
    const [rejectKey, setRejectKey] = useState(null);
    const [rjctRsn, setRjctRsn] = useState("");
    const canProcess = storeMenu.hasAuth(["U"]);

    const load = useCallback((p) => apiCall.get("/secure/fp/req", p, setRows, onApiError), []);
    useEffect(() => {
        load({ sttsCd: "WAIT", keyword: "" });
    }, [load]);

    const keyOf = (r) => `${r.ruleId}|${r.filePath}|${r.lineHash}`;

    function after() {
        setRejectKey(null);
        setRjctRsn("");
        load(param);
        onChanged?.();
    }

    function process(r, aprvYn) {
        if (aprvYn === "Y" && !confirm("오탐으로 승인할까요? 다음 점검부터 이 줄은 자동으로 오탐 처리됩니다.")) return;
        if (aprvYn === "N" && !rjctRsn.trim()) {
            alert("반려 사유를 입력해 주세요.");
            return;
        }
        apiCall.post("/secure/fp/req/process", { ruleId: r.ruleId, filePath: r.filePath, lineHash: r.lineHash, aprvYn, rjctRsn }, after, onApiError);
    }

    function changeStts(sttsCd) {
        const next = { ...param, sttsCd };
        setParam(next);
        load(next);
    }

    return (
        <>
            <div className="board-buttons">
                <div className="btn-left">
                    <select className="sec-select" value={param.sttsCd} onChange={(e) => changeStts(e.target.value)}>
                        <option value="">전체 상태</option>
                        {fpReqOptions().map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                    <span className="std-sub">{rows.length}건</span>
                </div>
                <div className="btn-right">
                    <input className="sec-input sec-search" value={param.keyword} placeholder="파일 경로 / 내용"
                           onChange={(e) => setParam((prev) => ({ ...prev, keyword: e.target.value }))}
                           onKeyDown={(e) => e.key === "Enter" && load(param)}/>
                    <button className="btn-search" onClick={() => load(param)}>🔍 조회</button>
                </div>
            </div>

            <ul className="sec-find-list">
                {rows.length === 0 && <li className="sec-find-empty">{param.sttsCd === "WAIT" ? "처리를 기다리는 오탐 신청이 없습니다." : "오탐 신청이 없습니다."}</li>}
                {rows.map((r) => {
                    const slash = r.filePath.lastIndexOf("/");
                    return (
                        <li key={keyOf(r)} className={`sec-find ${ACTION[r.actionSe]?.tone ?? "muted"}` + (r.sttsCd !== "WAIT" ? " is-done" : "")}>
                            <div className="sec-find-head">
                                <FpReqBadge sttsCd={r.sttsCd}/>
                                <ActionBadge actionSe={r.actionSe}/>
                                <b className="sec-find-rule">{r.ruleNm}</b>
                                <span className="std-sub">{r.ctgryNm}</span>
                                <span className="sec-find-act">
                                    {canProcess && r.sttsCd === "WAIT" && <>
                                        <button type="button" className="chat-btn primary" onClick={() => process(r, "Y")}>승인</button>
                                        <button type="button" className="chat-btn danger" onClick={() => { setRejectKey(keyOf(r)); setRjctRsn(""); }}>반려</button>
                                    </>}
                                </span>
                            </div>
                            <div className="sec-find-loc" title={r.filePath}>
                                <span className="dir">{r.filePath.slice(0, slash + 1)}</span>
                                <b>{r.filePath.slice(slash + 1)}</b>
                                {r.lineNo && <span className="ln">: {r.lineNo}</span>}
                                {r.scanNm && <span className="std-sub"> · 점검 {r.scanNm}</span>}
                            </div>
                            <pre className="sec-find-code"><span className="no">{r.lineNo ?? ""}</span><code>{r.lineCn}</code></pre>
                            <div className="sec-find-req">🙋 {r.reqNm} · {r.reqDt} : {r.reqRsn}</div>
                            {r.sttsCd === "REJECTED" && <div className="sec-find-req rejected">↩ {r.prcsNm} · {r.prcsDt} 반려 : {r.rjctRsn}</div>}
                            {r.sttsCd === "APPROVED" && <div className="sec-find-guide">✔ {r.prcsNm} · {r.prcsDt} 승인 (오탐 등록)</div>}
                            {rejectKey === keyOf(r) && (
                                <div className="sec-fp-edit">
                                    <input value={rjctRsn} placeholder="반려 사유 (필수)" autoFocus maxLength={500}
                                           onChange={(e) => setRjctRsn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && process(r, "N")}/>
                                    <button type="button" className="chat-btn danger" onClick={() => process(r, "N")}>반려</button>
                                    <button type="button" className="chat-btn ghost" onClick={() => setRejectKey(null)}>취소</button>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
        </>
    );
}

/* ───────── 룰 · 항목 정의 (모든 프로젝트 공통) ───────── */
export function RulePanel() {
    const [rules, setRules] = useState([]);
    const canEdit = storeMenu.hasAuth(["U"]);
    const load = useCallback(() => apiCall.get("/secure/rule", {}, setRules, onApiError), []);
    useEffect(() => {
        load();
    }, [load]);

    function toggle(rule) {
        apiCall.put("/secure/rule/use", { ruleId: rule.ruleId, useYn: rule.useYn === "Y" ? "N" : "Y" }, load, onApiError);
    }

    return (
        <>
            <div className="board-buttons">
                <div className="btn-left std-sub">룰 {rules.length}개 · 사용 {rules.filter((r) => r.useYn === "Y").length}개</div>
            </div>
            <div className="card board-card">
                <table className="board-table">
                    <thead>
                    <tr><th>룰</th><th>보안약점 분류</th><th>구분</th><th>대상 파일</th><th>설명 · 조치</th><th className="center">사용</th></tr>
                    </thead>
                    <tbody>
                    {rules.map((r) => (
                        <tr key={r.ruleId}>
                            <td>{r.ruleNm}<div className="std-abbr">{r.ruleId}</div></td>
                            <td>{r.ctgryNm}</td>
                            <td><ActionBadge actionSe={r.actionSe}/></td>
                            <td className="std-abbr">{r.fileExts.split(",").map((e) => "." + e).join(" ")}</td>
                            <td>{r.ruleDc}<div className="std-sub">조치 : {r.guide}</div></td>
                            <td className="center">
                                <label className="std-check-label">
                                    <input type="checkbox" checked={r.useYn === "Y"} disabled={!canEdit}
                                           title={canEdit ? undefined : "수정 권한이 없습니다."} onChange={() => toggle(r)}/>
                                </label>
                            </td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}
