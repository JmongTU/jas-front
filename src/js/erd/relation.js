import { v4 as uuidv4 } from "uuid";
import { createColumn } from "@/js/erd/const.js";

/**
 * ERD 관계 처리 (순수 함수 — 화면 상태를 직접 건드리지 않고 새 nodes / edge 를 돌려준다)
 *
 *   관계(edge) : source = 부모 테이블, target = 자식 테이블
 *     edge.data = {
 *        cardinality : '1:1' | '1:N' | 'N:M',
 *        identifying : true(식별, 실선: 부모 키가 자식 PK 가 된다) | false(비식별, 점선: 일반 FK),
 *        parentOptional : true 이면 자식의 FK 가 NULL 허용 (선택적 관계),
 *        columnMap : [{ parentColumnId, childColumnId }]   // 부모 PK 컬럼 → 자식에 만들어진 FK 컬럼
 *     }
 *   N:M 은 FK 컬럼 없이 관계만 표시한다 (DDL 생성 단계에서 연결 테이블로 푼다)
 */

export const CARDINALITIES = [
    { value: '1:1', label: '1 : 1' },
    { value: '1:N', label: '1 : N' },
    { value: 'N:M', label: 'N : M' },
];

// 자동 증가 타입은 FK 에서 일반 정수 타입이 된다
const FK_TYPE = { SERIAL: 'INTEGER', BIGSERIAL: 'BIGINT', SMALLSERIAL: 'SMALLINT' };

export function fkTypeOf(type) {
    return FK_TYPE[String(type).toUpperCase()] ?? type;
}

// FK 컬럼의 PK/NN/UQ/AI 는 관계 설정이 정한다
function fkFlags(rel) {
    return {
        fk: true,
        ai: false,
        pk: rel.identifying,
        nn: rel.identifying || !rel.parentOptional,
        uq: rel.cardinality === '1:1' && !rel.identifying,
    };
}

// 부모의 PK 컬럼마다 자식에 넣을 FK 컬럼을 만든다. 자식에 같은 이름이 있으면 '부모테이블_컬럼' 으로 피한다
function buildFkColumns(parentNode, childNode, rel) {
    const taken = new Set(childNode.data.columns.map((col) => col.physicalName.toLowerCase()));
    const prefix = parentNode.id === childNode.id ? 'PARENT' : (parentNode.data.physicalName || 'PARENT');

    return parentNode.data.columns.filter((col) => col.pk).map((parentCol) => {
        const base = parentCol.physicalName || 'COLUMN';
        let name = base;
        if (taken.has(name.toLowerCase())) name = `${prefix}_${base}`;
        for (let no = 2; taken.has(name.toLowerCase()); no += 1) name = `${prefix}_${base}_${no}`;
        taken.add(name.toLowerCase());

        return {
            parentColumnId: parentCol.id,
            column: createColumn({
                physicalName: name,
                logicalName: parentCol.logicalName,
                type: fkTypeOf(parentCol.type),
                length: parentCol.length,
                ...fkFlags(rel),
            }),
        };
    });
}

function mapNode(nodes, nodeId, fn) {
    return nodes.map((n) => (n.id === nodeId ? fn(n) : n));
}

function addColumns(nodes, nodeId, columns) {
    return mapNode(nodes, nodeId, (n) => ({ ...n, data: { ...n.data, columns: [...n.data.columns, ...columns] } }));
}

function removeColumns(nodes, nodeId, columnIds) {
    const ids = new Set(columnIds);
    return mapNode(nodes, nodeId, (n) => ({ ...n, data: { ...n.data, columns: n.data.columns.filter((col) => !ids.has(col.id)) } }));
}

// 새 관계 : 자식 테이블 하단에 FK 컬럼이 자동으로 들어간다
export function createRelation(nodes, connection) {
    const parent = nodes.find((n) => n.id === connection.source);
    const child = nodes.find((n) => n.id === connection.target);
    const rel = { cardinality: '1:N', identifying: false, parentOptional: false };
    const pairs = buildFkColumns(parent, child, rel);

    return {
        nodes: addColumns(nodes, child.id, pairs.map((pair) => pair.column)),
        edge: {
            id: uuidv4(),
            type: 'relation',
            source: parent.id,
            target: child.id,
            sourceHandle: connection.sourceHandle,
            targetHandle: connection.targetHandle,
            selected: true,
            data: {
                ...rel,
                columnMap: pairs.map((pair) => ({ parentColumnId: pair.parentColumnId, childColumnId: pair.column.id })),
            },
        },
    };
}

