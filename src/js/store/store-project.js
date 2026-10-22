import { store } from '@/js/store/store.js'
import storeSession from '@/js/store/store-session.js'
import apiCall from '@/js/api-call.js'

// 로그인 시 받아 둔 "내가 속한 프로젝트" 목록과 상단에서 선택한 프로젝트 (세션 저장)
//   projectList : [{ projectId, projectNm, statusCd }]
//   selectedProjectId : 선택한 프로젝트 ID (없으면 null)
export default {
    // 컴포넌트 렌더 중에 호출 (store 구독 → 값이 바뀌면 자동으로 다시 그려진다)
    useProjectList: function () {
        return store((state) => state.data.projectList) || [];
    },

    useSelectedProjectId: function () {
        return store((state) => state.data.selectedProjectId) ?? null;
    },

    // 렌더 밖에서 읽을 때 (어느 화면에서든 사용 가능)
    getProjectList: function () {
        return store.getState().get('projectList') || [];
    },

    getSelectedProjectId: function () {
        return store.getState().get('selectedProjectId') ?? null;
    },

    getSelectedProject: function () {
        const projectId = this.getSelectedProjectId();
        return this.getProjectList().find((p) => String(p.projectId) === String(projectId)) ?? null;
    },

    select: function (projectId) {
        store.getState().set('selectedProjectId', projectId ?? null);
    },

    // 서버에서 내가 속한 프로젝트 목록을 다시 받아 세션에 저장
    reload: function () {
        apiCall.get('/project/session', {},
            (res) => storeSession.setProject(res),
            () => alert('프로젝트 목록을 불러오는 중 에러가 발생하였습니다.'),
        );
    },
};
