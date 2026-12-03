import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {setupLearning} from '../learning.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),title TEXT);CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT REFERENCES courses(id));CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT REFERENCES course_modules(id));CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id));CREATE TABLE enrollment_grants(course_id TEXT,user_id TEXT,source TEXT,source_id TEXT);CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,buyer_name TEXT,amount_cents INTEGER,platform_fee_cents INTEGER,affiliate_fee_cents INTEGER,producer_net_cents INTEGER,status TEXT,created_at TEXT)");
 db.exec("INSERT INTO users VALUES('owner','Produtor','owner@local');INSERT INTO users VALUES('other','Outro','other@local');INSERT INTO users VALUES('student','Aluno','student@local');INSERT INTO courses VALUES('course','owner','Curso');INSERT INTO course_modules VALUES('mod','course');INSERT INTO lessons VALUES('lesson','mod');INSERT INTO enrollments VALUES('course','student');INSERT INTO enrollment_grants VALUES('course','student','producer_demo','owner');INSERT INTO products VALUES('p','owner','Meu curso');INSERT INTO products VALUES('p2','other','Outro curso');INSERT INTO orders VALUES('o1','p','Aluno',20000,1600,0,18400,'demo_approved','2026-11-25 12:00:00');INSERT INTO orders VALUES('o2','p','Aluno',30000,2400,0,27600,'pending_provider','2026-11-28 21:00:00');INSERT INTO orders VALUES('o3','p2','Outro',90000,7200,0,82800,'paid','2026-11-26 14:00:00')");
 const handle=setupLearning(db);
 async function req(path,method,user,body){
  const url=new URL(path,'http://localhost');
  const input=Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]);
  input.method=method;
  let code=0,value;
  const res={writeHead(n){code=n},end(v){value=JSON.parse(v)}};
  await handle(input,res,url.pathname,url,user?{id:user}:null);
  return {code,value};
 }
 return {db,req};
}
test('progresso de aula sincronizado e isolado por matrícula',async()=>{
 const {db,req}=fixture();
 try{
  assert.equal((await req('/api/learning/progress?course_id=course','GET',null)).code,401);
  assert.equal((await req('/api/learning/progress?course_id=course','GET','other')).code,403);
  assert.equal((await req('/api/learning/progress','PUT','other',{lesson_id:'lesson',position_seconds:10,completed:true})).code,403);
  assert.equal((await req('/api/learning/progress','PUT','student',{lesson_id:'lesson',position_seconds:12.4,completed:false})).code,400);
  assert.equal((await req('/api/learning/progress','PUT','student',{lesson_id:'lesson',position_seconds:126,completed:true})).code,200);
  const p=await req('/api/learning/progress?course_id=course','GET','student');
  assert.equal(p.value.progress[0].position_seconds,126);
  assert.equal(p.value.progress[0].completed,1);
  const m=await req('/api/learning/students?course_id=course','GET','owner');
  assert.equal(m.value.students[0].percentage,100);
  assert.equal((await req('/api/learning/students','GET','other')).value.students.length,0);
  assert.equal((await req('/api/learning/students','DELETE','other',{course_id:'course',user_id:'student'})).code,403);
  assert.equal((await req('/api/learning/students','DELETE','owner',{course_id:'course',user_id:'student'})).code,200);
  assert.equal((await req('/api/learning/progress?course_id=course','GET','student')).code,403);
 }finally{db.close()}
});
test('relatórios respeitam proprietário, período e status',async()=>{
 const {db,req}=fixture();
 try{
  const r=await req('/api/reports/sales?from=2026-11-28&to=2026-11-28&status=pending_provider','GET','owner');
  assert.equal(r.code,200);
  assert.equal(r.value.totals.count,1);
  assert.equal(r.value.totals.gross,30000);
  assert.equal(r.value.orders[0].id,'o2');
  const other=await req('/api/reports/sales','GET','other');
  assert.equal(other.value.totals.count,1);
  assert.equal(other.value.orders[0].id,'o3');
  assert.equal((await req('/api/reports/sales?from=2026-11-30&to=2026-11-01','GET','owner')).code,400);
  assert.equal((await req('/api/reports/sales?status=bad','GET','owner')).code,400);
  assert.equal((await req('/api/reports/sales','GET',null)).code,401);
 }finally{db.close()}
});
