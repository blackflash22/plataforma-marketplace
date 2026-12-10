import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {setupLearning} from '../learning.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),title TEXT);CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT REFERENCES courses(id));CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT REFERENCES course_modules(id),title TEXT);CREATE TABLE enrollments(course_id TEXT,user_id TEXT,PRIMARY KEY(course_id,user_id));CREATE TABLE enrollment_grants(course_id TEXT,user_id TEXT,source TEXT,source_id TEXT,state TEXT,valid_until TEXT,state_reason TEXT,state_actor TEXT,updated_at TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT,title TEXT);CREATE TABLE product_courses(product_id TEXT,course_id TEXT,PRIMARY KEY(product_id,course_id));CREATE TABLE feedback(id TEXT PRIMARY KEY,user_id TEXT,category TEXT,message TEXT,status TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT,buyer_name TEXT,buyer_email TEXT,amount_cents INTEGER,platform_fee_cents INTEGER,affiliate_fee_cents INTEGER,producer_net_cents INTEGER,status TEXT,created_at TEXT)");
 db.exec("INSERT INTO users VALUES('owner','Produtor','owner@local');INSERT INTO users VALUES('other','Outro','other@local');INSERT INTO users VALUES('student','Aluno','student@local');INSERT INTO courses VALUES('course','owner','Curso');INSERT INTO course_modules VALUES('mod','course');INSERT INTO lessons VALUES('lesson','mod','Aula 1');INSERT INTO enrollments VALUES('course','student');INSERT INTO enrollment_grants(course_id,user_id,source,source_id,created_at) VALUES('course','student','producer_demo','owner','2026-11-01 10:00:00');INSERT INTO product_courses VALUES('p','course');INSERT INTO feedback VALUES('f1','student','duvida','Como acesso as aulas?','new','2026-11-20 09:00:00');INSERT INTO products VALUES('p','owner','Meu curso');INSERT INTO products VALUES('p2','other','Outro curso');INSERT INTO orders VALUES('o1','p','Aluno','student@local',20000,1600,0,18400,'demo_approved','2026-11-25 12:00:00');INSERT INTO orders VALUES('o2','p','Aluno','student@local',30000,2400,0,27600,'pending_provider','2026-11-28 21:00:00');INSERT INTO orders VALUES('o3','p2','Outro','other@local',90000,7200,0,82800,'paid','2026-11-26 14:00:00')");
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
test('ficha do aluno: dados completos e isolamento por dono',async()=>{
 const {db,req}=fixture();
 try{
  assert.equal((await req('/api/learning/students/detail?course_id=course&user_id=student','GET',null)).code,401);
  assert.equal((await req('/api/learning/students/detail?course_id=course&user_id=student','GET','other')).code,403);
  assert.equal((await req('/api/learning/students/detail?course_id=course&user_id=nobody','GET','owner')).code,404);
  assert.equal((await req('/api/learning/students/detail?course_id=course&user_id=other','GET','owner')).code,404);
  const d=await req('/api/learning/students/detail?course_id=course&user_id=student','GET','owner');
  assert.equal(d.code,200);
  assert.equal(d.value.student.email,'student@local');
  assert.equal(d.value.enrollment.situation,'ativa');
  assert.equal(d.value.grants[0].label,'Demonstração');
  assert.equal(d.value.orders.length,2);
  assert.equal(d.value.orders[0].title,'Meu curso');
  assert.equal(d.value.activity.last_seen,null);
  assert.equal(d.value.support.length,1);
  assert.equal(d.value.support[0].category,'duvida');
  // progresso alimenta última atividade e contagens
  await req('/api/learning/progress','PUT','student',{lesson_id:'lesson',position_seconds:30,completed:false});
  const d2=await req('/api/learning/students/detail?course_id=course&user_id=student','GET','owner');
  assert.equal(d2.value.activity.started,1);
  assert.equal(d2.value.activity.completed,0);
  assert.ok(d2.value.activity.last_seen);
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
