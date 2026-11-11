/**
 * 메뉴(T_MENU) · 권한과 관계없는 고정 화면
 *   App.jsx(라우트), router.js(접근 검사), TopMenu(제목), 메뉴관리(경로 선택지)가 모두 이 목록을 본다.
 *   (이전에는 App.jsx 의 <Route> 배열을 router.js 가 props.path 로 읽어 App ↔ router 순환 import 가 있었다)
 */

// 로그인 전 화면 (레이아웃 없음). '/' 는 로그인 · 회원가입 (JasMain)
export const PUBLIC_PATHS = ['/'];

// 로그인한 모든 사용자가 쓰는 화면 (레이아웃 안). 메뉴로 등록하지 않는다
export const COMMON_MENUS = [
    { menuUrl: '/main/MyPage', menuNm: '마이페이지' },
];

// 메뉴로 등록하면 안 되는 화면 파일 (공개 화면 · 공통 화면 · 다른 화면 안에서 쓰는 부품)
export const NOT_MENU_VIEWS = ['/main/Login', '/main/JasMain', '/main/JoinUser', ...COMMON_MENUS.map((m) => m.menuUrl)];

export const HOME_PATH = '/main/Home';

/** 로그인 후 첫 화면 : 홈 권한이 있으면 홈, 없으면 조회 가능한 첫 메뉴, 그것도 없으면 공통 화면 */
export function landingPath(menuList = []) {
    const menu = menuList.find((m) => m.menuUrl === HOME_PATH) ?? menuList.find((m) => m.menuUrl);
    return menu?.menuUrl ?? COMMON_MENUS[0].menuUrl;
}

/** 이 경로를 볼 수 있는지 : 내 메뉴 목록 또는 공통 화면 */
export function canAccess(pathname, menuList = []) {
    return menuList.some((m) => m.menuUrl === pathname) || COMMON_MENUS.some((m) => m.menuUrl === pathname);
}

/** 상단 제목 */
export function menuTitle(pathname, menuList = []) {
    return (menuList.find((m) => m.menuUrl === pathname) ?? COMMON_MENUS.find((m) => m.menuUrl === pathname))?.menuNm ?? '';
}
