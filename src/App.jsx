import { BrowserRouter, Routes, Route } from 'react-router-dom'
import GlobalRouter from '@/js/router.js'
import storeMenu from '@/js/store/store-menu.js';
import JasMain from '@/views/main/JasMain.jsx'
import Layout from '@/components/main/Layout.jsx'
import PageErrorBoundary from '@/components/main/PageErrorBoundary.jsx'
import useScript from '@/js/useScript.js'
import { COMMON_MENUS, NOT_MENU_VIEWS } from '@/js/default-menu.js'
import { Suspense, lazy } from 'react';

const pages = import.meta.glob('@/views/**/*.jsx');

// 메뉴관리 '화면 컴포넌트' 선택지 (/src/views/system/MenuManage.jsx → /system/MenuManage)
export const viewPathList = Object.keys(pages)
    .map((path) => path.replace(/^\/src\/views/, '').replace(/\.jsx$/, ''))
    .filter((path) => !NOT_MENU_VIEWS.includes(path))
    .sort();

// 렌더마다 lazy() 를 새로 만들면 메뉴 store 가 갱신될 때 화면이 다시 마운트되므로 경로별로 캐시
const pageCache = new Map();

function lazyPage(menuUrl) {
    if (!pageCache.has(menuUrl)) {
        const loader = pages[`/src/views${menuUrl}.jsx`];
        // 파일이 비어 있거나 default export 가 컴포넌트가 아니면 lazy 가 렌더링 중 오류를 내므로 '화면 준비 중' 으로 대체
        pageCache.set(menuUrl, loader
            ? lazy(() => loader().then((module) => (typeof module.default === 'function' ? module : { default: PageNotReady })))
            : PageNotReady);
    }
    return pageCache.get(menuUrl);
}

// 메뉴는 등록됐지만 화면 파일(src/views/...)이 아직 없거나 비어 있는 경우
function PageNotReady() {
    return (
        <div className="main">
            <div className="content">
                <div className="board-title">
                    <h1>화면 준비 중</h1>
                    <p>메뉴는 등록되어 있지만 화면이 아직 개발되지 않았습니다.</p>
                </div>
            </div>
        </div>
    );
}

// 레이아웃 안 화면 라우트 : 메뉴(권한) 화면과 공통 화면이 같은 방식으로 그려진다 (지연 로딩 + 화면 오류 격리)
function pageRoute(menuUrl) {
    const Page = lazyPage(menuUrl);
    return (
        <Route
            key={menuUrl}
            path={menuUrl}
            element={
                <PageErrorBoundary>
                    <Suspense fallback={<div>로딩중…</div>}>
                        <Page />
                    </Suspense>
                </PageErrorBoundary>
            }
        />
    );
}

export default function App() {
    const menuList = storeMenu.getMenuList();
    // 공통 화면 경로가 메뉴로도 등록돼 있으면 라우트가 두 번 생기지 않게 한 번만
    const menuUrls = [...new Set([
        ...COMMON_MENUS.map((m) => m.menuUrl),
        ...menuList.map((m) => m.menuUrl).filter(Boolean),
    ])];
    // useScript('/src/js/api-call.js');

    return (
        <BrowserRouter>
            <GlobalRouter>
                <Routes>
                    <Route path="/" element={<JasMain/>}/>
                    <Route element={<Layout />}>
                        {menuUrls.map(pageRoute)}
                    </Route>
                </Routes>
            </GlobalRouter>
        </BrowserRouter>
    )
}