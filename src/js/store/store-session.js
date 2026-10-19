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

    getUseInfo: function() {
        return store.getState().get('userInfo') || {};
    }
}