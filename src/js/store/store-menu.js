import { store } from '@/js/store/store.js'

export default {
    getMenuList: function () {
        return store((state) => state.data.menuList) || [];
    },
}