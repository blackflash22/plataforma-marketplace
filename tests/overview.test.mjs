import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupOverview} from '../overview.mjs';

function mk(){
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);
 INSERT INTO users VALUES('dono','Dono','d@x.com'),('outro','Outro','o@x.com'),('al1','Al1','a1@x.com'),('al2','Al2','a2@x.com');
 CREATE TABLE products(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,title TEXT NOT NULL);
 INSERT INTO products VALUES('p1','dono','Prod 1'),('p9','outro','Prod 9');
 CREATE TABLE orders(id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id),buyer_name TEXT NOT NULL,buyer_email TEXT NOT NULL,amount_cents INTEGER NOT NULL,platform_fee_cents INTEGER NOT NULL,affiliate_fee_cents INTEGER NOT NULL,producer_net_cents INTEGER NOT NULL,bump_cents INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE courses(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,title TEXT NOT NULL);
 INSERT INTO courses VALUES('c1','dono','Curso A'),('c2','dono','Curso B'),('c9','outro','Curso Z');
 CREATE TABLE course_modules(id TEXT PRIMARY KEY,course_id TEXT NOT NULL,title TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0);
 INSERT INTO course_modules VALUES('m1','c1','M1',0),('m9','c9','M9',0);
 CREATE TABLE lessons(id TEXT PRIMARY KEY,module_id TEXT NOT NULL,title TEXT NOT NULL,position INTEGER NOT NULL DEFAULT 0);
 INSERT INTO lessons VALUES('l1','m1','Aula 1',0),('l2','m1','Aula 2',1),('l9','m9','Aula Z',0);
 CREATE TABLE enrollments(course_id TEXT NOT NULL,user_id TEXT NOT NULL,created_at TEXT,PRIMARY KEY(course_id,user_id));
 CREATE TABLE lesson_progress(user_id TEXT NOT NULL,lesson_id TEXT NOT NULL,position_seconds INTEGER NOT NULL DEFAULT 0,completed INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,lesson_id))`);
 return db;
}
const res=()=>({writeHead(s){this.status=s},end(b){try{this.data=JSON.parse(b)}catch{this.body=b}}});
const req=()=>({method:'GET',headers:{},on(){}});
const agora=()=>new Date().toISOString().slice(0,19).replace('T',' ');
const diasAtras=n=>new Date(Date.now()-n*86400000).toISOString().slice(0,19).replace('T',' ');

test('overview: agrega vendas, matrículas, ativos e top cursos só do dono; compara com período anterior',()=>{
 const db=mk();
 // pedidos: 2 nos últimos 30d (R$ 100 + R$ 200), 1 no período anterior (R$ 50); 1 pedido de outro dono
 db.prepare("INSERT INTO orders VALUES('o1','p1','C','c@x.com',10000,800,0,9200,1500,'demo_approved',?)").run(diasAtras(3));
 db.prepare("INSERT INTO orders VALUES('o2','p1','C','c@x.com',20000,1600,0,18400,0,'demo_approved',?)").run(diasAtras(10));
 db.prepare("INSERT INTO orders VALUES('o3','p1','C','c@x.com',5000,400,0,4600,0,'demo_approved',?)").run(diasAtras(40));
 db.prepare("INSERT INTO orders VALUES('o9','p9','C','c@x.com',99900,0,0,99900,0,'demo_approved',?)").run(diasAtras(1));
 // matrículas: 2 recentes (uma hoje), 1 antiga, 1 do outro dono; matrícula do próprio dono não conta
 db.prepare("INSERT INTO enrollments VALUES('c1','al1',?)").run(agora());
 db.prepare("INSERT INTO enrollments VALUES('c1','al2',?)").run(diasAtras(5));
 db.prepare("INSERT INTO enrollments VALUES('c2','al2',?)").run(diasAtras(45));
 db.prepare("INSERT INTO enrollments VALUES('c9','al1',?)").run(agora());
 db.prepare("INSERT INTO enrollments VALUES('c1','dono',?)").run(agora());
 // progresso: al1 concluiu tudo de c1 (ativo hoje); al2 concluiu metade
 db.prepare("INSERT INTO lesson_progress VALUES('al1','l1',100,1,?)").run(agora());
 db.prepare("INSERT INTO lesson_progress VALUES('al1','l2',100,1,?)").run(agora());
 db.prepare("INSERT INTO lesson_progress VALUES('al2','l1',50,0,?)").run(diasAtras(2));

 const handler=setupOverview(db);
 let r=res();handler(req(),r,{id:'dono'});
 assert.equal(r.status,200);
 const c=r.data.cards;
 assert.equal(c.receita_30d_cents,30000);
 assert.equal(c.pedidos_30d,2);
 assert.equal(c.receita_var_pct,500,'(30000-5000)/5000');
 assert.equal(c.pedidos_var_pct,100,'(2-1)/1');
 assert.equal(c.matriculas_30d,2,'matrícula do próprio dono e de outro curso não contam');
 assert.equal(c.ativos_7d,2);
 assert.equal(r.data.bumps.receita_30d_cents,1500);
 assert.equal(r.data.bumps.pedidos_com_bump_30d,1);
 assert.equal(r.data.bumps.adesao_pct,50,'1 de 2 pedidos com bump');
 assert.equal(r.data.serie.length,30);
 const hoje=r.data.serie[r.data.serie.length-1];
 assert.equal(hoje.matriculas,1);
 assert.equal(r.data.top_cursos[0].id,'c1');
 assert.equal(r.data.top_cursos[0].matriculas,2);
 assert.equal(r.data.top_cursos[0].conclusao_pct,50,'al1 concluiu 100%, al2 não');
 assert.ok(!r.data.top_cursos.some(t=>t.id==='c9'),'curso de outro produtor não aparece');
 // sem login: 401
 r=res();handler(req(),r,null);
 assert.equal(r.status,401);
});
