/** Lossless expression syntax. Unparenthesized mixed logical operators remain
 * explicitly unresolved; this adapter never guesses engine precedence. */
export type SourceExpression = {kind:'sequence';items:Array<string|SourceExpression>;logicalOperators:string[];grouping:'explicit'|'single_operator'|'mixed_unresolved';delimiter?:'parentheses'|'index'};
export function sourceExpression(source:string):SourceExpression {
 const tokens=source.match(/"(?:\\.|[^"\\])*"|\$[\da-fA-F]+|'[^']*'|\d+(?:\.\d*)?|[A-Za-z_]\w*|==|!=|<=|>=|[^\s]/gu)??[];
 let index=0;
 function sequence(close?:string):SourceExpression {
  const items:Array<string|SourceExpression>=[],ops:string[]=[];
  while(index<tokens.length){const token=tokens[index++];
   if(token===close)return finish();
   if(token==='('||token==='['){const child=sequence(token==='('?')':']');child.delimiter=token==='('?'parentheses':'index';items.push(child);}
   else {if(token===')'||token===']')throw new Error('unbalanced_source_expression');items.push(token);if(token==='and'||token==='or')ops.push(token);}
  }
  if(close)throw new Error('unbalanced_source_expression');return finish();
  function finish():SourceExpression {return {kind:'sequence',items,logicalOperators:ops,grouping:new Set(ops).size>1?'mixed_unresolved':ops.length?'single_operator':'explicit'};}
 }
 return sequence();
}
