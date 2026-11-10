import { useCallback, useEffect, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeMenu from "@/js/store/store-menu.js";
import { Modal } from "@/components/chat/ChatModals.jsx";
import { ACTION, FAIL_STEP, STTS, onApiError } from "@/js/secure.js";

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
    const stts = STTS[sttsCd] || { label: sttsCd, className: "" };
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

/* ───────── 결과 보기 : 룰별 건수 + 탐지 목록 + 오탐 처리 ───────── */
export function ResultModal({ scan, onClose }) {
    const [filter, setFilter] = useState({ actionSe: "", fpYn: "", ruleId: "", keyword: "" });
    const [detail, setDetail] = useState(null);
    const [fpTarget, setFpTarget] = useState(null);     // 오탐 사유 입력 중인 탐지
    const [fpRsn, setFpRsn] = useState("");
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 50;
    const canFp = storeMenu.hasAuth(["U"]);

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

    function saveFp(finding, fpYn) {
        apiCall.put("/secure/finding/fp", { scanSn: finding.scanSn, findingSn: finding.findingSn, fpYn, fpRsn }, () => {
            setFpTarget(null);
            setFpRsn("");
            load(filter);
        }, onApiError);
    }

    const s = detail?.scan ?? scan;
    const findings = detail?.findings ?? [];
    const totalPage = Math.max(1, Math.ceil(findings.length / PAGE_SIZE));
    const pageRows = findings.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

    return (
        <Modal title={`점검 결과 · ${s.scanNm}`} wide onClose={onClose}
               footer={<button type="button" className="chat-btn primary" onClick={onClose}>닫기</button>}>
            <div className="sec-summary">
                <div><b>{s.fileCnt.toLocaleString()}</b><span>파일</span></div>
                <div><b>{s.findingCnt.toLocaleString()}</b><span>탐지</span></div>
                <div className="fix"><b>{s.fixCnt.toLocaleString()}</b><span>즉시 수정</span></div>
                <div className="review"><b>{s.reviewCnt.toLocaleString()}</b><span>우선 검토</span></div>
                <div><b>{s.fpCnt.toLocaleString()}</b><span>오탐</span></div>
            </div>
            <p className="chat-modal-desc">{s.fileNm} · 점검 유형 {s.fileExts?.split(",").map((e) => "." + e).join(" ")} · {s.crtDt} ~ {s.endDt ?? "-"}</p>

            {/* 룰별 건수 (누르면 그 룰만) */}
            <div className="sec-rule-chips">
                {(detail?.ruleSummary ?? []).map((r) => (
                    <button key={r.ruleId} type="button"
                            className={"sec-rule-chip " + (ACTION[r.actionSe]?.tone ?? "") + (filter.ruleId === r.ruleId ? " active" : "")}
                            onClick={() => changeFilter("ruleId", filter.ruleId === r.ruleId ? "" : r.ruleId)}>
                        {r.ruleNm} <b>{r.cnt}</b>{r.fpCnt > 0 && <span className="std-sub"> · 오탐 {r.fpCnt}</span>}
                    </button>
                ))}
            </div>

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

            <table className="board-table sec-findings">
                <thead>
                <tr><th>구분</th><th>룰</th><th>위치</th><th>내용</th><th className="center">오탐</th></tr>
                </thead>
                <tbody>
                {pageRows.length === 0 && <tr><td colSpan={5} className="empty">{detail ? "탐지가 없습니다." : "불러오는 중…"}</td></tr>}
                {pageRows.map((f) => (
                    <tr key={f.findingSn} className={f.fpYn === "Y" ? "sec-fp-row" : undefined}>
                        <td><ActionBadge actionSe={f.actionSe}/></td>
                        <td title={f.guide ? `조치 : ${f.guide}` : undefined}>{f.ruleNm}<div className="std-sub">{f.ctgryNm}</div></td>
                        <td className="sec-path">{f.filePath}<div className="std-sub">{f.lineNo}번째 줄</div></td>
                        <td>
                            <code className="sec-code">{f.lineCn}</code>
                            {f.guide && <div className="std-sub">조치 : {f.guide}</div>}
                            {fpTarget === f.findingSn && (
                                <div className="sec-fp-edit">
                                    <input value={fpRsn} placeholder="오탐 사유 (선택)" autoFocus onChange={(e) => setFpRsn(e.target.value)}
                                           onKeyDown={(e) => e.key === "Enter" && saveFp(f, "Y")}/>
                                    <button type="button" className="chat-btn primary" onClick={() => saveFp(f, "Y")}>오탐 처리</button>
                                    <button type="button" className="chat-btn ghost" onClick={() => setFpTarget(null)}>취소</button>
                                </div>
                            )}
                        </td>
                        <td className="center">
                            {!canFp
                                ? (f.fpYn === "Y" ? <span className="std-sub">오탐</span> : "-")
                                : f.fpYn === "Y"
                                ? <button type="button" className="chat-btn" onClick={() => saveFp(f, "N")}>해제</button>
                                : <button type="button" className="chat-btn" onClick={() => { setFpTarget(f.findingSn); setFpRsn(""); }}>오탐</button>}
                        </td>
                    </tr>
                ))}
                </tbody>
            </table>

            {totalPage > 1 && (
                <div className="pagination">
                    <button className="pg-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>‹</button>
                    <span className="std-sub">{page} / {totalPage}</span>
                    <button className="pg-btn" disabled={page === totalPage} onClick={() => setPage(page + 1)}>›</button>
                </div>
            )}
        </Modal>
    );
}

/* ───────── 오탐 관리 ───────── */
export function FpPanel() {
    const [keyword, setKeyword] = useState("");
    const [rows, setRows] = useState([]);
    const canRelease = storeMenu.hasAuth(["U"]);

    const load = useCallback((kw) => apiCall.get("/secure/fp", { keyword: kw }, setRows, onApiError), []);
    useEffect(() => {
        load("");
    }, [load]);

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
