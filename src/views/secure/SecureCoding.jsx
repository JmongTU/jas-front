import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import storeMenu from "@/js/store/store-menu.js";
import apiCall from "@/js/api-call.js";
import storeProject from "@/js/store/store-project.js";
import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { FailModal, ResultModal, ScanTable } from "@/components/secure/SecureParts.jsx";
import { FILE_EXTS, onApiError, useScans } from "@/js/secure.js";

/* =========================================================
   소스 보안 > 시큐어코딩 점검
   - 프로젝트별 소스 ZIP 업로드 → 서버에서 비동기로 1차 line rule 점검 (진행 중이면 3초마다 상태 갱신)
   - 아래에는 최근 점검 5건만 보여 주고, 전체 목록은 점검 결과 조회 메뉴에서 본다
   ========================================================= */
const RECENT_CNT = 5;

export default function SecureCoding() {
    return <ProjectRequired title="시큐어코딩 점검"><SecureCodingView/></ProjectRequired>;
}

function SecureCodingView() {
    const navigate = useNavigate();
    const projectId = storeProject.useSelectedProjectId();
    const projectList = storeProject.useProjectList();
    const { scans, running, reload, remove } = useScans();
    const [scanNm, setScanNm] = useState("");
    const [file, setFile] = useState(null);
    const [exts, setExts] = useState(FILE_EXTS);
    const [starting, setStarting] = useState(false);
    const [modal, setModal] = useState(null);       // { type: 'result' | 'fail', scan }
    const fileRef = useRef(null);
    const canScan = storeMenu.hasAuth(["C"]);    // 점검 시작은 등록(C) 권한
    const canResult = storeMenu.hasAuth(["R"], "/secure/ScanResult");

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
            reload();
        }, (err) => {
            setStarting(false);
            onApiError(err);
        });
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
                        {!canScan && <span className="std-sub">점검을 시작할 권한이 없습니다. 관리자에게 요청해 주세요.</span>}
                        {file && <span className="std-sub">{file.name} · {(file.size / 1024 / 1024).toFixed(1)}MB (최대 300MB)</span>}
                        <button className="btn-write" disabled={starting || !canScan} onClick={start}>{starting ? "업로드 중…" : "점검 시작"}</button>
                    </div>
                </div>

                {/* ───────── 최근 점검 ───────── */}
                <div className="sec-section-head">
                    <h2>최근 점검 <span className="std-sub">{Math.min(scans.length, RECENT_CNT)} / {scans.length}건</span></h2>
                    {/* 점검 결과 조회 메뉴는 관리자만 (일반 사용자는 이 화면의 최근 점검에서 결과를 본다) */}
                    {canResult && <button type="button" className="btn-reset" onClick={() => navigate("/secure/ScanResult")}>전체 결과 보기 ›</button>}
                </div>
                <ScanTable scans={scans.slice(0, RECENT_CNT)} running={running} onRefresh={reload}
                           onResult={(scan) => setModal({ type: "result", scan })}
                           onFail={(scan) => setModal({ type: "fail", scan })}
                           onDelete={(scan) => remove(scan)}
                           emptyText="점검 결과가 없습니다. 위에서 소스 ZIP 을 올려 점검을 시작하세요."/>
            </div>

            {modal?.type === "result" && <ResultModal scan={modal.scan} onClose={() => { setModal(null); reload(); }}/>}
            {modal?.type === "fail" && <FailModal scan={modal.scan} onClose={() => setModal(null)}/>}
        </div>
    );
}
