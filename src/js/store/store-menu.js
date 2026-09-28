import {store} from '@/js/store/store.js'

export default {
    getMenuList: function () {
        return store((state) => state.data.menuList) || [];
    },
    getMenuTreeList: function () {
        return store((state) => state.data.menuTreeList) || [];
    },
    getMenuInfo: function (pathname) {
        const menuList = this.getMenuList();
        return menuList.find((item) => item.menuUrl === pathname);
    },
};