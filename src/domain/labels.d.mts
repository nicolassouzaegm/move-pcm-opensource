export function labelUrl(origin:string,equipment:string,client:string|null):string;
export function parseLabel(value:string,origin:string):{equipment:string;client:string|null}|null;
export function allowedServices(e:{installation_status:string;mobile:boolean}):string[];
