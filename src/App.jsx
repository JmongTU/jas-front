import { BrowserRouter, Routes, Route } from 'react-router-dom'
import GlobalRouter from '@/js/router.js'
import storeMenu from '@/js/store/store-menu.js';
import Login from '@/views/main/Login.jsx'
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

function lazyPage(menuUrl) {
    const path = `/src/views${menuUrl}.jsx`;
    const loader = pages[path];
    if (!loader) return null;
    return lazy(loader);
}

export const defaultMenuList = [
    <Route key="/" path="/" element={<Login/>}/>,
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
                                const Page = lazyPage(item.menuUrl);
                                if (!Page) return null;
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