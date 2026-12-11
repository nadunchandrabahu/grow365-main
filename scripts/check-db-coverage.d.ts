export type DbObject = { kind: string; schema: string; name: string };

export declare function stripSqlComments(sql: string): string;
export declare function findUncovered(objects: DbObject[], testSources: string[]): DbObject[];
