import {createHash} from 'node:crypto';
import {lexicalTokens} from './unknown-identity-matcher.js';
interface Node {name:string;kind:'function'|'global';tokens:string[];locals:Map<string,string>;line:number;references:Array<{name:string;position:number}>;shape:string;statementLines:number[]}
export interface ScriptLocatedChange {oldFunction:string;newFunction:string;oldLine:number;newLine:number;oldStatement:string;newStatement:string;changedLiterals:Array<{oldValue:string;newValue:string}>;rawcodes:string[];proof:'bijective_symbol_and_local_binding';scope:'source_calculation_not_runtime_effect'}
export interface ScriptLocatorResult {declaredCalls?:{baseline:DeclaredCallCatalog;current:DeclaredCallCatalog};functionCount:{baseline:number;current:number};matchedFunctions:number;unmatchedFunctions:{baseline:string[];current:string[]};changedStatements:ScriptLocatedChange[];unresolvedFunctions:Array<{oldFunction:string;newFunction:string;reason:string}>;issues:string[];equivalentFunctions:Array<{oldFunction:string;newFunction:string;oldStart:number;oldEnd:number;newStart:number;newEnd:number;closureNodeCount:number}>}
const hash=(text:string)=>createHash('sha256').update(text).digest('hex');
const isNumeric=(value:string)=>/^\d+(?:[.]\d*)?$/u.test(value);
const word=(s:string)=>/^[A-Za-z_]\w*$/u.test(s);
/** Symbol identities are candidates until every referenced symbol has a unique
 * bilateral mapping. Declaration order or equal numeric values never bind nodes. */
function program(text:string):Map<string,Node>{
 const nodes=new Map<string,Node>();let cursor=0,line=1;
 const add=(name:string,kind:Node['kind'],source:string,start:number)=>{
  if(nodes.has(name))throw new Error('duplicate_script_symbol');const tokens=lexicalTokens(source),locals=new Map<string,string>();
  if(kind==='function'){
   const takes=tokens.indexOf('takes'),returns=tokens.indexOf('returns');if(takes!==2||returns<3)throw new Error('invalid_function_signature');
   const args=tokens.slice(takes+1,returns).join(' ');if(args!=='nothing')for(const arg of args.split(',')){const parts=arg.trim().split(/\s+/u);if(parts.length!==2||!word(parts[1])||locals.has(parts[1]))throw new Error('ambiguous_script_parameter');locals.set(parts[1],'@local'+locals.size);}
   for(let i=0;i<tokens.length;i++)if(tokens[i]==='local'){const j=i+(tokens[i+2]==='array'?3:2),name=tokens[j];if(!word(name)||locals.has(name))throw new Error('ambiguous_script_local');locals.set(name,'@local'+locals.size);}
  }
  nodes.set(name,{name,kind,tokens,locals,line:start,references:[],shape:'',statementLines:source.split('\n').flatMap((line,i)=>line.trim()&&!line.trim().startsWith('//')?[start+i]:[])});
 };
 for(const m of text.matchAll(/^function\s+(\w+)\s+takes[^\n]*\n[\s\S]*?^endfunction/gmu)){
  for(;cursor<(m.index??0);cursor++)if(text.charCodeAt(cursor)===10)line++;add(m[1],'function',m[0],line);
 }
 const globals=text.match(/^globals\s*\n([\s\S]*?)^endglobals/mu);if(globals){const start=text.slice(0,globals.index).split('\n').length;
  for(const [offset,source] of globals[1].split('\n').entries()){const m=source.trim().match(/^(?:constant\s+)?(\w+)\s+(?:array\s+)?(\w+)(?:\s*=.*)?$/u);if(m)add(m[2],'global',source.trim(),start+offset+1);}
 }
 for(const node of nodes.values()){
  node.shape=node.tokens.map((token,index)=>{
   if(node.kind==='function'&&index===1)return '@declaration';
   if(node.kind==='global'&&token===node.name)return '@declaration';
   if(node.locals.has(token))return node.locals.get(token)!;
   const target=nodes.get(token);if(target){node.references.push({name:token,position:index});return '@'+target.kind;}
   return isNumeric(token)?'@number':token;
  }).join(' ');
 }return nodes;
}
export interface DeclaredScriptCall {from:string;target:string;line:number;kind:'direct_zero_argument'|'literal_execute_func';scope:'declared_target_not_runtime_execution'}
/** Resolve only a literal identifier to one declared zero-argument procedure.
 * This catalog does not relax source-equivalence rules, resolve computed names,
 * prove thread/event context, or certify that the native dispatch succeeds. */
