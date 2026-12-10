import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupEducationAnalytics} from '../analytics.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY);CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),title TEXT);CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT REFERENCES courses(id),title TEXT,position INTEGER);CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT REFERENCES course_modules(id),title TEXT,position INTEGER);CREATE TABLE enrollments(course_id TEXT REFERENCES courses(id),user_id TEXT REFERENCES users(id),PRIMARY KEY(course_id,user_id));CREATE TABLE lesson_progress(user_id TEXT REFERENCES users(id),lesson_id TEXT REFERENCES lessons(id),completed INTEGER,position_seconds INTEGER,updated_at TEXT,PRIMARY KEY(user_id,lesson_id))");
 db.exec("INSERT INTO users VALUES('owner');INSERT INTO users VALUES('other');INSERT INTO users VALUES('a');INSERT INTO users VALUES('b');INSERT INTO users VALUES('c');INSERT INTO courses VALUES('course','owner','Curso Teste');INSERT INTO courses VALUES('foreign','other','Curso Privado');INSERT INTO course_modules VALUES('mod','course','Módulo 1',0);INSERT INTO lessons VALUES('lesson1','mod','Aula 1',0);INSERT INTO lessons VALUES('lesson2','mod','Aula 2',1);INSERT INTO enrollments VALUES('course','a');INSERT INTO enrollments VALUES('course','b');INSERT INTO enrollments VALUES('course','c');INSERT INTO lesson_progress VALUES('a','lesson1',1,100,'2026-11-27 16:00:00');INSERT INTO lesson_progress VALUES('a','lesson2',1,80,'2026-11-27 17:00:00');INSERT INTO lesson_progress VALUES('b','lesson1',0,28,'2026-11-12 08:00:00')");
 const fn=setupEducationAnalytics(db,{now:()=>Date.parse('2026-11-28T19:00:00Z')});
 async function query(path,user){
  const u=new URL(path,'http://localhost');let status=0,body=null;
  await fn({method:'GET'},{writeHead(n){status=n},end(v){body=JSON.parse(v)}},u.pathname,u,user?{id:user}:null);
  return {status,body};
 }
 return {db,query};
}
test('educational KPIs: owner scope, completed, inactive, continuation and lesson funnel',async()=>{
 const {db,query}=fixture();
 try{  assert.equal((await query('/api/analytics/education',null)).status,401);
  assert.equal((await query('/api/analytics/education?course_id=foreign','owner')).status,403);
  assert.equal((await query('/api/analytics/education?course_id=course','a')).status,403);
  const result=await query('/api/analytics/education?course_id=course','owner');
  assert.equal(result.status,200);
  const c=result.body.courses[0];
  assert.equal(c.enrolled,3);
  assert.equal(c.started,2);
  assert.equal(c.not_started,1);
  assert.equal(c.completed,1);
  assert.equal(c.completion_rate,33);
  assert.equal(c.active_7d,1);
  assert.equal(c.inactive_7d,1);
  assert.equal(c.continued,1);
  assert.equal(c.continuation_rate,50);
  assert.equal(c.lesson_stats[0].started,2);
  assert.equal(c.lesson_stats[0].incomplete,1);
  assert.equal(c.lesson_stats[0].inactive_incomplete_7d,1);
  assert.equal(c.lesson_stats[0].next_rate,50);
  assert.equal(c.lesson_stats[1].started,1);
  assert.equal(c.lesson_stats[1].completion_rate,100);
  assert.equal((await query('/api/analytics/education','other')).body.courses[0].id,'foreign');
  // MET-01: a matrícula da própria produtora não entra nas contagens (gestão e desempenho usam a mesma base)
  db.exec("INSERT INTO enrollments VALUES('course','owner');INSERT INTO lesson_progress VALUES('owner','lesson1',1,50,'2026-11-28 10:00:00')");
  const depois=await query('/api/analytics/education?course_id=course','owner');
  assert.equal(depois.body.courses[0].enrolled,3,'produtora fora da contagem');
  assert.equal(depois.body.courses[0].completed,1,'progresso da produtora não contamina');
 }finally{db.close()}
});
