import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import postcss from 'postcss';
const receipt='docs/audits/data-stage-2026-10-11/reader-maintenance.json';
const d=JSON.parse(await readFile(receipt));
const archive=d.productFlow.redesign.recovery;
const owners=['sidebar','brand','brand-mark','primary-nav','nav-button','nav-section-label','nav-section-secondary','sidebar-status','status-dot','workspace','system-bar','system-context','system-statuses','system-status','latest-map-status','system-online','window-controls','window-close-button','main-content','tech-nav-module','tech-nav-utilities','terminal-nav-lock','terminal-section-circuit','theme-nav-effect','fantasy-nav-volume','fantasy-chapter-tabs'];
const owned=new RegExp('\\.(?:'+owners.join('|')+')(?![\\w-])','u');
const oldTechnology=/(?:\.theme-technology\b|\[data-theme\s*=\s*["']?technology\b|\.select-surface-technology\b|\.archive-home-technology\b|\[data-record-presentation\s*=\s*["']?technology\b)/u;
const layers=new Set(['final-ui-polish','final-experience','theme-structural-divergence','theme-creative-direction','theme-art-direction','theme-final-art-finish']);
function subject(selector){let depth=0,last=0;for(let i=0;i<selector.length;i++){const ch=selector[i];if('(['.includes(ch))depth++;else if(')]'.includes(ch))depth--;else if(depth===0&&/[\s>+~]/u.test(ch))last=i+1;}return selector.slice(last);}
const inventory=[];
for(const entry of archive.files.filter(row=>row.file.startsWith('src/app/styles/')&&!row.file.includes('technology-')&&!row.file.endsWith('motion-accessibility.css'))){
 const original=await readFile(entry.file,'utf8');if(createHash('sha256').update(original).digest('hex')!==entry.sha256)throw new Error('Styles changed after recovery: '+entry.file);
 const ast=postcss.parse(original),name=entry.file.split('/').at(-1).slice(0,-4);let retired=0,isolated=0;
 ast.walkRules(rule=>{if(rule.parent?.type==='atrule'&&/keyframes$/u.test(rule.parent.name))return;
  const selectors=postcss.list.comma(rule.selector).filter(selector=>{const leaf=subject(selector);const remove=owned.test(selector)||oldTechnology.test(selector)||/^\.app-shell(?:\b|[.:[#])/u.test(leaf);if(remove)retired++;return !remove;});
  if(!selectors.length){rule.remove();return;}
  rule.selector=selectors.map(selector=>{if(!layers.has(name))return selector;isolated++;if(selector.startsWith('html'))return selector.replace(/^html/u,"html:not([data-theme='technology'])");if(selector.startsWith(':root'))return selector.replace(/^:root/u,":root:not([data-theme='technology'])");return "html:not([data-theme='technology']) "+selector;}).join(',\n');
 });
 ast.walkAtRules(rule=>{if(!rule.nodes?.length)rule.remove();});
 if(process.argv.includes('--apply'))await writeFile(entry.file,ast.toString());
 inventory.push({file:entry.file,retiredSelectors:retired,otherThemeSelectorsIsolated:isolated,beforeBytes:Buffer.byteLength(original),afterBytes:Buffer.byteLength(ast.toString())});
}
if(process.argv.includes('--apply')){const latest=JSON.parse(await readFile(receipt));latest.productFlow.redesign.styles={inventory,unusedImportsRetired:['technology-neural-workspace.css','technology-neon-panels.css','technology-neon-spectrum.css','technology-data-workspace.css'],shellConsumersBefore:['src/shared/components/AppShell.tsx'],scope:'Old shell owners and technology branches retired; remaining legacy presentation isolated to its existing light themes. Shared business base and motion accessibility retained.'};await writeFile(receipt,JSON.stringify(latest,null,2)+'\n');}
console.log(JSON.stringify({applied:process.argv.includes('--apply'),files:inventory.length,retiredSelectors:inventory.reduce((n,r)=>n+r.retiredSelectors,0),isolatedSelectors:inventory.reduce((n,r)=>n+r.otherThemeSelectorsIsolated,0)}));
