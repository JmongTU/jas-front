import { Outlet } from "react-router-dom";
import SideBar from "@/components/main/SideBar.jsx"
import TopMenu from "@/components/main/TopMenu.jsx"

export default function Layout() {
    return (
        <div className="page-home">
            <SideBar />
            <div className="main">
                <TopMenu />
                <Outlet />
            </div>
        </div>
    );
}