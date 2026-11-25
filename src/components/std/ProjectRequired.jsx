import { Fragment, useEffect } from "react";
import storeProject from "@/js/store/store-project.js";

/* 표준사전 · 채팅은 프로젝트마다 다르다.
   프로젝트를 고르지 않은 채 들어오면 이 자리에서 바로 고르게 한다 (참여 프로젝트가 하나뿐이면 자동 선택).
   상단에서 프로젝트를 바꾸면 화면을 새로 그려 선택한 프로젝트 기준으로 다시 조회한다. */
export default function ProjectRequired({ title, children }) {
    const projectId = storeProject.useSelectedProjectId();
    const projectList = storeProject.useProjectList();

    useEffect(() => {
        if (projectId == null && projectList.length === 1) {
            storeProject.select(projectList[0].projectId);
        }
    }, [projectId, projectList]);

    if (projectId != null) {
        return <Fragment key={projectId}>{children}</Fragment>;
    }

    return (
        <div className="main">
            <div className="content">
                <div className="board-title">
                    <h1>{title}</h1>
                    <p>이 화면은 프로젝트마다 내용이 다릅니다. 작업할 프로젝트를 선택해 주세요.</p>
                </div>

                <div className="card project-pick">
                    <div className="project-pick-title">프로젝트 선택</div>
                    {projectList.length > 0 ? (
                        <div className="project-pick-list">
                            {projectList.map((project) => (
                                <button key={project.projectId} type="button" className="project-pick-item"
                                        onClick={() => storeProject.select(project.projectId)}>
                                    <span className="name">{project.projectNm}</span>
                                    <span className="arrow">›</span>
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="project-pick-empty">
                            참여 중인 프로젝트가 없습니다. 프로젝트 관리자에게 참여를 요청해 주세요.
                            <button type="button" className="btn-reset" onClick={() => storeProject.reload()}>↻ 다시 불러오기</button>
                        </div>
                    )}
                    <div className="std-sub">선택한 프로젝트는 상단에서 언제든 바꿀 수 있습니다.</div>
                </div>
            </div>
        </div>
    );
}
