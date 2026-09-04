
export default function Home() {
    return (
        <div className="page-home">
        <aside className="sidebar">
            <div className="logo">
                <span className="mark">🌿</span>
                <span>Leaf</span>
            </div>

            <div className="nav-label">메뉴</div>
            <a className="nav-item active"><span className="ic">🏠</span> 홈</a>
            <a className="nav-item"><span className="ic">📊</span> 대시보드</a>
            <a className="nav-item"><span className="ic">📁</span> 프로젝트 <span className="badge">4</span></a>
            <a className="nav-item"><span className="ic">✅</span> 할 일</a>
            <a className="nav-item"><span className="ic">📅</span> 캘린더</a>

            <div className="nav-label">워크스페이스</div>
            <a className="nav-item"><span className="ic">👥</span> 팀</a>
            <a className="nav-item"><span className="ic">💬</span> 메시지 <span className="badge">2</span></a>
            <a className="nav-item"><span className="ic">⚙️</span> 설정</a>

            <div className="sidebar-foot">
                <div className="user">
                    <div className="avatar">유</div>
                    <div>
                        <div className="name">유저님</div>
                        <div className="mail">user@example.com</div>
                    </div>
                </div>
            </div>
        </aside>

        <div className="main">
            <div className="topbar">
                <div className="page-title">홈</div>
                <div className="search">
                    <span className="ic">🔍</span>
                    <input type="text" placeholder="검색..." />
                </div>
                <button className="icon-btn" title="알림">🔔</button>
                <button className="icon-btn" title="새로 만들기">＋</button>
            </div>

            <div className="content">
                <div className="greet">
                    <h1>안녕하세요, 유저님 👋</h1>
                    <p>오늘의 작업 현황을 한눈에 확인해 보세요.</p>
                </div>

                <div className="stats">
                    <div className="card">
                        <div className="stat-top"><div className="stat-ic">📁</div><span className="stat-trend">+12%</span></div>
                        <div className="stat-num">24</div>
                        <div className="stat-label">진행 중 프로젝트</div>
                    </div>
                    <div className="card">
                        <div className="stat-top"><div className="stat-ic">✅</div><span className="stat-trend">+8%</span></div>
                        <div className="stat-num">148</div>
                        <div className="stat-label">완료한 할 일</div>
                    </div>
                    <div className="card">
                        <div className="stat-top"><div className="stat-ic">⏳</div><span className="stat-trend down">-3%</span></div>
                        <div className="stat-num">12</div>
                        <div className="stat-label">대기 중 항목</div>
                    </div>
                    <div className="card">
                        <div className="stat-top"><div className="stat-ic">👥</div><span className="stat-trend">+5%</span></div>
                        <div className="stat-num">8</div>
                        <div className="stat-label">팀 멤버</div>
                    </div>
                </div>

                <div className="grid2">
                    <div className="card">
                        <div className="panel-head">
                            <h3>주간 활동</h3>
                            <a href="#">리포트 보기</a>
                        </div>
                        <div className="chart">
                            <div className="bar-col"><div className="bar" style={{ height: '45%' }}></div><span className="bar-lbl">월</span></div>
                            <div className="bar-col"><div className="bar" style={{ height: '70%' }}></div><span className="bar-lbl">화</span></div>
                            <div className="bar-col"><div className="bar" style={{ height: '55%' }}></div><span className="bar-lbl">수</span></div>
                            <div className="bar-col"><div className="bar hi" style={{ height: '90%' }}></div><span className="bar-lbl">목</span></div>
                            <div className="bar-col"><div className="bar" style={{ height: '65%' }}></div><span className="bar-lbl">금</span></div>
                            <div className="bar-col"><div className="bar" style={{ height: '35%' }}></div><span className="bar-lbl">토</span></div>
                            <div className="bar-col"><div className="bar" style={{ height: '25%' }}></div><span className="bar-lbl">일</span></div>
                        </div>
                    </div>

                    <div className="card">
                        <div className="panel-head">
                            <h3>최근 활동</h3>
                            <a href="#">전체</a>
                        </div>
                        <div className="activity">
                            <div className="act-item">
                                <div className="act-dot">✅</div>
                                <div><div className="act-txt"><b>디자인 검토</b> 완료</div><div className="act-time">10분 전</div></div>
                            </div>
                            <div className="act-item">
                                <div className="act-dot">💬</div>
                                <div><div className="act-txt">새 댓글 <b>3개</b></div><div className="act-time">1시간 전</div></div>
                            </div>
                            <div className="act-item">
                                <div className="act-dot">📁</div>
                                <div><div className="act-txt"><b>신규 프로젝트</b> 생성</div><div className="act-time">3시간 전</div></div>
                            </div>
                            <div className="act-item">
                                <div className="act-dot">👤</div>
                                <div><div className="act-txt"><b>김OO</b>님 참여</div><div className="act-time">어제</div></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
        </div>
    );
}