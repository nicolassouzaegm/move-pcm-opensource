export type Alarm={id:string;type:string;level:'critical'|'attention';equipmentId:string;clientId:string;text:string};
export function managementAlarms(input:{equipment:any[];occurrences:any[];cycles:any[];contracts:any[];pending:any[];events:any[];visits:any[];classes:any[];asOf:string;today:string}):Alarm[];
