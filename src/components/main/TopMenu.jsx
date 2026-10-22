import storeMenu from "@/js/store/store-menu.js";
import storeProject from "@/js/store/store-project.js";
import {useLocation} from "react-router-dom";
// 메뉴에 등록되지 않은 고정 화면의 제목
const DEFAULT_TITLES = {
    '/main/MyPage': '마이페이지',
};

export default function SideBar() {
    const location = useLocation();
    const menuInfo = storeMenu.getMenuInfo(location.pathname);
    const projectList = storeProject.useProjectList();
    const selectedProjectId = storeProject.useSelectedProjectId();

    return (
        <div className="topbar">
            <div className="page-title">{menuInfo?.menuNm ?? DEFAULT_TITLES[location.pathname] ?? ''}</div>
            <div className="topbar-project">
                <select
                    className="topbar-select"
                    value={selectedProjectId ?? ""}
                    onChange={(e) => {
                        const project = projectList.find((p) => String(p.projectId) === e.target.value);
                        storeProject.select(project ? project.projectId : null);
                    }}
                >
                    <option value="">프로젝트 선택</option>
                    {projectList.map((project) => (
                        <option key={project.projectId} value={project.projectId}>{project.projectNm}</option>
                    ))}
                </select>
                <button className="icon-btn" title="프로젝트 목록 다시 불러오기" onClick={() => storeProject.reload()}>↻</button>
            </div>
            <button className="icon-btn" title="알림">🔔</button>
        </div>
    )
}
