import { BrowserRouter, Routes, Route } from 'react-router-dom'
import GlobalRouter from '@/js/router.js'
import { store } from '@/js/store.js';
import Login from '@/views/main/Login.jsx'
import Home from '@/views/main/Home.jsx'
import SideBar from '@/components/main/SideBar.jsx'
import useScript from '@/js/useScript.js'


export const defaultMenuList = [
    <Route key="/" path="/" element={<Login/>}/>,
];

export const defaultLayoutMenuList = [
    <Route key="/home" path="/home" element={<Home/>}/>
];



export default function App() {
    const menuList = store.getState().get('menuList') || [];

    // useScript('/src/js/api-call.js');

    return (
        <BrowserRouter>
            <GlobalRouter>
                <Routes>
                    {defaultMenuList}
                    <Route element={<SideBar />}>
                        {defaultLayoutMenuList}
                        {/*{*/}
                        {/*    menuList.map((item) => (*/}
                        {/*        <Route path={item.menuUrl} element={ import(`@/views${item.menuUrl}.jsx`) }/>*/}
                        {/*    ))*/}
                        {/*}*/}
                    </Route>
                </Routes>
            </GlobalRouter>
        </BrowserRouter>
    )
}