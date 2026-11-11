import { v4 as uuidv4 } from "uuid";

/**
 * 읽어 낸 DDL(parseDdl 결과)을 지금 ERD 에 합쳐 저장할 내용으로 만든다
 *   - 이름(대소문자 무시)이 같은 테이블이 ERD 에 없으면 NEW (새로 추가)
 *   - 있으면 컬럼 내용을 비교해서 같으면 SAME, 다르면 CHANGED. overwrite 옵션이 켜져 있으면 CHANGED 를 DDL 내용으로 바꾼다
 *     (바꿀 때도 테이블 / 컬럼 id, 위치, 주제 영역은 그대로 두어서 기존 관계가 끊기지 않게 한다)
 *   - DDL 의 FK 는 관계로 만들고, 이미 같은 관계가 있으면 건너뛴다
 *   결과는 서버 저장 형식({ tables, relations, subjects })이다.
 */

const lower = (v) => String(v ?? '').toLowerCase();
const yn = (flag) => (flag ? 'Y' : 'N');
const text = (v) => (v == null ? '' : String(v));

// 테이블 한 개의 컬럼 내용을 비교하려고 문자열로 만든다 (id 는 빼고, 이름 순서대로)
function columnSignature(col) {
    return [lower(col.name), lower(col.type), text(col.len), yn(col.pk), yn(col.nn), yn(col.uq), yn(col.ai), text(col.def), text(col.comment)].join('|');
}

function existingSignature(col) {
    return [lower(col.columnNm), lower(col.dataType), text(col.dataLen), col.pkYn ?? 'N', col.nnYn ?? 'N', col.uqYn ?? 'N', col.aiYn ?? 'N', text(col.defaultVal), text(col.columnLgcNm)].join('|');
}

function toServerColumn(col, columnId) {
    return {
        columnId,
        columnNm: col.name,
        columnLgcNm: col.comment ?? '',
        columnDc: '',
        dataType: col.type,
        dataLen: col.len ?? '',
        pkYn: yn(col.pk),
        nnYn: yn(col.pk || col.nn),
        uqYn: yn(col.uq),
        aiYn: yn(col.ai),
        fkYn: 'N',
        defaultVal: col.def ?? '',
    };
}

// 새 테이블을 놓을 자리 : 지금 ERD 의 맨 아래에서 시작해 가로 3개씩 줄을 바꿔 가며 놓는다
function placeNewTables(existing) {
    const baseY = existing.length === 0
        ? 0
        : Math.max(...existing.map((t) => (t.posY ?? 0) + 90 + (t.columns ?? []).length * 30)) + 160;
    return { baseY, perRow: 3, gapX: 820 };
}

