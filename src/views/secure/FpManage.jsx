import { useState } from "react";
import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { FpPanel, FpReqPanel } from "@/components/secure/SecureParts.jsx";

/* 소스 보안 > 오탐 관리 (관리자)
   - 오탐 신청 : 사용자가 점검 결과에서 낸 오탐 신청을 승인 · 반려한다. 승인하면 오탐으로 등록된다
   - 등록된 오탐 : 선택한 프로젝트에서 오탐으로 등록한 (룰 · 파일 · 줄 내용) 목록, 해제 */
const TABS = [
    { id: "req", label: "오탐 신청" },
    { id: "fp", label: "등록된 오탐" },
];

export default function FpManage() {
    const [tab, setTab] = useState("req");
    const [reloadKey, setReloadKey] = useState(0);

    return (
        <ProjectRequired title="오탐 관리">
            <div className="main">
                <div className="content">
                    <div className="board-title">
                        <h1>오탐 관리</h1>
                        <p>사용자가 신청한 오탐을 승인 · 반려하고, 등록된 오탐을 관리합니다. 같은 룰 · 파일 · 줄 내용은 다음 점검부터 자동으로 오탐 처리되고, 해제하면 다시 탐지로 집계됩니다.</p>
                    </div>
                    <div className="std-tabs" role="tablist">
                        {TABS.map((t) => (
                            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id}
                                    className={"std-tab" + (tab === t.id ? " active" : "")} onClick={() => setTab(t.id)}>
                                {t.label}
                            </button>
                        ))}
                    </div>
                    {tab === "req"
                        ? <FpReqPanel onChanged={() => setReloadKey((k) => k + 1)}/>
                        : <FpPanel reloadKey={reloadKey}/>}
                </div>
            </div>
        </ProjectRequired>
    );
}
