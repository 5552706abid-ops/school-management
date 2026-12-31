'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/school-data' : path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');
const COLLECTIONS = ['teachers','students','fees','attendance','staffAttendance','exams','timetable','library','libraryIssues','transport','payroll','expenses','accounts','homework','inquiries','events','notices','leaves','messages','notifications'];
const ROLES=['Admin','Principal','Vice Principal','Head Teacher','Coordinator Matric Branch','Coordinator Junior Branch','Coordinator Female Branch','Accountant','Reception','Teacher'];
const LEADERSHIP=['Admin','Principal','Vice Principal','Head Teacher'];
const PORTIONS = ['Boys','Girls'];

function defaultDb(){return {settings:{schoolName:'School Portal',tagline:'School Management System',logo:'',theme:'#0d9488',empPrefix:'EMP',empStart:1,schoolStart:'08:00',graceMinutes:10,printFormat:1,printFormats:{challan:1,reportcard:1,idcard:1,salary:1,reports:1},printerName:'',paperSize:'A4',printerCopies:1,themeName:'Emerald Gold',darkMode:false,holidays:[],moduleToggles:{},session:'2026-27',idCardTagline:'',idCardValidity:'',classes:['Nursery','KG','Class 1','Class 2','Class 3','Class 4','Class 5','Class 6','Class 7','Class 8','Class 9','Class 10','Class 11','Class 12'],subjects:['English','Urdu','Mathematics','Science','Islamiyat','Computer','Social Studies']},users:[],sessions:[],counters:{employee:0},audit:[],...Object.fromEntries(COLLECTIONS.map(c=>[c,[]]))};}
let db = defaultDb();
function normPortion(p){return p==='Islamic'?'Unassigned':p;}
function normalizePortions(){
  for(const c of COLLECTIONS) for(const r of (db[c]||[])){
    if(r && r.portion) r.portion=normPortion(r.portion);
    for(const k of ['inchargeClasses','teachingClasses']) if(r && Array.isArray(r[k])) for(const x of r[k]) if(x.portion) x.portion=normPortion(x.portion);
  }
  if(db.settings && db.settings.theme==='#0f4c81') db.settings.theme='#0d9488';
}
let pgPool = null, saveQueue = Promise.resolve();

