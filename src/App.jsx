import { BrowserRouter, Routes, Route } from 'react-router-dom'
import GlobalRouter from '@/js/router.js'
import { store } from '@/js/store.js';
import Login from '@/views/main/Login.jsx'

export default function App() {
    const menuList = store((state) => state.data['menuList']) || [];
    const defaultMenuList = [
        <Route path="/" element={<Login/>}/>
    ]

    return (
        <BrowserRouter>
            <GlobalRouter>
                <Routes>
                    {defaultMenuList}
                    {
                        menuList.map((item) => (
                            <Route path={item.menuUrl} element={ import(`@/views${item.menuUrl}.jsx`) }/>
                        ))
                    }
                </Routes>
            </GlobalRouter>
        </BrowserRouter>
    )
}