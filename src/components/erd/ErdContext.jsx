import { createContext, useContext } from "react";

// 테이블 노드(TableNode)가 편집 동작(이름/컬럼 수정, 컬럼 추가·삭제)을 부를 때 쓰는 통로
//   nodeTypes 는 컴포넌트 밖에 고정해야 하므로, 노드 안에서는 props 대신 Context 로 동작을 받는다
export const ErdContext = createContext(null);

export function useErd() {
    return useContext(ErdContext);
}
