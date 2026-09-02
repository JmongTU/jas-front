import { store } from '@/js/store.js'

export default {
    getUserId: function () {
        return store.getState().get('userInfo')?.userId ?? null;
    },
    hasLogin: function () {
        return !!store.getState().get('userInfo')?.userId;
    }

}