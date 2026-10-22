import { store } from '@/js/store/store.js'

export default {
    getUserId: function () {
        return store.getState().get('userInfo')?.userId ?? null;
    },

    hasLogin: function () {
        return !!store.getState().get('userInfo')?.userId;
    },

    getToken: function () {
        return store.getState().get('token') ?? null;
    },

    setSession: function (object) {
        this.setMenu(object);
        this.setCode(object);
        this.setProject(object);
        store.getState().set("userInfo", object?.userInfo);
        store.getState().set("token", object?.token);

    },

    setMenu: function (object) {
        store.getState().set("menuList", object?.menuList);
        store.getState().set("menuTreeList", object?.menuTreeList);
    },

    setCode: function (object) {
        store.getState().set("codeList", object?.codeList);
    },

    // 내가 속한 프로젝트 목록 저장. 선택해 둔 프로젝트가 목록에 없어졌으면 선택을 해제한다
    setProject: function (object) {
        const projectList = object?.projectList || [];
        store.getState().set("projectList", projectList);

        const selectedProjectId = store.getState().get("selectedProjectId");
        if (selectedProjectId != null && !projectList.some((p) => String(p.projectId) === String(selectedProjectId))) {
            store.getState().set("selectedProjectId", null);
        }
    },

    // 마이페이지에서 이름을 바꾼 경우 사이드바 표시용 세션 정보도 갱신
    setUserNm: function (userNm) {
        const userInfo = store.getState().get('userInfo') || {};
        store.getState().set('userInfo', { ...userInfo, userNm });
    },

    // 로그아웃 : 로그인 정보 / 토큰 / 메뉴 / 코드를 모두 비운다
    clear: function () {
        store.getState().removeAll();
    },

    getUseInfo: function() {
        return store.getState().get('userInfo') || {};
    }
}