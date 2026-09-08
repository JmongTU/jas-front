import {store} from '@/js/store/store.js'

export default {
    getMenuList: function () {
        return store((state) => state.data.menuList) || [];
    },
    getMenuInfo: function (pathname) {
        const menuList = this.getMenuList();
        return menuList.find((item) => item.menuUrl === pathname);
    },
};