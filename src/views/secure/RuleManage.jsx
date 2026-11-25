import { RulePanel } from "@/components/secure/SecureParts.jsx";

/* 소스 보안 > 룰 · 항목 정의 조회 : 시큐어코딩 점검 룰(보안약점 분류 · 구분 · 대상 파일 · 조치)과 사용 여부
   룰은 모든 프로젝트 공통이라 프로젝트를 고르지 않아도 된다 */
export default function RuleManage() {
    return (
        <div className="main">
            <div className="content">
                <div className="board-title">
                    <h1>룰 · 항목 정의 조회</h1>
                    <p>시큐어코딩 점검에 쓰는 한 줄 정규식 룰과 보안약점 분류입니다. 사용을 끄면 다음 점검부터 적용하지 않습니다. (모든 프로젝트 공통)</p>
                </div>
                <RulePanel/>
            </div>
        </div>
    );
}
