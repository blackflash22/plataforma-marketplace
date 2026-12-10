// Área do aluno com cadastro e login próprios, separados do painel do produtor.
export function setupAluno(db,{uid,hash,check,auth,json,body,email,validEmail,limit,limitKey,entitlements}){
 db.exec('CREATE TABLE IF NOT EXISTS student_accounts(user_id TEXT PRIMARY KEY REFERENCES users(id),created_at TEXT DEFAULT CURRENT_TIMESTAMP)');
 return async function aluno(req,res,path,me){
  const m=req.method;
  if(path==='/api/aluno/registrar'&&m==='POST'){
   if(limit(req,'aluno-registrar',8,3600000))return json(res,429,{error:'Muitas tentativas. Tente mais tarde.'});
   const b=await body(req),name=String(b.name||'').trim().slice(0,100),mail=email(b.email),pass=String(b.password||'');
   if(name.length<2||!validEmail(mail)||pass.length<10)return json(res,400,{error:'Informe nome, e-mail válido e senha com 10 caracteres.'});
   if(db.prepare('SELECT 1 FROM users WHERE email=?').get(mail))return json(res,409,{error:'E-mail já cadastrado. Use a opção Entrar.'});
   const id=uid();db.prepare('INSERT INTO users(id,name,email,password_hash) VALUES(?,?,?,?)').run(id,name,mail,hash(pass));db.prepare('INSERT INTO student_accounts(user_id) VALUES(?)').run(id);
   try{entitlements.provisionPaidEntitlementsForUser(id)}catch{}
   auth(res,id);return json(res,201,{user:{id,name,email:mail}});
  }
  if(path==='/api/aluno/login'&&m==='POST'){
   if(limit(req,'aluno-login',12,900000))return json(res,429,{error:'Muitas tentativas. Tente mais tarde.'});
   const b=await body(req),mail=email(b.email);
   if(limitKey&&limitKey('aluno-login-conta:'+mail,10,900000))return json(res,429,{error:'Muitas tentativas para esta conta. Tente mais tarde.'});
   const u=db.prepare('SELECT * FROM users WHERE email=?').get(mail);
   if(!u||!check(String(b.password||''),u.password_hash)||!db.prepare('SELECT 1 FROM student_accounts WHERE user_id=?').get(u.id))return json(res,401,{error:'Credenciais inválidas para a área do aluno'});
   if(u.suspended)return json(res,403,{error:'Conta suspensa. Fale com o suporte da plataforma.'});
   auth(res,u.id);return json(res,200,{user:{id:u.id,name:u.name,email:u.email}});
  }
  if(path==='/api/aluno/cursos'&&m==='GET'){
   if(!me)return json(res,401,{error:'Login necessário'});
   return json(res,200,{cursos:db.prepare("SELECT c.id,c.title,c.description,c.cover_url,(SELECT COUNT(*) FROM lessons l JOIN course_modules mo ON mo.id=l.module_id WHERE mo.course_id=c.id AND COALESCE(l.status,'published')='published') aulas FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.user_id=? ORDER BY c.title").all(me.id)});
  }
  return null;
 };
}
