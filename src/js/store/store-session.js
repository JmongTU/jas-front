import { store } from '@/js/store/store.js'

export default {
    getUserId: function () {
        return store.getState().get('userInfo')?.userId ?? null;
    },

    hasLogin: function () {
        return !!store.getState().get('userInfo')?.userId;
    },

    getToken: function () {
        return store.getState().get('userInfo')?.token ?? null;
    },

    setSession: function (object) {
        store.getState().set("menuList", object?.menuList);
        store.getState().set("userInfo", object?.userInfo);
    },

    getUseInfo: function() {
        return store.getState().get('userInfo') || {};
    }
}