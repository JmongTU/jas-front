import { subjectIdOf } from "@/js/erd/layout.js";
import { SUBJECT_COLORS } from "@/js/erd/const.js";

/**
 * ERD 편집기 데이터 ↔ 서버(T_ERD_*) 데이터 변환
 *   편집기 : nodes(테이블 'table' + 주제 영역 'subject') / edges(관계) / dialect
 *   서버   : { erdId, branchId, branchNm, mainYn, headCommitId, dbmsCd, subjects:[], tables:[{..., columns:[]}], relations:[{..., columns:[]}] }
 *            (저장 이력의 스냅샷은 브랜치 정보 없이 dbmsCd / subjects / tables / relations 만 있다)
 */

const yn = (value) => (value ? 'Y' : 'N');

// 서버 응답 → 편집기 데이터. 저장된 ERD 가 없으면 빈 편집기
export function fromServer(res) {
    const tables = res?.tables ?? [];
    const relations = res?.relations ?? [];
    const subjects = res?.subjects ?? [];

    // 주제 영역을 앞에 둔다 (배열 앞쪽일수록 아래에 그려져서 테이블이 위에 보인다)
    const subjectNodes = subjects.map((subject, index) => ({
        id: subject.subjectId,
        type: 'subject',
        position: { x: Number(subject.posX) || 0, y: Number(subject.posY) || 0 },
        width: Number(subject.width) || 800,
        height: Number(subject.height) || 440,
        zIndex: -1,
        dragHandle: '.erd-subject-head',
        data: {
            name: subject.subjectNm ?? '',
            color: subject.color || SUBJECT_COLORS[index % SUBJECT_COLORS.length],
        },
    }));

    const tableNodes = tables.map((table) => ({
        id: table.tableId,
        type: 'table',
        position: { x: Number(table.posX) || 0, y: Number(table.posY) || 0 },
        data: {
            physicalName: table.tableNm ?? '',
            logicalName: table.tableLgcNm ?? '',
            columns: (table.columns ?? []).map((col) => ({
                id: col.columnId,
                physicalName: col.columnNm ?? '',
                logicalName: col.columnLgcNm ?? '',
                type: col.dataType ?? '',
                length: col.dataLen ?? '',
                pk: col.pkYn === 'Y',
                nn: col.nnYn === 'Y',
                uq: col.uqYn === 'Y',
                ai: col.aiYn === 'Y',
                fk: col.fkYn === 'Y',
                defaultValue: col.defaultVal ?? '',
            })),
        },
    }));

    const edges = relations.map((rel) => ({
        id: rel.relId,
        type: 'relation',
        source: rel.parentTableId,
        target: rel.childTableId,
        sourceHandle: rel.sourceHandle ?? 'r',
        targetHandle: rel.targetHandle ?? 'l',
        data: {
            cardinality: rel.cardinalityCd ?? '1:N',
            identifying: rel.identifyingYn === 'Y',
            parentOptional: rel.parentOptionalYn === 'Y',
            columnMap: (rel.columns ?? []).map((m) => ({ parentColumnId: m.parentColumnId, childColumnId: m.childColumnId })),
        },
    }));

    return {
        erdId: res?.erdId ?? null,
        branchId: res?.branchId ?? null,
        branchNm: res?.branchNm ?? null,
        mainYn: res?.mainYn ?? null,
        headCommitId: res?.headCommitId ?? null,   // 이 브랜치의 끝 커밋 : 저장할 때 서버에 알려서 그 사이 다른 저장이 있었는지 확인한다
        dialect: res?.dbmsCd ? res.dbmsCd.toLowerCase() : null,
        nodes: [...subjectNodes, ...tableNodes],
        edges,
    };
}

// 편집기 데이터 → 서버로 보낼 데이터
export function toPayload({ projectId, branchId, headCommitId, dialect, nodes, edges }) {
    const tableNodes = nodes.filter((n) => n.type === 'table');
    const subjectNodes = nodes.filter((n) => n.type === 'subject');

    return {
        projectId,
        branchId,
        headCommitId,
        dbmsCd: dialect.toUpperCase(),
        subjects: subjectNodes.map((node) => ({
            subjectId: node.id,
            subjectNm: node.data.name.trim(),
            color: node.data.color,
            posX: node.position.x,
            posY: node.position.y,
            width: node.width ?? node.measured?.width,
            height: node.height ?? node.measured?.height,
        })),
        tables: tableNodes.map((node) => ({
            tableId: node.id,
            subjectId: subjectIdOf(node, subjectNodes),   // 어느 영역 안에 있는지는 저장할 때의 위치로 정한다
            tableNm: node.data.physicalName.trim(),
            tableLgcNm: node.data.logicalName,
            posX: node.position.x,
            posY: node.position.y,
            columns: node.data.columns.map((col) => ({
                columnId: col.id,
                columnNm: col.physicalName.trim(),
                columnLgcNm: col.logicalName,
                dataType: col.type.trim(),
                dataLen: col.length,
                pkYn: yn(col.pk),
                nnYn: yn(col.nn),
                uqYn: yn(col.uq),
                aiYn: yn(col.ai),
                fkYn: yn(col.fk),
                defaultVal: col.defaultValue,
            })),
        })),
        relations: edges.map((edge) => ({
            relId: edge.id,
            parentTableId: edge.source,
            childTableId: edge.target,
            sourceHandle: edge.sourceHandle,
            targetHandle: edge.targetHandle,
            identifyingYn: yn(edge.data.identifying),
            cardinalityCd: edge.data.cardinality,
            parentOptionalYn: yn(edge.data.parentOptional),
            columns: edge.data.columnMap.map((m) => ({ parentColumnId: m.parentColumnId, childColumnId: m.childColumnId })),
        })),
    };
}

// 저장 여부 비교용 : 선택/치수 같은 화면 상태는 빼고 저장되는 내용만 문자열로 만든다
export function graphSignature(nodes, edges, dialect) {
    return JSON.stringify([
        dialect,
        // 주제 영역은 크기도 저장되는 내용이다
        nodes.map((n) => (n.type === 'subject'
            ? [n.id, n.position.x, n.position.y, n.width, n.height, n.data]
            : [n.id, n.position.x, n.position.y, n.data])),
        edges.map((e) => [e.id, e.source, e.target, e.sourceHandle, e.targetHandle, e.data]),
    ]);
}

// 저장 전 확인 : 문제가 있으면 안내 문구, 없으면 null (서버에서도 같은 규칙으로 한 번 더 검사한다)
export function validateGraph(nodes) {
    const tableNames = new Set();

    for (const subject of nodes.filter((n) => n.type === 'subject')) {
        if (!subject.data.name.trim()) return '주제 영역 이름을 입력해 주세요.';
    }

    for (const node of nodes.filter((n) => n.type === 'table')) {
        const tableNm = node.data.physicalName.trim();
        if (!tableNm) return '테이블 물리명을 입력해 주세요.';
        if (tableNames.has(tableNm.toLowerCase())) return `테이블 이름이 중복되었습니다. (${tableNm})`;
        tableNames.add(tableNm.toLowerCase());

        const columnNames = new Set();
        for (const col of node.data.columns) {
            const columnNm = col.physicalName.trim();
            if (!columnNm) return `컬럼 물리명을 입력해 주세요. (${tableNm})`;
            if (!col.type.trim()) return `컬럼 타입을 입력해 주세요. (${tableNm}.${columnNm})`;
            if (columnNames.has(columnNm.toLowerCase())) return `컬럼 이름이 중복되었습니다. (${tableNm}.${columnNm})`;
            columnNames.add(columnNm.toLowerCase());
        }
    }
    return null;
}
