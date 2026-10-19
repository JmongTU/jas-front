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