export function planImport(graph, parsed, { overwrite = false } = {}) {
    const existingTables = (graph?.tables ?? []).map((t) => ({ ...t, columns: (t.columns ?? []).map((c) => ({ ...c })) }));
    const existingRelations = (graph?.relations ?? []).map((r) => ({ ...r, columns: (r.columns ?? []).map((c) => ({ ...c })) }));
    const warnings = [...(parsed.warnings ?? [])];

    const byName = new Map(existingTables.map((t) => [lower(t.tableNm), t]));
    const items = [];                      // 화면에 보여 줄 테이블별 결과
    const newTables = [];
    const droppedColumnIds = new Set();    // 덮어쓰면서 없어진 컬럼 (그 컬럼을 쓰는 관계는 함께 뺀다)

    parsed.tables.forEach((incoming) => {
        const found = byName.get(lower(incoming.name));
        const columnCount = incoming.columns.length;

        if (!found) {
            const tableId = uuidv4();
            newTables.push({
                tableId,
                subjectId: null,
                tableNm: incoming.name,
                tableLgcNm: incoming.comment ?? '',
                tableDc: '',
                posX: 0,
                posY: 0,
                columns: incoming.columns.map((col) => toServerColumn(col, uuidv4())),
            });
            items.push({ name: incoming.name, status: 'NEW', columnCount, detail: '' });
            return;
        }

        // 이미 있는 테이블 : 컬럼 내용 비교
        const a = incoming.columns.map(columnSignature).join('\n');
        const b = [...found.columns].map(existingSignature).join('\n');
        const sameLogical = text(incoming.comment) === text(found.tableLgcNm) || !incoming.comment;
        if (a === b && sameLogical) {
            items.push({ name: incoming.name, status: 'SAME', columnCount, detail: '' });
            return;
        }

        const existingByName = new Map(found.columns.map((c) => [lower(c.columnNm), c]));
        const incomingNames = new Set(incoming.columns.map((c) => lower(c.name)));
        const added = incoming.columns.filter((c) => !existingByName.has(lower(c.name))).length;
        const removed = found.columns.filter((c) => !incomingNames.has(lower(c.columnNm))).length;
        const changed = incoming.columns.filter((c) => {
            const old = existingByName.get(lower(c.name));
            return old && columnSignature(c) !== existingSignature(old);
        }).length;
        const detail = [added && `컬럼 추가 ${added}`, changed && `변경 ${changed}`, removed && `삭제 ${removed}`].filter(Boolean).join(' · ') || '논리명 변경';

        items.push({ name: incoming.name, status: 'CHANGED', columnCount, detail, applied: overwrite });

        if (overwrite) {
            const next = incoming.columns.map((col) => {
                const old = existingByName.get(lower(col.name));
                return toServerColumn(col, old?.columnId ?? uuidv4());
            });
            found.columns.forEach((c) => {
                if (!incomingNames.has(lower(c.columnNm))) droppedColumnIds.add(c.columnId);
            });
            found.columns = next;
            if (incoming.comment) found.tableLgcNm = incoming.comment;
        }
    });

    // 새 테이블 위치
    const { baseY, perRow, gapX } = placeNewTables(existingTables);
    let rowY = baseY;
    let rowMax = 0;
    newTables.forEach((t, index) => {
        const col = index % perRow;
        if (col === 0 && index > 0) {
            rowY += rowMax + 120;
            rowMax = 0;
        }
        t.posX = col * gapX;
        t.posY = rowY;
        rowMax = Math.max(rowMax, 90 + t.columns.length * 30);
    });

    const tables = [...existingTables, ...newTables];
    const tableByName = new Map(tables.map((t) => [lower(t.tableNm), t]));

    // 덮어쓰면서 사라진 컬럼을 쓰던 기존 관계는 뺀다
    const keptRelations = existingRelations.filter((r) => {
        const broken = (r.columns ?? []).some((m) => droppedColumnIds.has(m.parentColumnId) || droppedColumnIds.has(m.childColumnId));
        if (broken) warnings.push('덮어쓰면서 없어진 컬럼을 쓰던 기존 관계 1건을 함께 뺐습니다.');
        return !broken;
    });

    // DDL 의 FK → 관계
    const newRelations = [];
    let skippedRelations = 0;
    const pairKey = (parentId, childId, pairs) => `${parentId}>${childId}:${pairs.map((p) => `${p.parentColumnId}-${p.childColumnId}`).sort().join(',')}`;
    const seen = new Set(keptRelations.map((r) => pairKey(r.parentTableId, r.childTableId, r.columns ?? [])));

    parsed.relations.forEach((rel) => {
        const parent = tableByName.get(lower(rel.parentTable));
        const child = tableByName.get(lower(rel.childTable));
        if (!parent || !child) {
            warnings.push(`FK ${rel.name || `${rel.childTable} → ${rel.parentTable}`} : ${!parent ? `부모 테이블 '${rel.parentTable}'` : `자식 테이블 '${rel.childTable}'`} 이(가) DDL 과 ERD 어디에도 없어 건너뛰었습니다.`);
            skippedRelations += 1;
            return;
        }

        const pairs = [];
        const missing = [];
        rel.childCols.forEach((childName, i) => {
            const parentName = rel.parentCols[i];
            const parentCol = parent.columns.find((c) => lower(c.columnNm) === lower(parentName));
            const childCol = child.columns.find((c) => lower(c.columnNm) === lower(childName));
            if (!parentCol) missing.push(`${parent.tableNm}.${parentName ?? '?'}`);
            if (!childCol) missing.push(`${child.tableNm}.${childName}`);
            if (parentCol && childCol) pairs.push({ parentColumnId: parentCol.columnId, childColumnId: childCol.columnId });
        });
        if (pairs.length === 0 || pairs.length !== rel.childCols.length) {
            warnings.push(`FK ${rel.name || `${rel.childTable} → ${rel.parentTable}`} : ${missing.join(', ')} 컬럼이 ERD 에 없어 건너뛰었습니다. (이미 있는 테이블이면 '덮어쓰기'를 선택하면 컬럼이 추가되어 반영됩니다)`);
            skippedRelations += 1;
            return;
        }

        const key = pairKey(parent.tableId, child.tableId, pairs);
        if (seen.has(key)) {
            skippedRelations += 1;
            return;
        }
        seen.add(key);

        // 관계 종류 추정 : 자식 FK 컬럼이 모두 자식의 PK 면 식별 관계, FK 컬럼이 자식의 PK / UNIQUE 와 같으면 1:1
        const childFkCols = pairs.map((p) => child.columns.find((c) => c.columnId === p.childColumnId));
        const childPk = child.columns.filter((c) => c.pkYn === 'Y');
        const allPk = childFkCols.every((c) => c.pkYn === 'Y');
        const sameAsPk = allPk && childPk.length === childFkCols.length;
        const oneToOne = sameAsPk || (childFkCols.length === 1 && childFkCols[0].uqYn === 'Y');

        childFkCols.forEach((c) => {
            c.fkYn = 'Y';
        });

        newRelations.push({
            relId: uuidv4(),
            parentTableId: parent.tableId,
            childTableId: child.tableId,
            sourceHandle: 'r',
            targetHandle: 'l',
            identifyingYn: yn(allPk),
            cardinalityCd: oneToOne ? '1:1' : '1:N',
            parentOptionalYn: yn(!allPk && childFkCols.some((c) => c.nnYn !== 'Y')),
            columns: pairs,
        });
    });

    const counts = (status) => items.filter((i) => i.status === status).length;
    return {
        tables,
        relations: [...keptRelations, ...newRelations],
        subjects: graph?.subjects ?? [],
        items,
        warnings,
        summary: {
            newTables: counts('NEW'),
            changedTables: counts('CHANGED'),
            sameTables: counts('SAME'),
            appliedChanges: overwrite ? counts('CHANGED') : 0,
            newRelations: newRelations.length,
            skippedRelations,
        },
    };
}
