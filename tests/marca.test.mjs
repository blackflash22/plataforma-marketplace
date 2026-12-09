import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,copyFileSync,mkdirSync,readdirSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:net';
import {setTimeout as delay} from 'node:timers/promises';

async function freePort(){
 const server=createServer();
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 const port=server.address().port;
 await new Promise(resolve=>server.close(resolve));return port;
}
async function sobe(){
 const origin=import.meta.dirname+'/..',temp=mkdtempSync(join(tmpdir(),'marketplace-marca-'));
 for(const file of readdirSync(origin).filter(n=>n.endsWith('.mjs')))copyFileSync(join(origin,file),join(temp,file));
 mkdirSync(join(temp,'public'));
 for(const file of readdirSync(join(origin,'public'))){const src=join(origin,'public',file);if(statSync(src).isDirectory()){mkdirSync(join(temp,'public',file),{recursive:true});for(const sub of readdirSync(src))copyFileSync(join(src,sub),join(temp,'public',file,sub))}else copyFileSync(src,join(temp,'public',file))}
 const port=await freePort(),base='http://127.0.0.1:'+port;
 const proc=spawn(process.execPath,['server.mjs'],{cwd:temp,env:{...process.env,PORT:String(port),NODE_ENV:'test'},stdio:['ignore','pipe','pipe']});
 let logs='';proc.stdout.on('data',b=>{logs+=String(b)});proc.stderr.on('data',b=>{logs+=String(b)});
 let ready=false;
 for(let i=0;i<50;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break}}catch{}await delay(80)}
 assert.equal(ready,true,'servidor de teste inicializou');
 return{base,logs:()=>logs,cleanup:()=>{proc.kill('SIGTERM');rmSync(temp,{recursive:true,force:true})}};
}
const H=base=>({'Content-Type':'application/json',Origin:base});
// PNG de 1x1 real (magic bytes válidos)
const PNG=Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000','hex'),Buffer.alloc(96)]);

test('marca: salvar, validar cor, projeção pública e magic bytes',{timeout:20000},async()=>{
 const {base,cleanup}=await sobe();
 try{
  const mail='marca-'+Date.now()+'@example.com';
  let r=await fetch(base+'/api/register',{method:'POST',headers:H(base),body:JSON.stringify({name:'Produtora',email:mail,password:'senhaMuitoForte123'})});
  assert.equal(r.status,201);
  const cookie=r.headers.get('set-cookie').split(';')[0];

  // Sem autenticação: negado.
  r=await fetch(base+'/api/painel/marca');
  assert.equal(r.status,401,'marca exige login');

  // Cor inválida rejeitada.
  r=await fetch(base+'/api/painel/marca',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({accent_color:'red'})});
  assert.equal(r.status,400,'cor precisa ser #RRGGBB');

  // Salva tudo.
  r=await fetch(base+'/api/painel/marca',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({brand_name:'Minha Escola',cnpj_cpf:'12.345.678/0001-90',support_whatsapp:'+55 11 9 0000-0000',address:'Av. Central, 10 · SP',footer_text:'© 2026 Minha Escola',instagram:'https://instagram.com/x',youtube:'https://youtube.com/@x',accent_color:'#8B5CF6'})});
  assert.equal(r.status,200,'salva marca');
  r=await fetch(base+'/api/painel/marca',{headers:{Cookie:cookie}});
  const m=(await r.json()).marca;
  assert.equal(m.brand_name,'Minha Escola');
  assert.equal(m.accent_color,'#8B5CF6');

  // Boas-vindas personalizavel: salva, volta no painel e na projecao publica, com teto de 2000.
  const longo='x'.repeat(2500);
  r=await fetch(base+'/api/painel/marca',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({brand_name:'Minha Escola',cnpj_cpf:'12.345.678/0001-90',support_whatsapp:'+55 11 9 0000-0000',accent_color:'#8B5CF6',welcome_text:'Seja bem-vindo! <script>alert(1)</script>\nSegunda linha. '+longo})});
  assert.equal(r.status,200,'salva boas-vindas');
  r=await fetch(base+'/api/painel/marca',{headers:{Cookie:cookie}});
  const m2=(await r.json()).marca;
  assert.equal(m2.welcome_text.length,2000,'boas-vindas limitada a 2000 caracteres');
  assert.ok(m2.welcome_text.startsWith('Seja bem-vindo!'),'texto preservado');

  // Logo: magic bytes reais passam; arquivo falso com nome .png falha.
  r=await fetch(base+'/api/painel/marca/logo',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'image/png'},body:PNG});
  assert.equal(r.status,200,'logo com magic bytes válidos');
  const logo=(await r.json()).url;
  assert.ok(logo.startsWith('/media/brand/'),'URL pública da logo');

  r=await fetch(base+'/api/painel/marca/logo',{method:'PUT',headers:{Cookie:cookie,'Content-Type':'image/png'},body:Buffer.from('not an image at all, definitely not a png, padding padding padding padding padding padding padding padding padding')});
  assert.equal(r.status,400,'magic bytes inválidos rejeitados');

  // Mídia pública sem login.
  r=await fetch(base+logo);
  assert.equal(r.status,200,'logo servida publicamente');

  // Curso + projeção pública da marca (só campos públicos).
  r=await fetch(base+'/api/courses',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'Curso Teste Marca'})});
  assert.equal(r.status,201);
  const curso=await r.json();
  r=await fetch(base+'/api/marca-curso?course='+encodeURIComponent(curso.id));
  assert.equal(r.status,200);
  const pub=(await r.json()).marca;
  assert.equal(pub.brand_name,'Minha Escola');
  assert.equal(pub.accent_color,'#8B5CF6');
  assert.equal(pub.support_whatsapp,'+55 11 9 0000-0000');
  assert.equal('user_id' in pub,false,'projeção não vaza user_id');
  assert.equal('cnpj_cpf' in pub,false,'projeção não vaza CNPJ/CPF');
  assert.ok(pub.welcome_text.startsWith('Seja bem-vindo!'),'projeção expõe boas-vindas (destinada aos alunos)');

  // Curso inexistente não revela nada.
  r=await fetch(base+'/api/marca-curso?course=curso-inexistente');
  const vazio=(await r.json()).marca;
  assert.equal(vazio,null,'curso inexistente');

  // Checkout do produto carrega a marca do dono.
  r=await fetch(base+'/api/products',{method:'POST',headers:{...H(base),Cookie:cookie},body:JSON.stringify({title:'Produto Marca',price:10})});
  const prod=await r.json();
  r=await fetch(base+'/api/checkout/'+prod.slug);
  const ck=await r.json();
  assert.equal(ck.marca.brand_name,'Minha Escola','checkout expõe marca do produtor');
 }finally{cleanup()}
});
