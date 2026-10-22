import {store} from '@/js/store/store.js'

// 권한 코드 → 메뉴(menuList)의 권한 필드
const AUTH_FIELD = { C: 'cYn', R: 'rYn', U: 'uYn', D: 'dYn' };

export default {
    // 렌더 밖(이벤트 핸들러 등)에서 : 지금 화면(메뉴)에서 나열한 권한(['C','U','D'])을 모두 가지고 있는지
    hasAuth: function (codes, pathname = window.location.pathname) {
        const menuList = store.getState().get('menuList') || [];
        const menu = menuList.find((item) => item.menuUrl === pathname);
        return (codes || []).every((code) => menu?.[AUTH_FIELD[String(code).toUpperCase()]] === 'Y');
    },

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