async function loadDb(){
  if(process.env.DATABASE_URL){
    let pg;
    try{ pg = require('pg'); }catch(e){ console.error('DATABASE_URL is set but the pg package is not installed. Run: npm install'); process.exit(1); }
    pgPool = new pg.Pool({max:process.env.VERCEL?1:10,connectionString:process.env.DATABASE_URL, ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false}});
    await pgPool.query('CREATE TABLE IF NOT EXISTS app_state (id INT PRIMARY KEY, data JSONB NOT NULL)');
    const r = await pgPool.query('SELECT data FROM app_state WHERE id=1');
    if(r.rows.length) db = {...defaultDb(), ...r.rows[0].data};
    else await pgPool.query('INSERT INTO app_state(id,data) VALUES(1,$1)',[JSON.stringify(db)]);
    console.log('Database: PostgreSQL (DATABASE_URL)');
  } else {
    fs.mkdirSync(DATA_DIR,{recursive:true});
    if(fs.existsSync(DB_FILE)){ try{ db = {...defaultDb(), ...JSON.parse(fs.readFileSync(DB_FILE,'utf8'))}; }catch(e){ console.error('Could not read db.json, starting fresh:',e.message);} }
    console.log('Database: local JSON file at '+DB_FILE);
  }
  for(const c of COLLECTIONS) if(!Array.isArray(db[c])) db[c]=[];
  if(!db.settings) db.settings=defaultDb().settings;
  db.settings={...defaultDb().settings,...db.settings};
  db.settings.printFormats={...defaultDb().settings.printFormats,...(db.settings.printFormats||{})};
  if(!db.counters) db.counters={employee:0};
  normalizePortions();
}
function save(){
  const snapshot = JSON.stringify(db);
  saveQueue = saveQueue.then(async()=>{
    if(pgPool) await pgPool.query('INSERT INTO app_state(id,data) VALUES(1,$1) ON CONFLICT(id) DO UPDATE SET data=$1',[snapshot]);
    else { fs.mkdirSync(DATA_DIR,{recursive:true}); fs.writeFileSync(DB_FILE+'.tmp',snapshot); fs.renameSync(DB_FILE+'.tmp',DB_FILE); }
  }).catch(e=>console.error('Save failed:',e.message));
  return saveQueue;
}
const TIMEZONE=process.env.TIMEZONE||'Asia/Karachi';
function localParts(){try{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:TIMEZONE,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());const o={};for(const x of parts)o[x.type]=x.value;return {date:`${o.year}-${o.month}-${o.day}`,time:`${o.hour==='24'?'00':o.hour}:${o.minute}`};}catch(e){const d=new Date();return {date:d.toISOString().slice(0,10),time:d.toTimeString().slice(0,5)};}}
const uid = ()=>crypto.randomUUID();
const now = ()=>new Date().toISOString();
function hashPassword(pw){const salt=crypto.randomBytes(16).toString('hex');const hash=crypto.scryptSync(String(pw),salt,64).toString('hex');return salt+':'+hash;}
function verifyPassword(pw,stored){if(!stored||!stored.includes(':'))return false;const [salt,hash]=stored.split(':');const test=crypto.scryptSync(String(pw),salt,64);return crypto.timingSafeEqual(test,Buffer.from(hash,'hex'));}
function publicUser(u){if(!u)return null;const {passwordHash,...rest}=u;return rest;}
function audit(user,action,detail){db.audit.unshift({id:uid(),at:now(),by:user?user.username:'system',role:user?user.role:'',action,detail:detail||''});db.audit=db.audit.slice(0,500);}
function notify(teacherId,title,body){const u=db.users.find(x=>x.teacherId===teacherId&&x.active!==false);if(u)db.notifications.unshift({id:uid(),userId:u.id,teacherId,title,body,read:false,at:now()});}
function nextEmployeeId(){
  const prefix=(db.settings.empPrefix||'EMP').toUpperCase(); const start=Number(db.settings.empStart||1);
  db.counters.employee=Math.max(Number(db.counters.employee||0)+1,start);
  let id; do{ id=prefix+'-'+String(db.counters.employee).padStart(3,'0'); if(db.teachers.some(t=>t.employeeId===id)) db.counters.employee++; }while(db.teachers.some(t=>t.employeeId===id));
  return id;
}
function teacherOf(user){return user&&user.teacherId?db.teachers.find(t=>t.id===user.teacherId):null;}
function classKey(portion,cls,section){return [portion||'',cls||'',section||''].join('|');}
function teacherScopes(t){
  const incharge=(t.inchargeClasses||[]).map(c=>classKey(c.portion||t.portion,c.className,c.section));
  const teaching=(t.teachingClasses||[]).map(c=>({key:classKey(c.portion||t.portion,c.className,c.section),subject:c.subject||''}));
  // Timetable periods also count as teaching assignments.
  for(const p of db.timetable) if(p.teacherId===t.id) teaching.push({key:classKey(p.portion,p.className,p.section),subject:p.subject||''});
  return {incharge:new Set(incharge),teaching};
}
function branchScope(user){
  if(user.role==='Coordinator Female Branch')return{portion:'Girls'};
  if(user.role==='Coordinator Matric Branch')return{classes:['Class 9','Class 10','Class 11','Class 12']};
  if(user.role==='Coordinator Junior Branch')return{classes:['Nursery','KG','Class 1','Class 2','Class 3','Class 4','Class 5','Class 6','Class 7','Class 8']};
  return null;
}
function branchRecord(user,r){
  const b=branchScope(user); if(!b||!r)return true;
  if(b.portion)return !r.portion||r.portion==='All'||r.portion===b.portion;
  if(b.classes)return !r.className||b.classes.includes(r.className);
  return true;
}
function scopedState(user){
  const base={settings:db.settings,me:publicUser(user),setupDone:db.users.length>0,portions:PORTIONS};
  if(user.role!=='Teacher'){
    const out={...base}; for(const c of COLLECTIONS) out[c]=db[c];
    if(branchScope(user)){ for(const c of COLLECTIONS) out[c]=db[c].filter(r=>branchRecord(user,r)); }
    if(user.role==='Accountant') out.payroll=db.payroll.filter(p=>['Approved','Paid'].includes(p.status));
    else if(user.role!=='Principal'&&user.role!=='Admin') out.payroll=[];
    if(!['Admin','Principal','Accountant'].includes(user.role)) out.expenses=[];
    if(user.role==='Reception'){out.payroll=[];out.expenses=[];out.accounts=[];}
    out.users=db.users.map(publicUser); out.audit=(user.role==='Admin'||user.role==='Principal')?db.audit.slice(0,100):[];
    out.notifications=db.notifications.filter(n=>n.userId===user.id||n.role===user.role);
    out.messages=db.messages.filter(m=>LEADERSHIP.includes(user.role)||m.senderId===user.id||m.recipientId===user.id||m.toRole===user.role);
    return out;
  }
  const t=teacherOf(user); if(!t) return {...base,...Object.fromEntries(COLLECTIONS.map(c=>[c,[]])),users:[],audit:[]};
  const {incharge,teaching}=teacherScopes(t);
  const myStudents=db.students.filter(s=>incharge.has(classKey(s.portion,s.className,s.section)));
  const myStudentIds=new Set(myStudents.map(s=>s.id));
  const teachKeys=new Set(teaching.map(x=>x.key));
  return {...base,
    teachers:[t], students:myStudents,
    fees:db.fees.filter(f=>myStudentIds.has(f.studentId)),
    attendance:db.attendance.filter(a=>myStudentIds.has(a.studentId)),
    staffAttendance:db.staffAttendance.filter(a=>a.teacherId===t.id),
    exams:db.exams.filter(e=>teaching.some(x=>x.key===classKey(e.portion,e.className,e.section)&&(!x.subject||!e.subject||x.subject===e.subject))),
    timetable:db.timetable.filter(p=>p.teacherId===t.id),
    library:db.library,libraryIssues:db.libraryIssues.filter(x=>x.teacherId===t.id),transport:[],payroll:[],expenses:[],accounts:[],
    homework:db.homework.filter(h=>incharge.has(classKey(h.portion,h.className,h.section))||teachKeys.has(classKey(h.portion,h.className,h.section))),
    inquiries:[],events:db.events,notices:db.notices,
    leaves:db.leaves.filter(l=>l.teacherId===t.id),
    messages:db.messages.filter(m=>m.senderId===user.id||m.toTeacherId===t.id||m.recipientId===user.id),
    notifications:db.notifications.filter(n=>n.userId===user.id),
    users:[publicUser(user)],audit:[]};
}
const OFFICE_WRITE={Admin:COLLECTIONS,Principal:COLLECTIONS,'Vice Principal':COLLECTIONS,'Head Teacher':COLLECTIONS,
'Coordinator Matric Branch':['students','teachers','attendance','staffAttendance','exams','timetable','homework','leaves','messages','notices','events'],
'Coordinator Junior Branch':['students','teachers','attendance','staffAttendance','exams','timetable','homework','leaves','messages','notices','events'],
'Coordinator Female Branch':['students','teachers','attendance','staffAttendance','exams','timetable','homework','leaves','messages','notices','events'],
Accountant:['fees','payroll','expenses','accounts','library','libraryIssues','messages'],Reception:['students','inquiries','events','notices','transport','messages']};
function canWrite(user,collection,record,existing){
  if(user.role!=='Teacher'){ if(!(OFFICE_WRITE[user.role]||[]).includes(collection))return false; if(branchScope(user)&&record&&!branchRecord(user,record))return false; if(collection==='payroll'&&user.role==='Accountant'&&record&&!['Approved','Paid'].includes(record.status||(existing&&existing.status)))return false; return true; }
  const t=teacherOf(user); if(!t) return false;
  const {incharge,teaching}=teacherScopes(t);
  const rec=record||existing||{};
  if(collection==='attendance'){const s=db.students.find(x=>x.id===rec.studentId);return !!s&&incharge.has(classKey(s.portion,s.className,s.section));}
  if(collection==='exams') return teaching.some(x=>x.key===classKey(rec.portion,rec.className,rec.section)&&(!x.subject||x.subject===rec.subject));
  if(collection==='homework') return incharge.has(classKey(rec.portion,rec.className,rec.section))||teaching.some(x=>x.key===classKey(rec.portion,rec.className,rec.section));
  if(collection==='leaves') return rec.teacherId===t.id;
  if(collection==='messages') return rec.senderId===user.id;
  if(collection==='notifications') return rec.userId===user.id;
  return false;
}
function sendJson(res,status,obj){const body=JSON.stringify(obj);res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(body);}
function readBody(req){return new Promise((resolve,reject)=>{let data='';req.on('data',c=>{data+=c;if(data.length>8*1024*1024){reject(new Error('Request too large'));req.destroy();}});req.on('end',()=>{try{resolve(data?JSON.parse(data):{});}catch(e){reject(new Error('Invalid JSON'));}});});}
function sessionUser(req){
  const cookie=req.headers.cookie||''; const m=cookie.match(/(?:^|;\s*)session=([^;]+)/); if(!m)return null;
  const tokenHash=crypto.createHash('sha256').update(decodeURIComponent(m[1])).digest('hex');
  const s=db.sessions.find(x=>x.tokenHash===tokenHash&&x.expires>now()); if(!s)return null;
  const u=db.users.find(x=>x.id===s.userId&&x.active!==false); return u||null;
}
function startSession(res,user){
  const token=crypto.randomBytes(32).toString('hex');
  db.sessions=db.sessions.filter(s=>s.expires>now());
  db.sessions.push({id:uid(),userId:user.id,tokenHash:crypto.createHash('sha256').update(token).digest('hex'),expires:new Date(Date.now()+365*24*3600*1000).toISOString()});
  res.setHeader('Set-Cookie',`session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${365*24*3600}`);
}
function cleanRecord(collection,body,existing){
  const rec={...(existing||{}),...body}; delete rec.password; delete rec.passwordHash;
  if(rec.portion) rec.portion=normPortion(rec.portion);
  for(const k of ['inchargeClasses','teachingClasses']) if(Array.isArray(rec[k])) for(const x of rec[k]) if(x.portion) x.portion=normPortion(x.portion);
  rec.id=existing?existing.id:uid(); rec.updatedAt=now(); if(!existing)rec.createdAt=now();
  return rec;
}
async function handleApi(req,res,url){
  const parts=url.pathname.split('/').filter(Boolean); // api, ...
  if(parts[1]==='public-info'&&req.method==='GET'){
    const directory=db.users.filter(u=>u.active!==false).map(u=>{
      const t=u.teacherId?db.teachers.find(x=>x.id===u.teacherId):null;
      const label=t?(t.inchargeClasses||[]).map(x=>x.className+' In-charge').join(', '):'';
      return {name:u.name||u.username,username:u.username,role:u.role,label,portion:t?t.portion:''};
    });
    return sendJson(res,200,{schoolName:db.settings.schoolName,tagline:db.settings.tagline,logo:db.settings.logo,theme:db.settings.theme,setupDone:db.users.length>0,directory});
  }
  if(parts[1]==='setup'&&req.method==='POST'){
    if(db.users.length) return sendJson(res,400,{error:'Setup is already complete. Please log in.'});
    const b=await readBody(req);
    if(!b.username||!b.password||String(b.password).length<6) return sendJson(res,400,{error:'Username and a password of at least 6 characters are required.'});
    if(b.schoolName) db.settings.schoolName=String(b.schoolName).slice(0,120);
    const user={id:uid(),username:String(b.username).trim().toLowerCase(),name:b.name||'Administrator',role:'Admin',passwordHash:hashPassword(b.password),active:true,createdAt:now()};
    db.users.push(user); startSession(res,user); audit(user,'setup','First Admin account created'); await save();
    return sendJson(res,200,{ok:true,state:scopedState(user)});
  }
  if(parts[1]==='login'&&req.method==='POST'){
    const b=await readBody(req);
    const user=db.users.find(u=>u.username===String(b.username||'').trim().toLowerCase()&&u.active!==false);
    if(!user||!verifyPassword(b.password||'',user.passwordHash)) return sendJson(res,401,{error:'Wrong username or password.'});
    user.lastLogin=now(); startSession(res,user); await save();
    return sendJson(res,200,{ok:true,state:scopedState(user)});
  }
  const user=sessionUser(req);
  if(!user) return sendJson(res,401,{error:'Please log in.'});
  if(parts[1]==='logout'&&req.method==='POST'){
    const cookie=req.headers.cookie||''; const m=cookie.match(/(?:^|;\s*)session=([^;]+)/);
    if(m){const h=crypto.createHash('sha256').update(decodeURIComponent(m[1])).digest('hex');db.sessions=db.sessions.filter(s=>s.tokenHash!==h);}
    res.setHeader('Set-Cookie','session=; HttpOnly; Path=/; Max-Age=0'); await save(); return sendJson(res,200,{ok:true});
  }
  if(parts[1]==='state'&&req.method==='GET') return sendJson(res,200,scopedState(user));
  if(parts[1]==='change-password'&&req.method==='POST'){
    const b=await readBody(req);
    if(!verifyPassword(b.current||'',user.passwordHash)) return sendJson(res,400,{error:'Current password is wrong.'});
    if(!b.next||String(b.next).length<6) return sendJson(res,400,{error:'New password must be at least 6 characters.'});
    user.passwordHash=hashPassword(b.next); audit(user,'change-password',''); await save(); return sendJson(res,200,{ok:true});
  }
  if(parts[1]==='settings'&&req.method==='PUT'){
    if(!LEADERSHIP.includes(user.role)) return sendJson(res,403,{error:'Only Admin, Principal, Vice Principal or Head Teacher can change settings.'});
    const b=await readBody(req); const allowed=['schoolName','tagline','logo','theme','themeName','darkMode','holidays','moduleToggles','session','idCardTagline','idCardValidity','empPrefix','empStart','schoolStart','graceMinutes','printFormat','printFormats','printerName','paperSize','printerCopies','classes','subjects','address','phone','email'];
    for(const k of allowed) if(k in b) db.settings[k]=b[k];
    audit(user,'settings','Settings updated'); await save(); return sendJson(res,200,{ok:true,settings:db.settings});
  }
  if(parts[1]==='users'&&req.method==='POST'){
    if(user.role!=='Admin'&&user.role!=='Head Teacher') return sendJson(res,403,{error:'Only Admin or Head Teacher can create logins.'});
    const b=await readBody(req);
    const role=ROLES.filter(r=>r!=='Teacher').includes(b.role)?b.role:null;
    if(!role||!b.username||!b.password||String(b.password).length<6) return sendJson(res,400,{error:'Role, username and password (6+ characters) are required.'});
    const username=String(b.username).trim().toLowerCase();
    if(db.users.some(u=>u.username===username)) return sendJson(res,400,{error:'This username is already taken.'});
    const nu={id:uid(),username,name:b.name||role,role,branch:b.branch||'',portion:b.portion||'',passwordHash:hashPassword(b.password),active:true,createdAt:now()};
    db.users.push(nu); audit(user,'create-user',role+' '+username); await save(); return sendJson(res,200,{ok:true,user:publicUser(nu)});
  }
  if(parts[1]==='users'&&parts[2]&&req.method==='DELETE'){
    if(user.role!=='Admin'&&user.role!=='Head Teacher') return sendJson(res,403,{error:'Only Admin or Head Teacher can delete logins.'});
    if(parts[2]===user.id) return sendJson(res,400,{error:'You cannot delete your own login.'});
    db.users=db.users.filter(u=>u.id!==parts[2]); audit(user,'delete-user',parts[2]); await save(); return sendJson(res,200,{ok:true});
  }
  if(parts[1]==='users'&&parts[2]&&req.method==='PUT'){
    if(user.role!=='Admin'&&user.role!=='Head Teacher') return sendJson(res,403,{error:'Only Admin or Head Teacher can edit logins.'});
    const target=db.users.find(u=>u.id===parts[2]); if(!target) return sendJson(res,404,{error:'User not found.'});
    const b=await readBody(req);
    if('active' in b) target.active=!!b.active;
    if(b.name) target.name=b.name; if(b.role&&ROLES.includes(b.role))target.role=b.role; if('branch' in b)target.branch=b.branch; if('portion' in b)target.portion=b.portion;
    if(b.password){if(String(b.password).length<6)return sendJson(res,400,{error:'Password must be at least 6 characters.'});target.passwordHash=hashPassword(b.password);}
    audit(user,'edit-user',target.username); await save(); return sendJson(res,200,{ok:true,user:publicUser(target)});
  }
  if(parts[1]==='my-attendance'&&req.method==='POST'){
    const t=teacherOf(user); if(!t) return sendJson(res,403,{error:'Only teachers mark their own attendance here.'});
    const b=await readBody(req); const today=localParts().date;
    let rec=db.staffAttendance.find(a=>a.teacherId===t.id&&a.date===today);
    if(b.action==='checkin'){
      if(rec&&rec.checkIn) return sendJson(res,400,{error:'You have already marked attendance today at '+rec.checkIn+'.'});
      const time=localParts().time;
      const [sh,sm]=String(db.settings.schoolStart||'08:00').split(':').map(Number);
      const lateAfter=sh*60+sm+Number(db.settings.graceMinutes||0);
      const [h,m]=time.split(':').map(Number);
      const status=(h*60+m>lateAfter)?'Late':'Present';
      if(!rec){rec={id:uid(),teacherId:t.id,teacherName:t.name,employeeId:t.employeeId,portion:t.portion,date:today,createdAt:now()};db.staffAttendance.unshift(rec);}
      rec.checkIn=time; rec.status=status; rec.updatedAt=now();
      audit(user,'teacher-checkin',t.name+' '+status+' '+time); await save(); return sendJson(res,200,{ok:true,record:rec});
    }
    if(b.action==='checkout'){
      if(!rec||!rec.checkIn) return sendJson(res,400,{error:'Check in first.'});
      if(rec.checkOut) return sendJson(res,400,{error:'Already checked out at '+rec.checkOut+'.'});
      rec.checkOut=localParts().time; rec.updatedAt=now();
      audit(user,'teacher-checkout',t.name+' '+rec.checkOut); await save(); return sendJson(res,200,{ok:true,record:rec});
    }
    return sendJson(res,400,{error:'Unknown action.'});
  }
  if(parts[1]==='backup'&&req.method==='GET'){
    if(user.role!=='Admin') return sendJson(res,403,{error:'Only Admin can export a backup.'});
    const copy=JSON.parse(JSON.stringify(db)); copy.sessions=[];
    for(const u of copy.users) delete u.passwordHash;
    res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="school-backup.json"'});
    return res.end(JSON.stringify(copy,null,2));
  }
  if(parts[1]==='backup'&&req.method==='POST'){
    if(user.role!=='Admin') return sendJson(res,403,{error:'Only Admin can import a backup.'});
    const b=await readBody(req);
    if(!b||typeof b!=='object'||!Array.isArray(b.students)||!Array.isArray(b.teachers)) return sendJson(res,400,{error:'This does not look like a valid backup file.'});
    const keepUsers=db.users, keepSessions=db.sessions;
    db={...defaultDb(),...b}; db.users=keepUsers; db.sessions=keepSessions;
    for(const c of COLLECTIONS) if(!Array.isArray(db[c])) db[c]=[];
    audit(user,'backup-import','Backup imported (logins kept)'); await save(); return sendJson(res,200,{ok:true,state:scopedState(user)});
  }
  if(parts[1]==='sample-data'&&req.method==='POST'){
    if(user.role!=='Admin'&&user.role!=='Principal') return sendJson(res,403,{error:'Only Admin or Principal can load sample data.'});
    const b=await readBody(req);
    if(b.action==='delete'){
      for(const c of COLLECTIONS) db[c]=db[c].filter(r=>!r.sample);
      const sampleTeacherIds=new Set(); // teacher logins for removed sample teachers
      db.users=db.users.filter(u=>!u.sample);
      audit(user,'sample-delete','Sample data removed'); await save(); return sendJson(res,200,{ok:true,state:scopedState(user)});
    }
    if(db.teachers.some(t=>t.sample)) return sendJson(res,400,{error:'Sample data is already loaded.'});
    loadSample(); audit(user,'sample-load','Sample data loaded'); await save(); return sendJson(res,200,{ok:true,state:scopedState(user)});
  }
  // Generic collection CRUD
  const collection=parts[1];
  if(COLLECTIONS.includes(collection)){
    if(req.method==='POST'){
      const b=await readBody(req);
      if(collection==='teachers'&&LEADERSHIP.includes(user.role)){
        return createTeacher(req,res,user,b);
      }
      if(collection==='messages'){
        b.senderId=user.id; b.fromName=user.name; b.fromRole=user.role; b.status=b.status||'Open'; b.at=now();
        if(user.role==='Teacher'){const t=teacherOf(user);b.fromTeacherId=t?t.id:'';b.toRole=b.toRole==='Principal'?'Principal':'Admin';delete b.toTeacherId;}
      }
      if(collection==='leaves'&&user.role==='Teacher'){const t=teacherOf(user);b.teacherId=t.id;b.teacherName=t.name;b.status='Pending';}
      if(!canWrite(user,collection,b,null)) return sendJson(res,403,{error:'You do not have permission for this.'});
      const rec=cleanRecord(collection,b,null);
      db[collection].unshift(rec);
      if(collection==='timetable') notify(rec.teacherId,'New timetable period',`${rec.day} ${rec.startTime||''} — ${rec.className} ${rec.subject||''} (${rec.portion})`);
      if(collection==='messages'&&rec.toTeacherId) notify(rec.toTeacherId,'Message from '+user.role,rec.subject||'New message');
      if(collection==='messages'&&rec.toRole) for(const u of db.users.filter(x=>x.role===rec.toRole&&x.active!==false)) db.notifications.unshift({id:uid(),userId:u.id,title:'Message from '+user.name,body:rec.subject||'New message',read:false,at:now()});
      audit(user,'create-'+collection,rec.name||rec.title||rec.subject||rec.id); await save();
      return sendJson(res,200,{ok:true,record:rec});
    }
    if((req.method==='PUT'||req.method==='DELETE')&&parts[2]){
      const idx=db[collection].findIndex(r=>r.id===parts[2]);
      if(idx<0) return sendJson(res,404,{error:'Record not found.'});
      const existing=db[collection][idx];
      if(req.method==='DELETE'){
        if(user.role==='Teacher') return sendJson(res,403,{error:'Teachers cannot delete records.'});
        if(!canWrite(user,collection,null,existing)) return sendJson(res,403,{error:'You do not have permission for this.'});
        db[collection].splice(idx,1);
        if(collection==='timetable') notify(existing.teacherId,'Timetable period removed',`${existing.day} ${existing.startTime||''} — ${existing.className} ${existing.subject||''}`);
        if(collection==='teachers'){const u=db.users.find(x=>x.teacherId===existing.id);if(u)u.active=false;}
        audit(user,'delete-'+collection,existing.name||existing.id); await save(); return sendJson(res,200,{ok:true});
      }
      const b=await readBody(req);
      if(collection==='teachers'&&LEADERSHIP.includes(user.role)) return updateTeacher(req,res,user,existing,b);
      if(!canWrite(user,collection,{...existing,...b},existing)) return sendJson(res,403,{error:'You do not have permission for this.'});
      const rec=cleanRecord(collection,b,existing); db[collection][idx]=rec;
      if(collection==='timetable'){
        notify(rec.teacherId,'Timetable updated',`${rec.day} ${rec.startTime||''} — ${rec.className} ${rec.subject||''} (${rec.portion})`);
        if(existing.teacherId!==rec.teacherId) notify(existing.teacherId,'Timetable period reassigned',`${existing.day} ${existing.className} ${existing.subject||''} is no longer yours.`);
      }
      if(collection==='messages'&&rec.toTeacherId) notify(rec.toTeacherId,'Reply from '+user.role,rec.subject||'Message updated');
      if(collection==='leaves'&&rec.teacherId&&(user.role==='Admin'||user.role==='Principal')) notify(rec.teacherId,'Leave '+rec.status,'Your leave application is '+rec.status+'.');
      audit(user,'update-'+collection,rec.name||rec.title||rec.id); await save(); return sendJson(res,200,{ok:true,record:rec});
    }
  }
  return sendJson(res,404,{error:'Not found.'});
}
async function createTeacher(req,res,user,b){
  if(!b.name) return sendJson(res,400,{error:'Teacher name is required.'});
  const username=String(b.username||'').trim().toLowerCase();
  if(username){
    if(db.users.some(u=>u.username===username)) return sendJson(res,400,{error:'This teacher username is already taken.'});
    if(!b.password||String(b.password).length<6) return sendJson(res,400,{error:'Teacher login password must be at least 6 characters.'});
  }
  const rec=cleanRecord('teachers',b,null);
  rec.employeeId=nextEmployeeId();
  rec.inchargeClasses=Array.isArray(b.inchargeClasses)?b.inchargeClasses:[];
  rec.teachingClasses=Array.isArray(b.teachingClasses)?b.teachingClasses:[];
  rec.loginUsername=username; rec.loginActive=username?b.loginActive!==false:false;
  db.teachers.unshift(rec);
  if(username) db.users.push({id:uid(),username,name:rec.name,role:'Teacher',teacherId:rec.id,passwordHash:hashPassword(b.password),active:rec.loginActive,createdAt:now()});
  audit(user,'create-teacher',rec.name+' '+rec.employeeId); await save();
  return sendJson(res,200,{ok:true,record:rec});
}
async function updateTeacher(req,res,user,existing,b){
  const username=String(b.username||existing.loginUsername||'').trim().toLowerCase();
  const linked=db.users.find(u=>u.teacherId===existing.id);
  if(username&&db.users.some(u=>u.username===username&&(!linked||u.id!==linked.id))) return sendJson(res,400,{error:'This teacher username is already taken.'});
  const rec=cleanRecord('teachers',b,existing);
  rec.employeeId=existing.employeeId; // never changes
  rec.inchargeClasses=Array.isArray(b.inchargeClasses)?b.inchargeClasses:(existing.inchargeClasses||[]);
  rec.teachingClasses=Array.isArray(b.teachingClasses)?b.teachingClasses:(existing.teachingClasses||[]);
  rec.loginUsername=username; rec.loginActive=b.loginActive!==false&&!!username;
  const idx=db.teachers.findIndex(t=>t.id===existing.id); db.teachers[idx]=rec;
  if(username){
    if(linked){linked.username=username;linked.name=rec.name;linked.active=rec.loginActive;if(b.password){if(String(b.password).length<6)return sendJson(res,400,{error:'Password must be at least 6 characters.'});linked.passwordHash=hashPassword(b.password);}}
    else{
      if(!b.password||String(b.password).length<6) return sendJson(res,400,{error:'Set a login password (6+ characters) for this teacher.'});
      db.users.push({id:uid(),username,name:rec.name,role:'Teacher',teacherId:rec.id,passwordHash:hashPassword(b.password),active:rec.loginActive,createdAt:now()});
    }
  } else if(linked) linked.active=false;
  audit(user,'update-teacher',rec.name); await save(); return sendJson(res,200,{ok:true,record:rec});
}
function loadSample(){
  const mk=(c,r)=>{const rec={id:uid(),sample:true,createdAt:now(),updatedAt:now(),...r};db[c].unshift(rec);return rec;};
  const teachersDef=[
    {name:'Imran Shahid',portion:'Boys',subject:'Mathematics',username:'imran.shahid',incharge:[{portion:'Boys',className:'Class 1',section:'A'}],teaching:[{portion:'Boys',className:'Class 5',section:'A',subject:'Mathematics'},{portion:'Boys',className:'Class 1',section:'A',subject:'English'}]},
    {name:'Saima Tariq',portion:'Girls',subject:'English',username:'saima.tariq',incharge:[{portion:'Girls',className:'Class 2',section:'A'}],teaching:[{portion:'Girls',className:'Class 6',section:'A',subject:'English'},{portion:'Girls',className:'Class 2',section:'A',subject:'Urdu'}]},
    {name:'Muhammad Bilal',portion:'Boys',subject:'Islamiyat',username:'muhammad.bilal',incharge:[{portion:'Boys',className:'Class 9',section:'A'}],teaching:[{portion:'Boys',className:'Class 9',section:'A',subject:'Islamiyat'}]},
    {name:'Rabia Khan',portion:'Girls',subject:'Science',username:'rabia.khan',incharge:[{portion:'Girls',className:'Class 4',section:'A'}],teaching:[{portion:'Girls',className:'Class 4',section:'A',subject:'Science'}]},
    {name:'Faisal Mehmood',portion:'Boys',subject:'English',username:'faisal.mehmood',incharge:[{portion:'Boys',className:'Class 5',section:'A'}],teaching:[{portion:'Boys',className:'Class 5',section:'A',subject:'English'}]}
  ];
  const teachers={};
  for(const d of teachersDef){
    const t=mk('teachers',{name:d.name,portion:d.portion,subject:d.subject,phone:'0300-0000000',qualification:'M.A / B.Ed',joiningDate:'2024-08-01',salary:45000,status:'Active',employeeId:nextEmployeeId(),inchargeClasses:d.incharge,teachingClasses:d.teaching,loginUsername:d.username,loginActive:true});
    teachers[d.username]=t;
    db.users.push({id:uid(),username:d.username,name:d.name,role:'Teacher',teacherId:t.id,passwordHash:hashPassword('teacher123'),active:true,sample:true,createdAt:now()});
  }
  const studentDefs=[];
  const boys=['Ali Ahmed','Usman Tariq','Hassan Raza','Bilal Khan','Ahmed Nawaz'];
  const boys5=['Zain Ali','Omar Farooq','Hamza Sheikh','Danish Iqbal'];
  const girls=['Fatima Noor','Ayesha Khan','Maryam Aslam','Hira Shahid','Noor Fatima'];
  const seniorBoys=['Abdullah Yusuf','Ibrahim Khalid','Yusuf Ahmed'];
  boys.forEach((n,i)=>studentDefs.push({name:n,portion:'Boys',className:'Class 1',section:'A',rollNo:i+1}));
  boys5.forEach((n,i)=>studentDefs.push({name:n,portion:'Boys',className:'Class 5',section:'A',rollNo:i+1}));
  girls.forEach((n,i)=>studentDefs.push({name:n,portion:'Girls',className:'Class 2',section:'A',rollNo:i+1}));
  seniorBoys.forEach((n,i)=>studentDefs.push({name:n,portion:'Boys',className:'Class 9',section:'A',rollNo:i+1}));
  const month=new Date().toISOString().slice(0,7);
  const students=studentDefs.map((s,i)=>mk('students',{...s,fatherName:'Father of '+s.name.split(' ')[0],phone:'0300-1111111',admissionDate:'2024-08-01',status:'Active',monthlyFee:3500}));
  students.forEach((s,i)=>{
    const paid=i%3!==2;
    mk('fees',{studentId:s.id,studentName:s.name,portion:s.portion,className:s.className,section:s.section,month,total:3500,paid:paid?3500:0,concession:0,lateFine:0,dueDate:month+'-10',status:paid?'Paid':'Pending'});
    mk('attendance',{studentId:s.id,studentName:s.name,portion:s.portion,className:s.className,section:s.section,date:new Date().toISOString().slice(0,10),status:i%7===3?'Absent':(i%11===5?'Late':'Present')});
    mk('exams',{studentId:s.id,studentName:s.name,portion:s.portion,className:s.className,section:s.section,exam:'First Term',subject:s.className==='Class 5'?'Mathematics':(s.className==='Class 9'?'Islamiyat':'English'),totalMarks:100,obtained:55+((i*7)%45)});
  });
  const imran=teachers['imran.shahid'],saima=teachers['saima.tariq'];
  mk('timetable',{portion:'Boys',className:'Class 5',section:'A',subject:'Mathematics',teacherId:imran.id,teacherName:imran.name,day:'Monday',period:1,startTime:'08:00',endTime:'08:40',room:'Room 5'});
  mk('timetable',{portion:'Boys',className:'Class 1',section:'A',subject:'English',teacherId:imran.id,teacherName:imran.name,day:'Monday',period:2,startTime:'08:40',endTime:'09:20',room:'Room 1'});
  mk('timetable',{portion:'Girls',className:'Class 6',section:'A',subject:'English',teacherId:saima.id,teacherName:saima.name,day:'Monday',period:1,startTime:'08:00',endTime:'08:40',room:'Room 6'});
  mk('library',{title:'English Grammar Basics',author:'Sample Author',copies:10,available:8,portion:'Boys',status:'Available'});
  mk('transport',{route:'Route 1 — Main Road',vehicle:'Bus A',driver:'Sample Driver',capacity:40,students:28,portion:'Boys',status:'Active'});
  mk('payroll',{teacherId:imran.id,teacherName:imran.name,employeeId:imran.employeeId,portion:'Boys',month,basic:45000,allowances:5000,deductions:1000,net:49000,status:'Pending'});
  mk('expenses',{date:new Date().toISOString().slice(0,10),category:'Utilities',amount:18000,note:'Sample electricity bill',portion:'Boys',status:'Paid'});
  mk('libraryIssues',{title:'English Grammar Basics',issuedTo:'Ali Ahmed',issueDate:new Date().toISOString().slice(0,10),dueDate:new Date(Date.now()+7*86400000).toISOString().slice(0,10),fine:0,status:'Issued',portion:'Boys'});
  mk('accounts',{date:new Date().toISOString().slice(0,10),type:'Income',category:'Fees',amount:52500,note:'Sample fee collection',portion:'Boys'});
  mk('homework',{portion:'Boys',className:'Class 5',section:'A',subject:'Mathematics',title:'Exercise 4.2 questions 1-10',dueDate:new Date(Date.now()+86400000).toISOString().slice(0,10),teacherName:imran.name});
  mk('inquiries',{name:'Sample Parent',phone:'0300-2222222',portion:'Boys',className:'Class 1',status:'New',date:new Date().toISOString().slice(0,10)});
  mk('events',{title:'Annual Sports Day',date:new Date(Date.now()+7*86400000).toISOString().slice(0,10),portion:'All',note:'Sample event'});
  mk('notices',{title:'Welcome',body:'Sample notice: school timing is 8:00 AM.',portion:'All',date:new Date().toISOString().slice(0,10)});
  mk('messages',{fromName:saima.name,fromRole:'Teacher',fromTeacherId:saima.id,toRole:'Admin',subject:'Timetable change request',body:'Please move my Monday period if possible. (Sample)',type:'Request',status:'Pending',at:now()});
}
const MIME={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.json':'application/json'};
let dbReady=null;
function ensureDb(){ if(!dbReady) dbReady=loadDb(); return dbReady; }
async function handler(req,res){
  try{
    await ensureDb();
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')) return await handleApi(req,res,url);
    let file=url.pathname==='/'?'index.html':url.pathname.slice(1);
    file=path.normalize(file).replace(/^(\.\.[/\\])+/, '');
    const full=path.join(PUBLIC_DIR,file);
    if(!full.startsWith(PUBLIC_DIR)||!fs.existsSync(full)||fs.statSync(full).isDirectory()){
      const index=path.join(PUBLIC_DIR,'index.html');
      res.writeHead(200,{'Content-Type':'text/html'}); return res.end(fs.readFileSync(index));
    }
    res.writeHead(200,{'Content-Type':MIME[path.extname(full)]||'application/octet-stream','Cache-Control':'no-cache'});
    res.end(fs.readFileSync(full));
  }catch(e){ console.error(e); if(!res.headersSent) sendJson(res,500,{error:e.message||'Server error'}); }
}
const server=http.createServer(handler);
if(require.main===module){
  ensureDb().then(()=>server.listen(PORT,()=>console.log('School Management System running on port '+PORT))).catch(e=>{console.error('Failed to start:',e);process.exit(1);});
}
module.exports=handler;
module.exports.handler=handler;
module.exports.server=server;