function declaredCallsFromProgram(nodes:Map<string,Node>):DeclaredCallCatalog{
 const result:DeclaredCallCatalog={edges:[],unresolved:[],issues:[]};
  for(const node of nodes.values())if(node.kind==='function'){
   const statements=node.tokens.join(' ').split(' \n ');
   for(const [index,statement] of statements.entries()){
    const tokens=statement.trim().split(/\s+/u),line=node.statementLines[index]??node.line+index;
    if(tokens[0]!=='call')continue;
    let target:string|undefined,kind:DeclaredScriptCall['kind']='direct_zero_argument';
    if(tokens[1]==='ExecuteFunc'){
     kind='literal_execute_func';target=tokens.length===5&&tokens[2]==='('&&tokens[4]===')'?tokens[3].match(/^"([A-Za-z_]\w*)"$/u)?.[1]:undefined;
     if(!target){result.unresolved.push({from:node.name,line,reason:'computed_or_escaped_dispatch_name'});continue;}
    }else if(tokens.length===4&&tokens[2]==='('&&tokens[3]===')')target=tokens[1];
    else continue;
    const callee=target?nodes.get(target):undefined;
    if(!callee){if(kind==='literal_execute_func')result.unresolved.push({from:node.name,line,reason:'literal_target_not_declared'});continue;}
    if(callee.kind!=='function'||callee.tokens.slice(2,6).join(' ')!=='takes nothing returns nothing'){
     result.unresolved.push({from:node.name,line,reason:'target_not_zero_argument_procedure'});continue;
    }
    result.edges.push({from:node.name,target:callee.name,line,kind,scope:'declared_target_not_runtime_execution'});
   }
  }
 return result;
}
export interface DeclaredCallCatalog {edges:DeclaredScriptCall[];unresolved:Array<{from:string;line:number;reason:string}>;issues:string[]}
export function declaredScriptCalls(text:string):DeclaredCallCatalog{
 try{return declaredCallsFromProgram(program(text));}
 catch(e){return {edges:[],unresolved:[],issues:[e instanceof Error?e.message:String(e)]};}
}

