export function captureFieldRead(rule:Record<string,unknown>|null|undefined,field:string):boolean{
 const coverage=rule?.extractionCoverage;
 const entry=coverage&&typeof coverage==='object'?(coverage as Record<string,unknown>)[field]:null;
 return Boolean(entry&&typeof entry==='object'&&(entry as {status?:unknown}).status==='read'&&Array.isArray(rule?.[field]));
}