// 관계 속성(카디널리티 / 식별 / 선택적)을 바꾸고, 자식의 FK 컬럼을 거기에 맞춘다
export function updateRelation(nodes, edge, patch) {
    const data = { ...edge.data, ...patch };
    const wasMany = edge.data.cardinality === 'N:M';
    const isMany = data.cardinality === 'N:M';

    if (isMany) data.identifying = false;
    if (data.identifying) data.parentOptional = false;   // 식별 관계의 부모는 필수

    if (!wasMany && isMany) {
        // N:M 이 되면 FK 컬럼을 걷어낸다
        const childIds = edge.data.columnMap.map((m) => m.childColumnId);
        data.columnMap = [];
        return { nodes: removeColumns(nodes, edge.target, childIds), edge: { ...edge, data } };
    }

    if (wasMany && !isMany) {
        // N:M 에서 돌아오면 FK 컬럼을 다시 만든다
        const parent = nodes.find((n) => n.id === edge.source);
        const child = nodes.find((n) => n.id === edge.target);
        const pairs = buildFkColumns(parent, child, data);
        data.columnMap = pairs.map((pair) => ({ parentColumnId: pair.parentColumnId, childColumnId: pair.column.id }));
        return { nodes: addColumns(nodes, edge.target, pairs.map((pair) => pair.column)), edge: { ...edge, data } };
    }

    if (isMany) {
        return { nodes, edge: { ...edge, data } };
    }

    // 식별/선택적/1:1 에 따라 기존 FK 컬럼의 PK / NN / UQ 만 갱신
    const childIds = new Set(data.columnMap.map((m) => m.childColumnId));
    const flags = fkFlags(data);
    return {
        nodes: mapNode(nodes, edge.target, (n) => ({
            ...n,
            data: { ...n.data, columns: n.data.columns.map((col) => (childIds.has(col.id) ? { ...col, ...flags } : col)) },
        })),
        edge: { ...edge, data },
    };
}

// 관계선의 한쪽 끝을 다른 테이블로 옮겼을 때 : 부모/자식이 바뀌므로 이전 자식의 FK 컬럼을 지우고 새 자식에 다시 만든다
//   카디널리티 / 식별 / 선택적 설정은 그대로 이어받는다
export function reconnectRelation(nodes, edge, connection) {
    const stripped = removeFkColumns(nodes, [edge]);
    const parent = stripped.find((n) => n.id === connection.source);
    const child = stripped.find((n) => n.id === connection.target);

    const data = { ...edge.data };
    if (parent.id === child.id) data.identifying = false;   // 자기 참조는 식별 관계가 될 수 없다
    if (data.identifying) data.parentOptional = false;

    const pairs = data.cardinality === 'N:M' ? [] : buildFkColumns(parent, child, data);
    data.columnMap = pairs.map((pair) => ({ parentColumnId: pair.parentColumnId, childColumnId: pair.column.id }));

    return {
        nodes: addColumns(stripped, child.id, pairs.map((pair) => pair.column)),
        edge: {
            ...edge,
            source: parent.id,
            target: child.id,
            sourceHandle: connection.sourceHandle,
            targetHandle: connection.targetHandle,
            data,
        },
    };
}

// 삭제된 관계들이 자식 테이블에 만들어 둔 FK 컬럼을 지운다 (자식 테이블이 이미 없으면 건너뜀)
export function removeFkColumns(nodes, removedEdges) {
    return removedEdges.reduce(
        (acc, edge) => removeColumns(acc, edge.target, edge.data.columnMap.map((m) => m.childColumnId)),
        nodes,
    );
}

// 부모 PK 컬럼의 타입/길이가 바뀌면 자식 FK 컬럼도 같이 바꾼다
export function propagateParentType(nodes, edges, parentColumnId, patch) {
    if (!('type' in patch) && !('length' in patch)) return nodes;

    return edges.reduce((acc, edge) => {
        const childIds = new Set(edge.data.columnMap.filter((m) => m.parentColumnId === parentColumnId).map((m) => m.childColumnId));
        if (childIds.size === 0) return acc;

        return mapNode(acc, edge.target, (n) => ({
            ...n,
            data: {
                ...n.data,
                columns: n.data.columns.map((col) => {
                    if (!childIds.has(col.id)) return col;
                    const next = { ...col };
                    if ('type' in patch) next.type = fkTypeOf(patch.type);
                    if ('length' in patch) next.length = patch.length;
                    return next;
                }),
            },
        }));
    }, nodes);
}

// 컬럼이 어떤 관계에서 쓰이는지 : 부모 키로 쓰이는지 / 자식 FK 로 만들어졌는지
export function columnRelationUse(edges, columnId) {
    return {
        asParent: edges.some((e) => e.data.columnMap.some((m) => m.parentColumnId === columnId)),
        asChild: edges.some((e) => e.data.columnMap.some((m) => m.childColumnId === columnId)),
    };
}
