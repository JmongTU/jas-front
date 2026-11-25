import { useState } from "react";
import { useNavigate } from "react-router-dom";
import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { FailModal, ResultModal, ScanTable } from "@/components/secure/SecureParts.jsx";
import { scanSttsOptions, useScans } from "@/js/secure.js";

/* =========================================================
   소스 보안 > 점검 결과 조회
   - 선택한 프로젝트의 점검 목록 (최근 200건) : 상태 · 점검명으로 거른다
   - 결과 보기 : 룰별 건수, 탐지 목록, 오탐 처리 / 실패 사유 / 삭제
   ========================================================= */
export default function ScanResult() {
    return <ProjectRequired title="점검 결과 조회"><ScanResultView/></ProjectRequired>;
}

function ScanResultView() {
    const navigate = useNavigate();
    const { scans, running, reload, remove } = useScans();
    const [sttsCd, setSttsCd] = useState("");
    const [keyword, setKeyword] = useState("");
    const [modal, setModal] = useState(null);       // { type: 'result' | 'fail', scan }

    const kw = keyword.trim().toLowerCase();
    const rows = scans.filter((s) => (!sttsCd || s.sttsCd === sttsCd)
        && (!kw || s.scanNm.toLowerCase().includes(kw) || (s.fileNm || "").toLowerCase().includes(kw)));

    return (
        <div className="main">
            <div className="content">

                {/* ───────── 제목 영역 ───────── */}
                <div className="board-title">
                    <h1>점검 결과 조회</h1>
                    <p>선택한 프로젝트의 시큐어코딩 점검 결과를 최근 순으로 최대 200건까지 표시합니다. 완료된 점검은 결과 보기에서 탐지 목록을 보고 오탐을 처리합니다.</p>
                </div>

                {/* ───────── 검색조건 영역 ───────── */}
                <div className="board-search">
                    <div className="search-row">
                        <div>
                            <label className="search-label" htmlFor="scan-stts">상태</label>
                            <select id="scan-stts" className="form-input form-select" value={sttsCd} onChange={(e) => setSttsCd(e.target.value)}>
                                <option value="">전체 상태</option>
                                {scanSttsOptions().map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                            </select>
                        </div>
                        <div>
                            <label className="search-label" htmlFor="scan-kw">검색어</label>
                            <input id="scan-kw" className="form-input" value={keyword} placeholder="점검명 / 파일명 입력"
                                   onChange={(e) => setKeyword(e.target.value)}/>
                        </div>
                    </div>
                </div>

                <div className="sec-section-head">
                    <h2>점검 목록 <span className="std-sub">{rows.length} / {scans.length}건</span></h2>
                    <button type="button" className="btn-write" onClick={() => navigate("/secure/SecureCoding")}>+ 새 점검</button>
                </div>
                <ScanTable scans={rows} running={running} onRefresh={reload}
                           onResult={(scan) => setModal({ type: "result", scan })}
                           onFail={(scan) => setModal({ type: "fail", scan })}
                           onDelete={(scan) => remove(scan)}
                           emptyText={scans.length === 0 ? "점검 결과가 없습니다. 시큐어코딩 점검 메뉴에서 소스 ZIP 을 올려 점검을 시작하세요." : "조건에 맞는 점검이 없습니다."}/>
            </div>

            {modal?.type === "result" && <ResultModal scan={modal.scan} onClose={() => { setModal(null); reload(); }}/>}
            {modal?.type === "fail" && <FailModal scan={modal.scan} onClose={() => setModal(null)}/>}
        </div>
    );
}
