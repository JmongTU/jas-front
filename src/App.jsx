import { BrowserRouter, Routes, Route } from 'react-router-dom'
import GlobalRouter from '@/js/router.js'
import storeMenu from '@/js/store/store-menu.js';
import JasMain from '@/views/main/JasMain.jsx'
import Home from '@/views/main/Home.jsx'
import Layout from '@/components/main/Layout.jsx'
import useScript from '@/js/useScript.js'
import { Suspense, lazy } from 'react';

const pages = import.meta.glob('@/views/**/*.jsx');

// 메뉴관리 '화면 컴포넌트' 선택지 (/src/views/system/MenuManage.jsx → /system/MenuManage)
export const viewPathList = Object.keys(pages)
    .map((path) => path.replace(/^\/src\/views/, '').replace(/\.jsx$/, ''))
    .filter((path) => path !== '/main/Login')
    .sort();

// 렌더마다 lazy() 를 새로 만들면 메뉴 store 가 갱신될 때 화면이 다시 마운트되므로 경로별로 캐시
const pageCache = new Map();

function lazyPage(menuUrl) {
    if (!pageCache.has(menuUrl)) {
        const loader = pages[`/src/views${menuUrl}.jsx`];
        pageCache.set(menuUrl, loader ? lazy(loader) : PageNotReady);
    }
    return pageCache.get(menuUrl);
}

// 메뉴는 등록됐지만 화면 파일(src/views/...)이 아직 없는 경우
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

export const defaultMenuList = [
    <Route key="/" path="/" element={<JasMain/>}/>,
];

export const defaultLayoutMenuList = [
    <Route key="/main/Home" path="/main/Home" element={<Home/>}/>
];



export default function App() {
    const menuList = storeMenu.getMenuList();
    // useScript('/src/js/api-call.js');

    return (
        <BrowserRouter>
            <GlobalRouter>
                <Routes>
                    {defaultMenuList}
                    <Route element={<Layout />}>
                        {
                            menuList.map((item) => {
                                if (!item.menuUrl) return null;
                                const Page = lazyPage(item.menuUrl);
                                return (
                                    <Route
                                        key={item.menuUrl}
                                        path={item.menuUrl}
                                        element={
                                            <Suspense fallback={<div>로딩중…</div>}>
                                                <Page />
                                            </Suspense>
                                        }
                                    />
                                );
                            })
                        }
                    </Route>
                </Routes>
            </GlobalRouter>
        </BrowserRouter>
    )
}