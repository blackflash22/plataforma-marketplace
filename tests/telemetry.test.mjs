import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {setupTelemetry} from '../telemetry.mjs';
import {setupEducationTrends} from '../trends.mjs';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY);CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id),title TEXT);CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT REFERENCES courses(id),title TEXT,position INTEGER);CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT REFERENCES course_modules(id),title TEXT,position INTEGER);CREATE TABLE enrollments(course_id TEXT REFERENCES courses(id),user_id TEXT REFERENCES users(id),PRIMARY KEY(course_id,user_id))");
 for(const id of ['producer','alice','bob','carol','outsider'])db.prepare('INSERT INTO users VALUES(?)').run(id);
 db.exec("INSERT INTO courses VALUES('c','producer','Curso');INSERT INTO course_modules VALUES('m','c','Modulo',0);INSERT INTO lessons VALUES('l','m','Primeira aula',0);INSERT INTO enrollments VALUES('c','alice');INSERT INTO enrollments VALUES('c','bob');INSERT INTO enrollments VALUES('c','carol')");
 const now=()=>Date.parse('2026-11-28T19:00:00Z');
 const telemetry=setupTelemetry(db,{now});
 const trends=setupEducationTrends(db,{now});
 const req=async(user,event)=>{
  const input=Readable.from([Buffer.from(JSON.stringify(event))]);input.method='POST';let status=0,data=null;
  await telemetry(input,{writeHead(n){status=n},end(value){data=JSON.parse(value)}},user?{id:user}:null);
  return {status,data};
 };
 const query=async(user,path)=>{
  const url=new URL(path,'http://localhost');let status=0,data=null;
  trends({method:'GET'},{writeHead(n){status=n},end(value){data=JSON.parse(value)}},url,user?{id:user}:null);
  return {status,data};
 };
 return {db,req,query};
}

test('eventos de player autenticados e métricas com limiar de privacidade',async()=>{
 const {db,req,query}=fixture();
 try{
  const event={lesson_id:'l',kind:'pause',position_seconds:65};
  assert.equal((await req(null,event)).status,401);
  assert.equal((await req('outsider',event)).status,403);
  assert.equal((await req('alice',{...event,kind:'bad'})).status,400);
  assert.equal((await req('alice',{...event,position_seconds:0.4})).status,400);
  assert.equal((await req('alice',event)).status,202);
  assert.equal((await req('alice',event)).status,202);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM lesson_playback_events').get().n,1);
  let r=await query('producer','/api/analytics/trends?days=14');
  assert.equal(r.status,200);
  assert.equal(r.data.timeline_suppressed,true);
  assert.equal(r.data.lessons[0].privacy_suppressed,true);
  assert.equal((await query('outsider','/api/analytics/trends?course_id=c')).status,403);
  for(const user of ['bob','carol'])assert.equal((await req(user,event)).status,202);
  for(const user of ['alice','bob','carol'])assert.equal((await req(user,{...event,kind:'play',position_seconds:0})).status,202);
  r=await query('producer','/api/analytics/trends?days=14&course_id=c');
  assert.equal(r.status,200);
  assert.equal(r.data.timeline_suppressed,false);
  assert.equal(r.data.lessons[0].privacy_suppressed,false);
  assert.equal(r.data.lessons[0].buckets[0].second,60);
  assert.equal(r.data.lessons[0].buckets[0].pause,3);
  assert.equal(r.data.series.find(x=>x.date==='2026-11-28').pause,3);
  assert.equal(r.data.series.find(x=>x.date==='2026-11-28').play,3);
  assert.equal((await query(null,'/api/analytics/trends')).status,401);
  assert.equal((await query('producer','/api/analytics/trends?days=60')).status,400);
 }finally{db.close()}
});
