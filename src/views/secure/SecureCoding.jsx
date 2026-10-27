import { useCallback, useEffect, useRef, useState } from "react";
import apiCall from "@/js/api-call.js";
import storeProject from "@/js/store/store-project.js";
import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { Modal } from "@/components/chat/ChatModals.jsx";

/* =========================================================
   시큐어코딩 점검
   - 프로젝트별 소스 ZIP 업로드 → 서버에서 비동기로 1차 line rule 점검 (진행 중이면 3초마다 상태 갱신)
   - 최근 점검 결과 : 파일 · 탐지 · 즉시 수정 · 우선 검토 건수, 결과 보기 / 실패 사유 / 삭제
   - 결과 보기 : 룰별 건수, 탐지 목록(파일 · 줄 · 내용 · 조치 안내), 오탐 처리 (같은 줄은 다음 점검부터 자동 오탐)
   - 오탐 관리 : 오탐으로 등록한 탐지 목록, 해제
   - 룰 관리 : 점검 룰 사용 여부 (모든 프로젝트 공통)
   ========================================================= */

const FILE_EXTS = ["java", "jsp", "xml", "properties", "yml", "yaml"];
const TABS = [
    { id: "scan", label: "최근 점검 결과" },
    { id: "fp", label: "오탐 관리" },
    { id: "rule", label: "룰 관리" },
];
const STTS = {
    WAIT: { label: "대기", className: "pending" },
    RUNNING: { label: "진행중", className: "pending" },
    DONE: { label: "완료", className: "use" },
    FAIL: { label: "실패", className: "deprecated" },
};
const ACTION = {
    FIX: { label: "즉시 수정", tone: "danger" },
    REVIEW: { label: "우선 검토", tone: "warn" },
    INFO: { label: "참고", tone: "muted" },
};
const POLL_MS = 3000;

function onApiError(err) {
    alert(err?.message || "요청 처리 중 오류가 발생했습니다.");
}

function SttsBadge({ sttsCd }) {
    const stts = STTS[sttsCd] || { label: sttsCd, className: "" };
    return <span className={`std-badge ${stts.className}`}>{stts.label}</span>;
}

function ActionBadge({ actionSe }) {
    const action = ACTION[actionSe] || { label: actionSe, tone: "muted" };
    return <span className={`std-type ${action.tone}`}>{action.label}</span>;
}

export default function SecureCoding() {
    return <ProjectRequired title="시큐어코딩 점검"><SecureCodingView/></ProjectRequired>;
}

