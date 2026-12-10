import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {setupFeedback} from '../feedback.mjs';
test('feedback exige login, valida conteúdo e exibe somente sugestões do dono',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON;CREATE TABLE users(id TEXT PRIMARY KEY);INSERT INTO users VALUES('a');INSERT INTO users VALUES('b')");
 const handler=setupFeedback(db);
 const request=async(method,data,user)=>{
  const req=Readable.from(data?[JSON.stringify(data)]:[]);req.method=method;
  let code=null,payload=null;
  const res={writeHead(n){code=n},end(t){payload=JSON.parse(t)}};
  await handler(req,res,user);
  return {code,payload};
 };
 assert.equal((await request('GET',null,null)).code,401);
 assert.equal((await request('POST',{category:'invalid',message:'very useful request'},{id:'a'})).code,400);
 assert.equal((await request('POST',{category:'video',message:'Poder retomar o vídeo no minuto anterior'},{id:'a'})).code,201);
 assert.equal((await request('POST',{category:'duvida_curso',message:'Não entendi o exercício da aula três'},{id:'a'})).code,201);
 assert.equal((await request('POST',{category:'problema_acesso',message:'Paguei e o curso ainda não apareceu'},{id:'a'})).code,201);
 assert.equal((await request('POST',{category:'sugestao',message:'Seria útil ter aplicativo para celular'},{id:'a'})).code,201);
 assert.equal((await request('GET',null,{id:'a'})).payload.suggestions.length,4);
 assert.equal((await request('GET',null,{id:'b'})).payload.suggestions.length,0);
 db.close();
});
