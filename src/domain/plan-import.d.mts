export type PlanItem={code:string;subsystem:string;description:string;interval_months:number;acceptance_criteria:string;warning:string};
export function norm(v:unknown):string;
export function frequency(value:unknown):{months:number;warning:string};
export function parsePlan(rows:unknown[][]):{items:PlanItem[];hasHeader:boolean;columns:string[]};
export function parseDelimited(source:string):string[][];
export function byCode(a:unknown,b:unknown):number;
