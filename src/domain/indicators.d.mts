export type Metric={observedHours:number;plannedHours:number;eligibleHours:number;operatingHours:number;unplannedHours:number;recordedDowntimeHours:number;failures:number;repairCount:number;repairHours:number;incomplete:number;availability:number|null;mttr:number|null;mtbf:number|null};
export function isTestVisit(v:{technician_id:string}):boolean;
export function isTestEquipment(e:{auvo_id?:string|null}):boolean;
export function equipmentMetrics(e:any,visits:any[],events:any[],from:string,to:string,includeTest?:boolean):Metric;
export function totalMetrics(rows:Metric[]):Metric;
export function laborByTechnician(visits:any[],from:string,to:string,includeTest?:boolean):{id:string;hours:number;visits:number}[];
export function preventiveSummary(occurrences:any[],today:string,month:string):{scheduled:number;completed:number;onTime:number;open:number;overdue:number;backlog:number;completion:number|null};

export function availabilityFromMeans(mtbf:number|null,mttr:number|null):number|null;
export function advancedIndicators(cases:any[],visits:any[],from:string,to:string):{preventive:number;corrective:number;other:number;preventivePercent:number|null;correctivePercent:number|null;cases:number;closed:number;firstFix:number;ftfr:number|null;recurring:number;recurrence:number|null;responseMinutes:number|null;responseCount:number;responseSla:{met:number;evaluated:number;pending:number;percent:number|null};resolutionSla:{met:number;evaluated:number;pending:number;percent:number|null};pareto:{subsystem:string;count:number;percent:number|null;cumulative:number|null}[];linkedCorrectives:number};
export function groupPreventives(occurrences:any[],equipmentOf:(cycle:string)=>string|undefined):any[];
export function lastWeek(dueOn:string,today:string):boolean;
export function lastPreventive(equipmentId:string,visits:any[],history?:any[]):string|null;
export function encerrarAtendidas<T=any>(occurrences:T[]):T[];