function SecureCodingView() {
    const projectId = storeProject.useSelectedProjectId();
    const projectList = storeProject.useProjectList();
    const [tab, setTab] = useState("scan");
    const [scanNm, setScanNm] = useState("");
    const [file, setFile] = useState(null);
    const [exts, setExts] = useState(FILE_EXTS);
    const [starting, setStarting] = useState(false);
    const [scans, setScans] = useState([]);
    const [modal, setModal] = useState(null);       // { type: 'result' | 'fail', scan }
    const fileRef = useRef(null);

    const loadScans = useCallback(() => {
        apiCall.get("/secure/scan", {}, setScans, () => {});
    }, []);

    useEffect(() => {
        loadScans();
    }, [loadScans]);

    // 진행 중인 점검이 있으면 3초마다 상태를 다시 받는다
    const running = scans.some((s) => s.sttsCd === "WAIT" || s.sttsCd === "RUNNING");
    useEffect(() => {
        if (!running) return;
        const timer = setInterval(loadScans, POLL_MS);
        return () => clearInterval(timer);
    }, [running, loadScans]);

    function toggleExt(ext) {
        setExts((prev) => prev.includes(ext) ? prev.filter((e) => e !== ext) : [...prev, ext]);
    }

    function start() {
        if (!scanNm.trim()) return alert("점검명을 입력해 주세요.");
        if (!file) return alert("소스 ZIP 파일을 선택해 주세요.");
        if (exts.length === 0) return alert("점검할 파일 유형을 하나 이상 골라 주세요.");

        const formData = new FormData();
        formData.append("scanNm", scanNm.trim());
        formData.append("fileExts", exts.join(","));
        formData.append("file", file);
        setStarting(true);
        apiCall.upload("/secure/scan", formData, () => {
            setStarting(false);
            setScanNm("");
            setFile(null);
            if (fileRef.current) fileRef.current.value = "";
            setTab("scan");
            loadScans();
        }, (err) => {
            setStarting(false);
            onApiError(err);
        });
    }

    function deleteScan(scan) {
        if (!confirm(`'${scan.scanNm}' 점검 결과를 삭제할까요?`)) return;
        apiCall.delete(`/secure/scan?scanSn=${scan.scanSn}`, {}, loadScans, onApiError);
    }

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>시큐어코딩 점검</h1>
                    <p>프로젝트별 소스 ZIP 을 올리면 1차 line rule 점검을 비동기로 실행합니다. 결과에서 오탐을 처리하면 다음 점검부터 같은 줄은 자동으로 오탐 처리됩니다.</p>
                </div>

                {/* ───────── 점검 요청 ───────── */}
                <div className="card sec-form">
                    <div className="sec-form-grid">
                        <div>
                            <label className="search-label">프로젝트</label>
                            <select className="topbar-select sec-select" value={projectId ?? ""}
                                    onChange={(e) => storeProject.select(e.target.value || null)}>
                                {projectList.map((p) => <option key={p.projectId} value={p.projectId}>{p.projectNm}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="search-label" htmlFor="sec-nm">점검명</label>
                            <input id="sec-nm" className="sec-input" value={scanNm} placeholder="ex: sample-project"
                                   maxLength={200} onChange={(e) => setScanNm(e.target.value)}/>
                        </div>
                        <div>
                            <label className="search-label" htmlFor="sec-file">소스 ZIP</label>
                            <input id="sec-file" ref={fileRef} className="sec-input sec-file" type="file" accept=".zip"
                                   onChange={(e) => setFile(e.target.files?.[0] ?? null)}/>
                        </div>
                        <div>
                            <span className="search-label">점검 파일 유형</span>
                            <div className="sec-exts">
                                {FILE_EXTS.map((ext) => (
                                    <label key={ext} className="std-check-label">
                                        <input type="checkbox" checked={exts.includes(ext)} onChange={() => toggleExt(ext)}/> .{ext}
                                    </label>
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="sec-form-foot">
                        {file && <span className="std-sub">{file.name} · {(file.size / 1024 / 1024).toFixed(1)}MB (최대 300MB)</span>}
                        <button className="btn-write" disabled={starting} onClick={start}>{starting ? "업로드 중…" : "점검 시작"}</button>
                    </div>
                </div>

                {/* ───────── 탭 ───────── */}
                <div className="std-tabs" role="tablist">
                    {TABS.map((t) => (
                        <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                                className={"std-tab" + (tab === t.id ? " active" : "")} onClick={() => setTab(t.id)}>
                            {t.label}
                            {t.id === "scan" && <span className="cnt">{scans.length}</span>}
                        </button>
                    ))}
                </div>

                {tab === "scan" && (
                    <ScanTable scans={scans} running={running} onRefresh={loadScans}
                               onResult={(scan) => setModal({ type: "result", scan })}
                               onFail={(scan) => setModal({ type: "fail", scan })}
                               onDelete={deleteScan}/>
                )}
                {tab === "fp" && <FpTab/>}
                {tab === "rule" && <RuleTab/>}
            </div>

            {modal?.type === "result" && <ResultModal scan={modal.scan} onClose={() => { setModal(null); loadScans(); }}/>}
            {modal?.type === "fail" && (
                <Modal title={`실패 사유 · ${modal.scan.scanNm}`} onClose={() => setModal(null)}
                       footer={<button type="button" className="chat-btn primary" onClick={() => setModal(null)}>확인</button>}>
                    <p className="chat-modal-desc">{modal.scan.fileNm} · {modal.scan.crtDt}</p>
                    <div className="std-check-msg danger sec-fail">{modal.scan.failRsn || "사유가 남아 있지 않습니다."}</div>
                </Modal>
            )}
        </div>
    );
}

/* ───────── 최근 점검 결과 ───────── */
function ScanTable({ scans, running, onRefresh, onResult, onFail, onDelete }) {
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
                    {scans.length === 0 && <tr><td colSpan={9} className="empty">점검 결과가 없습니다. 위에서 소스 ZIP 을 올려 점검을 시작하세요.</td></tr>}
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
                                    {s.sttsCd !== "WAIT" && s.sttsCd !== "RUNNING" &&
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
function ResultModal({ scan, onClose }) {
    const [filter, setFilter] = useState({ actionSe: "", fpYn: "", ruleId: "", keyword: "" });
    const [detail, setDetail] = useState(null);
    const [fpTarget, setFpTarget] = useState(null);     // 오탐 사유 입력 중인 탐지
    const [fpRsn, setFpRsn] = useState("");
    const [page, setPage] = useState(1);
    const PAGE_SIZE = 50;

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
                            {f.fpYn === "Y"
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
function FpTab() {
    const [keyword, setKeyword] = useState("");
    const [rows, setRows] = useState([]);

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
                <div className="btn-left std-sub">오탐으로 등록한 (룰 · 파일 · 줄 내용) 은 다음 점검부터 자동으로 오탐 처리됩니다. {rows.length}건</div>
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
                            <td className="center"><button type="button" className="chat-btn danger" onClick={() => release(r)}>해제</button></td>
                        </tr>
                    ))}
                    </tbody>
                </table>
            </div>
        </>
    );
}

/* ───────── 룰 관리 (모든 프로젝트 공통) ───────── */
function RuleTab() {
    const [rules, setRules] = useState([]);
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
                <div className="btn-left std-sub">한 줄 정규식 룰입니다. 사용을 끄면 다음 점검부터 적용하지 않습니다. (모든 프로젝트 공통)</div>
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
                                    <input type="checkbox" checked={r.useYn === "Y"} onChange={() => toggle(r)}/>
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
