import { v4 as uuidv4 } from "uuid";

// 타겟 DB 별 데이터 타입 자동완성 목록
export const DIALECTS = {
    postgresql: {
        label: 'PostgreSQL',
        defaultKeyType: 'BIGINT',
        defaultTextType: 'VARCHAR',
        types: [
            'SMALLINT', 'INTEGER', 'BIGINT', 'SERIAL', 'BIGSERIAL', 'NUMERIC', 'DECIMAL', 'REAL', 'DOUBLE PRECISION',
            'BOOLEAN', 'CHAR', 'VARCHAR', 'TEXT', 'DATE', 'TIME', 'TIMESTAMP', 'TIMESTAMPTZ', 'INTERVAL',
            'UUID', 'JSON', 'JSONB', 'BYTEA', 'INET',
        ],
    },
    mysql: {
        label: 'MySQL',
        defaultKeyType: 'BIGINT',
        defaultTextType: 'VARCHAR',
        types: [
            'TINYINT', 'SMALLINT', 'MEDIUMINT', 'INT', 'BIGINT', 'DECIMAL', 'FLOAT', 'DOUBLE', 'BOOLEAN',
            'CHAR', 'VARCHAR', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT', 'DATE', 'TIME', 'DATETIME', 'TIMESTAMP', 'YEAR',
            'JSON', 'BLOB', 'ENUM',
        ],
    },
};

export const GRID_SIZE = 20;

// 주제 영역(배경색 박스) 색상
export const SUBJECT_COLORS = ['#97C459', '#6BA8E5', '#F2B84B', '#E58C8C', '#B39DDB', '#7FD1C7', '#A3A39A'];

// 새 주제 영역 노드. 테이블보다 뒤(아래)에 그려지고, 제목 줄(.erd-subject-head)을 잡아야만 끌린다
export function createSubjectNode(position, subjectNo) {
    return {
        id: uuidv4(),
        type: 'subject',
        position,
        width: 800,
        height: 440,
        zIndex: -1,
        selected: true,
        dragHandle: '.erd-subject-head',
        data: {
            name: `주제 영역 ${subjectNo}`,
            color: SUBJECT_COLORS[(subjectNo - 1) % SUBJECT_COLORS.length],
        },
    };
}

export function createColumn(patch = {}) {
    return {
        id: uuidv4(),
        physicalName: '',
        logicalName: '',
        type: '',
        length: '',
        pk: false,
        nn: false,
        uq: false,
        ai: false,
        fk: false,          // 관계선을 이을 때 자식 테이블에 자동으로 만들어진 FK 컬럼
        defaultValue: '',
        ...patch,
    };
}

// 새 테이블 노드 : PK 컬럼(ID) 하나로 시작
export function createTableNode(position, tableNo, dialect) {
    const d = DIALECTS[dialect] ?? DIALECTS.postgresql;
    return {
        id: uuidv4(),
        type: 'table',
        position,
        selected: true,
        data: {
            physicalName: `NEW_TABLE_${tableNo}`,
            logicalName: '',
            columns: [
                createColumn({ physicalName: 'ID', logicalName: '아이디', type: d.defaultKeyType, pk: true, nn: true }),
            ],
        },
    };
}
