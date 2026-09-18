const fs=require('fs'); const path=require('path');
const root=path.join(__dirname,'..');
const required=['package.json','README.md','Dockerfile','docker-compose.yml','src/app.js','src/server.js','migrations/001_baseline.sql'];
for(const f of required) if(!fs.existsSync(path.join(root,f))) throw new Error(`Missing ${f}`);
const sql=fs.readFileSync(path.join(root,'migrations/001_baseline.sql'),'utf8');
const tables=(sql.match(/CREATE TABLE /g)||[]).length;
if(tables<80) throw new Error(`Expected full schema, found ${tables} tables`);
if(sql.includes('\\n')) throw new Error('Schema contains literal \\n sequences');
console.log(`Project check passed: ${tables} CREATE TABLE statements found.`);
