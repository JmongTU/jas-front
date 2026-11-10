import ProjectRequired from "@/components/std/ProjectRequired.jsx";
import { FpPanel } from "@/components/secure/SecureParts.jsx";

/* 소스 보안 > 오탐 관리 : 선택한 프로젝트에서 오탐으로 등록한 (룰 · 파일 · 줄 내용) 목록, 해제 */
export default function FpManage() {
    return (
        <ProjectRequired title="오탐 관리">
            <div className="main">
                <div className="content">
                    <div className="board-title">
                        <h1>오탐 관리</h1>
                        <p>점검 결과에서 오탐으로 등록한 탐지입니다. 같은 룰 · 파일 · 줄 내용은 다음 점검부터 자동으로 오탐 처리되고, 해제하면 다시 탐지로 집계됩니다.</p>
                    </div>
                    <FpPanel/>
                </div>
            </div>
        </ProjectRequired>
    );
}