export function locateScriptChanges(baseline:string,current:string):ScriptLocatorResult{
 const result:ScriptLocatorResult={functionCount:{baseline:0,current:0},matchedFunctions:0,unmatchedFunctions:{baseline:[],current:[]},changedStatements:[],unresolvedFunctions:[],issues:[],equivalentFunctions:[]};
 try{
  const a=program(baseline),b=program(current);
  result.declaredCalls={baseline:declaredCallsFromProgram(a),current:declaredCallsFromProgram(b)};
  const group=(graph:Map<string,Node>)=>{const groups=new Map<string,Node[]>();for(const n of graph.values()){const k=n.kind+'\0'+n.shape;const values=groups.get(k)??[];values.push(n);groups.set(k,values);}return groups;};
  const ag=group(a),bg=group(b),pairs=new Map<string,string>(),reverse=new Map<string,string>(),conflicts=new Set<string>();
  for(const [key,old] of ag){const now=bg.get(key);if(old.length===1&&now?.length===1){pairs.set(old[0].name,now[0].name);reverse.set(now[0].name,old[0].name);}}
  // Expand only corresponding, labelled reference positions of an independently
  // unique node. Never choose a peer merely by equal type or numeric initializer.
  for(let round=0;round<32;round++){
   const proposals=new Map<string,Set<string>>(),back=new Map<string,Set<string>>();
   for(const [oldName,newName] of pairs){const old=a.get(oldName)!,now=b.get(newName)!;if(old.shape!==now.shape)continue;
    for(let i=0;i<old.references.length;i++){
     const x=old.references[i],y=now.references[i];if(!y||x.position!==y.position)continue;const xn=a.get(x.name)!,yn=b.get(y.name)!;
     if(xn.kind!==yn.kind||xn.shape!==yn.shape)continue;
     const xs=proposals.get(x.name)??new Set<string>(),ys=back.get(y.name)??new Set<string>();xs.add(y.name);ys.add(x.name);proposals.set(x.name,xs);back.set(y.name,ys);
    }
   }
   let added=0;for(const [oldName,candidates] of proposals){
    if(candidates.size!==1){conflicts.add(oldName);continue;}const newName=[...candidates][0];
    if(back.get(newName)?.size!==1||pairs.has(oldName)&&pairs.get(oldName)!==newName||reverse.has(newName)&&reverse.get(newName)!==oldName){conflicts.add(oldName);continue;}
    if(!pairs.has(oldName)){pairs.set(oldName,newName);reverse.set(newName,oldName);added++;}
   }if(!added)break;
  }
  for(const oldName of conflicts){const newName=pairs.get(oldName);pairs.delete(oldName);if(newName)reverse.delete(newName);}
  const pairedNames=new Set(pairs.values());
  const normalizeNode=(node:Node,side:'baseline'|'current')=>node.tokens.map((token,index)=>{
   if(node.kind==='function'&&index===1)return '@declaration';if(node.locals.has(token))return node.locals.get(token)!;
   if((side==='baseline'?a:b).has(token)){if(side==='baseline')return pairs.has(token)?'@symbol:'+pairs.get(token):'@unresolved-old:'+token;return pairedNames.has(token)?'@symbol:'+token:'@unresolved-new:'+token;}return token;
  });
  const writers=new Map<string,Set<string>>();for(const node of a.values())if(node.kind==='function')for(const ref of node.references)if(a.get(ref.name)?.kind==='global'&&node.tokens[ref.position-1]==='set'){const names=writers.get(ref.name)??new Set<string>();names.add(node.name);writers.set(ref.name,names);}
  const currentWriters=new Map<string,Set<string>>();for(const node of b.values())if(node.kind==='function')for(const ref of node.references)if(b.get(ref.name)?.kind==='global'&&node.tokens[ref.position-1]==='set'){const names=currentWriters.get(ref.name)??new Set<string>();names.add(node.name);currentWriters.set(ref.name,names);}
  const closure=(root:Node):number|null=>{
   const visited=new Set<string>(),queue=[root.name];
   while(queue.length){const name=queue.pop()!;if(visited.has(name))continue;visited.add(name);const old=a.get(name)!,target=pairs.get(name),now=target?b.get(target):undefined;if(!now)return null;
    if(/\b(?:ExecuteFunc|Preloader|Cheat|CallByName|GetVariableByName)\b/u.test(old.tokens.join(' ')+now.tokens.join(' ')))return null;
    const x=normalizeNode(old,'baseline'),y=normalizeNode(now,'current');if(x.length!==y.length||x.some((t,i)=>t!==y[i]))return null;
    queue.push(...old.references.map(ref=>ref.name));if(old.kind==='global'){const oldWriters=[...writers.get(name)??[]],newWriters=[...currentWriters.get(target!)??[]];if(oldWriters.length!==newWriters.length||oldWriters.some(writer=>!pairs.has(writer)||!newWriters.includes(pairs.get(writer)!)))return null;queue.push(...oldWriters);}
   }return visited.size;
  };

  const functions=[...a.values()].filter(n=>n.kind==='function');result.functionCount={baseline:functions.length,current:[...b.values()].filter(n=>n.kind==='function').length};
  for(const old of functions){const name=pairs.get(old.name);if(!name){result.unmatchedFunctions.baseline.push(old.name);continue;}const now=b.get(name)!;result.matchedFunctions++;
   if(/\b(?:ExecuteFunc|Preloader|Cheat|CallByName|GetVariableByName)\b/u.test(old.tokens.join(' ')+now.tokens.join(' '))){result.unresolvedFunctions.push({oldFunction:old.name,newFunction:now.name,reason:'动态调用不能按静态符号配对证明'});continue;}
   const x=normalizeNode(old,'baseline'),y=normalizeNode(now,'current');
   if(x.length!==y.length||x.some((token,i)=>token!==y[i]&&!(isNumeric(token)&&isNumeric(y[i])))){
    result.unresolvedFunctions.push({oldFunction:old.name,newFunction:now.name,reason:'引用闭包或符号关系未取得唯一双侧证明'});continue;
   }
   const closureNodeCount=closure(old);if(closureNodeCount!==null)result.equivalentFunctions.push({oldFunction:old.name,newFunction:now.name,oldStart:old.line,oldEnd:old.statementLines.at(-1)??old.line,newStart:now.line,newEnd:now.statementLines.at(-1)??now.line,closureNodeCount});
   const oldStatements=x.join(' ').split(' \n '),newStatements=y.join(' ').split(' \n '),rawcodes=[...new Set(old.tokens.filter(t=>/^\$[\da-f]{8}$/iu.test(t)||/^'....'$/u.test(t)))];
   for(let i=0;i<oldStatements.length;i++){if(oldStatements[i]===newStatements[i])continue;const oldTokens=oldStatements[i].split(' '),newTokens=newStatements[i].split(' ');const changedLiterals=oldTokens.flatMap((t,k)=>t===newTokens[k]?[]:[{oldValue:t,newValue:newTokens[k]}]);
    result.changedStatements.push({oldFunction:old.name,newFunction:now.name,oldLine:old.statementLines[i]??old.line+i,newLine:now.statementLines[i]??now.line+i,oldStatement:oldStatements[i],newStatement:newStatements[i],changedLiterals,rawcodes,proof:'bijective_symbol_and_local_binding',scope:'source_calculation_not_runtime_effect'});
   }
  }
  const matched=new Set(pairs.values());result.unmatchedFunctions.current=[...b.values()].filter(n=>n.kind==='function'&&!matched.has(n.name)).map(n=>n.name);
 }catch(error){result.issues.push(error instanceof Error?error.message:String(error));}return result;
}
