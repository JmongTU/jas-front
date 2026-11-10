import storeMenu from "@/js/store/store-menu.js";
import storeProject from "@/js/store/store-project.js";
import {useLocation} from "react-router-dom";
import { menuTitle } from "@/js/default-menu.js";
import NtfBell from "@/components/main/NtfBell.jsx";

export default function SideBar() {
    const location = useLocation();
    const menuList = storeMenu.getMenuList();
    const projectList = storeProject.useProjectList();
    const selectedProjectId = storeProject.useSelectedProjectId();

    return (
        <div className="topbar">
            <div className="page-title">{menuTitle(location.pathname, menuList)}</div>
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
            <NtfBell/>
        </div>
    )
}
