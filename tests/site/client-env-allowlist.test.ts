import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Deliberately small public-only allowlist. A new browser env key must be reviewed here.
const allowed = new Set(["DEV","PROD","VITE_ENVIRONMENT","VITE_GA_MEASUREMENT_ID","VITE_GOOGLE_ADS_ID","VITE_GOOGLE_ADS_BOOKING_LABEL","VITE_GOOGLE_ADS_CALL_LABEL","VITE_GOOGLE_ADS_LEAD_LABEL","VITE_META_PIXEL_ID"]);
const root=fileURLToPath(new URL("../../client/src/",import.meta.url));
function allSources(dir:string):string[]{return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?allSources(join(dir,entry.name)):/\.[cm]?[jt]sx?$/.test(entry.name)?[join(dir,entry.name)]:[]);}
function violations(text:string,file:string):string[]{
 const source=ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true);
 const issues:string[]=[];
 function visit(node:ts.Node){
  if(ts.isPropertyAccessExpression(node)&&node.name.text==="env"&&ts.isMetaProperty(node.expression)&&node.expression.keywordToken===ts.SyntaxKind.ImportKeyword&&node.expression.name.text==="meta"){
   const parent=node.parent;
   if(!ts.isPropertyAccessExpression(parent)||parent.expression!==node||parent.questionDotToken||node.questionDotToken||!allowed.has(parent.name.text))issues.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line+1}: client env must be an explicit public allowlisted property`);
  }
  // Reject bracket access and aliases of import.meta itself (e.g. import.meta['env']).
  if(ts.isMetaProperty(node)&&node.keywordToken===ts.SyntaxKind.ImportKeyword&&node.name.text==="meta"){
   const parent=node.parent;
   if(!ts.isPropertyAccessExpression(parent)||parent.expression!==node||parent.questionDotToken)issues.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line+1}: dynamic import.meta access is not allowed`);
  }
  ts.forEachChild(node,visit);
 }
 visit(source);return issues;
}
test("browser source only references statically allowlisted nonsecret environment variables",()=>{
 const issues=allSources(root).flatMap(file=>violations(readFileSync(file,"utf8"),relative(root,file)));
 assert.deepEqual(issues,[]);
});
test("guard refuses whole-map, dynamic, optional and private env access",()=>{
 for(const source of ["const e=import.meta.env", "const x=import.meta.env['VITE_META_PIXEL_ID']", "const x=import.meta.env?.VITE_META_PIXEL_ID", "const x=import.meta.env.VITE_PRIVATE_KEY", "const x=import.meta['env']", "const meta=import.meta"]){assert.ok(violations(source,"example.ts").length,source);}
 assert.deepEqual(violations("const x=import.meta.env.VITE_GOOGLE_ADS_ID;const dev=import.meta.env.DEV", "example.ts"),[]);
});
