'use strict';
let S=null, view='dashboard', portion='Boys', searchText='', ttTab='class', ttClass='Class 1', ttTeacher='';
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>'Rs '+Number(n||0).toLocaleString();
const today=()=>new Date().toISOString().slice(0,10);
function toast(msg){const t=$('#toast');t.textContent=msg;t.style.display='block';setTimeout(()=>t.style.display='none',3400);}
async function api(path,opts){
  const r=await fetch(path,{headers:{'Content-Type':'application/json'},...(opts||{})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||('Error '+r.status));
  return data;
}
async function reload(){S=await api('/api/state');applyTheme();render();}
const THEMES={'Emerald Gold':'#0d9488','Royal Navy':'#1d4ed8','Deep Purple':'#7c3aed','Maroon Gold':'#9f1239','Forest':'#15803d'};
function applyTheme(){const st=S&&S.settings;if(st){document.documentElement.style.setProperty('--theme',(THEMES[st.themeName]||st.theme||'#0d9488'));document.body.classList.toggle('dark',!!st.darkMode);document.title=st.schoolName+' — School Management System';}}
function isTeacher(){return S.me.role==='Teacher';}
function canWrite(coll){
  const coord=['students','teachers','attendance','staffAttendance','exams','timetable','homework','leaves','messages','notices','events'];
  const map={Admin:1,Principal:1,'Vice Principal':1,'Head Teacher':1,'Coordinator Matric Branch':coord,'Coordinator Junior Branch':coord,'Coordinator Female Branch':coord,Accountant:['fees','payroll','expenses','accounts','library','libraryIssues','messages'],Reception:['students','inquiries','events','notices','transport','messages']};
  if(isTeacher())return ['attendance','exams','homework','leaves','messages'].includes(coll);
  const m=map[S.me.role];return m===1||(Array.isArray(m)&&m.includes(coll));
}
function inPortion(r){return portion==='All'||!r.portion||r.portion==='All'||r.portion===portion;}
function filtered(coll){return (S[coll]||[]).filter(inPortion);}
function pill(v){const good=['Present','Paid','Active','Approved','Available','Collected','Pass'];const bad=['Absent','Pending','Overdue','Rejected','Fail','Inactive'];const warn=['Late','Partial','Leave','New'];
  const cls=good.includes(v)?'good':bad.includes(v)?'bad':warn.includes(v)?'warn':'';return `<span class="pill ${cls}">${esc(v||'')}</span>`;}

async function boot(){
  try{const info=await api('/api/public-info');
    if(info.theme)document.documentElement.style.setProperty('--theme',info.theme);
    document.title=(info.schoolName||'School')+' — School Management System';
    try{S=await api('/api/state');applyTheme();render();}
    catch(e){renderLogin(info);}
  }catch(e){$('#app').innerHTML='<div class="empty">Could not connect to the server.</div>';}
}
function initials(name){return String(name||'?').split(/\s+/).filter(Boolean).slice(0,2).map(w=>w[0].toUpperCase()).join('')||'?';}
function studentAvatar(st,cls){return st&&st.photo?`<img class="student-photo ${cls||''}" src="${st.photo}" alt="${esc(st.name||'Student')} photo">`:`<span class="student-photo initials ${cls||''}">${esc(initials(st&&st.name))}</span>`;}
let pendingStudentPhoto='';
const PHOTOS={
 building:'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?q=80&w=1800&auto=format&fit=crop',
 campus:'https://images.unsplash.com/photo-1562774053-701939374585?q=80&w=1800&auto=format&fit=crop',
 classroom:'https://images.unsplash.com/photo-1509062522246-3755977927d7?q=80&w=1600&auto=format&fit=crop',
 room:'https://images.unsplash.com/photo-1580582932707-520aed937b7b?q=80&w=1600&auto=format&fit=crop',
 kids:'https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?q=80&w=1600&auto=format&fit=crop',
 schoolkids:'https://images.unsplash.com/photo-1577896851231-70ef18881754?q=80&w=1600&auto=format&fit=crop',
 library:'https://images.unsplash.com/photo-1507842217343-583bb7270b66?q=80&w=1600&auto=format&fit=crop',
 books:'https://images.unsplash.com/photo-1524995997946-a1c2e315a42f?q=80&w=1600&auto=format&fit=crop',
 students:'https://images.unsplash.com/photo-1571260899304-425eee4c7efc?q=80&w=1600&auto=format&fit=crop',
 education:'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?q=80&w=1600&auto=format&fit=crop',
 study:'https://images.unsplash.com/photo-1588072432836-e10032774350?q=80&w=1600&auto=format&fit=crop'};
function photoImg(key,cls,alt){return `<img class="${cls||'photo-img'}" src="${PHOTOS[key]||PHOTOS.building}" alt="${esc(alt||'School photo')}" loading="lazy" onerror="this.style.display='none'">`;}
function avatarStyle(name){const g=[['#0d9488','#d4a017'],['#7c3aed','#f59e0b'],['#2563eb','#06b6d4'],['#9f1239','#f59e0b'],['#15803d','#84cc16'],['#0f766e','#2563eb']];let h=0;for(const ch of String(name||''))h=(h*31+ch.charCodeAt(0))%997;const c=g[h%g.length];return `background:linear-gradient(135deg,${c[0]},${c[1]})`;}
function rolePill(role){return `<span class="role-pill">${esc(role)}</span>`;}
function filterTiles(q){q=String(q||'').toLowerCase();document.querySelectorAll('.user-tile').forEach(t=>{t.style.display=t.textContent.toLowerCase().includes(q)?'':'none';});}

function pickUser(username,el){
  document.querySelectorAll('.user-tile').forEach(t=>t.classList.remove('selected'));
  if(el)el.classList.add('selected');
  const u=$('#f_user'); if(u)u.value=username;
  const pw=$('#f_pass'); if(pw)pw.focus();
}
function renderLogin(info){
  const setup=!info.setupDone;
  const dir=info.directory||[];
  const office=dir.filter(u=>u.role!=='Teacher');
  const teachers=dir.filter(u=>u.role==='Teacher');
  const tile=u=>`<button type="button" class="user-tile" onclick="pickUser('${esc(u.username)}',this)">
      <span class="avatar" style="${avatarStyle(u.name+u.role)}">${esc(initials(u.name))}</span>
      <span class="tile-text"><b>${esc(u.name)}</b>
      <span>${rolePill(u.role)}${u.label?` <span class="tile-label">${esc(u.label)}</span>`:''}</span>
      <span class="tile-user">@${esc(u.username)}${u.portion?' · '+esc(u.portion)+' Portion':''}</span></span></button>`;
  $('#app').innerHTML=`<div class="login-wrap"><div class="login-split">
    <div class="login-photo">${photoImg('building','login-photo-img','School building')}<div class="login-photo-text">${info.logo?`<img class="logo" src="${info.logo}" alt="School logo">`:''}<h1>${esc(info.schoolName||'My School')}</h1><p>${esc(info.tagline||'School Management System')}</p></div></div>
    <div class="login-card">
    <div id="loginError"></div>
    ${setup?`<p style="color:var(--muted)">First-time setup: create your Admin account. You will use this to log in and add teachers, students and other logins.</p>
    <div class="field"><label>School name</label><input id="f_school" placeholder="e.g. Bright Future School"></div>
    <div class="field"><label>Your name</label><input id="f_name" placeholder="Administrator"></div>`
    :`<h2 class="who">Who is signing in?</h2>
    <p class="who-sub">Click your name, then enter your password. Teachers: your tile shows your in-charge class, and your dashboard opens for exactly those classes.</p>
    <p class="who-sub"><b>Your login never expires on this device</b> — you stay signed in until you tap Logout.</p>
    <div class="field"><input type="search" placeholder="Search by name, username or class (e.g. Class 7)..." oninput="filterTiles(this.value)"></div>
    ${office.length?`<div class="tile-group">Office · ${office.length} user(s)</div><div class="tiles">${office.map(tile).join('')}</div>`:''}
    ${teachers.length?`<div class="tile-group">Teachers · ${teachers.length} user(s)</div><div class="tiles">${teachers.map(tile).join('')}</div>`:''}`}
    <div class="field"><label>Username</label><input id="f_user" autocomplete="username" placeholder="Username"></div>
    <div class="field"><label>Password</label><input id="f_pass" type="password" autocomplete="${setup?'new-password':'current-password'}" placeholder="Password"></div>
    <button class="btn-primary" style="width:100%;padding:14px" onclick="doLogin(${setup})">${setup?'Create Admin Account & Start':'Log In'}</button>
    ${setup?'<p style="color:var(--muted);font-size:13px">Keep this password safe. Teacher and office logins are created later inside Settings and Teachers.</p>':''}
  </div></div></div>`;
  $('#f_pass').addEventListener('keydown',e=>{if(e.key==='Enter')doLogin(setup);});
}
async function doLogin(setup){
  try{
    const body={username:$('#f_user').value,password:$('#f_pass').value};
    if(setup){body.schoolName=$('#f_school').value;body.name=$('#f_name').value;}
    const r=await api(setup?'/api/setup':'/api/login',{method:'POST',body:JSON.stringify(body)});
    S=r.state;applyTheme();view='dashboard';portion='Boys';render();
    toast(setup?'Welcome! Your Admin account is ready.':'Welcome back, '+S.me.name);
  }catch(e){$('#loginError').innerHTML=`<div class="error">${esc(e.message)}</div>`;}
}
async function logout(){await api('/api/logout',{method:'POST',body:'{}'});location.reload();}

const NAV_GROUPS=[['Overview',[['dashboard','Dashboard'],['notices','Notice Board'],['events','Calendar & Events'],['messages','Messages & Requests']]],
['School',[['students','Students'],['teachers','Teachers & Staff'],['attendance','Attendance'],['staffAttendance','Staff Attendance'],['exams','Exams & Results'],['timetable','Timetable'],['homework','Homework'],['leaves','Leave Applications'],['inquiries','Admission Inquiries']]],
['Finance',[['fees','Fees & Challans'],['payroll','Salaries / Payroll'],['expenses','Expenses'],['accounts','Accounts']]],
['Campus',[['library','Library'],['libraryIssues','Library Issue / Return'],['transport','Transport']]],
['System',[['reports','Reports'],['settings','Settings']]]];
const NAV_OFFICE=NAV_GROUPS.flatMap(g=>g[1]);
const NAV_TEACHER=[['dashboard','Dashboard'],['students','My Class Students'],['attendance','Class Attendance'],['fees','Fees (My Class)'],['exams','Results'],['timetable','My Timetable'],['homework','Homework'],['leaves','My Leave'],['messages','Messages & Requests'],['notices','Notice Board'],['settings','My Account']];
function render(){
  const nav=isTeacher()?NAV_TEACHER:NAV_OFFICE;
  const unread=(S.notifications||[]).filter(n=>!n.read).length;
  const st=S.settings;
  $('#app').innerHTML=`<div class="layout">
    <aside class="sidebar">
      <div class="brand">${st.logo?`<img src="${st.logo}" alt="logo">`:''}<div><b>${esc(st.schoolName)}</b><span>${esc(S.me.name)} · ${esc(S.me.role)}</span></div></div>
      <nav>${isTeacher()?nav.map(([k,label])=>`<button class="nav-item ${view===k?'active':''}" onclick="go('${k}')"><span>${label}</span>${k==='messages'&&unread?`<span class="badge">${unread}</span>`:''}</button>`).join(''):NAV_GROUPS.map(([g,items])=>`<div class="nav-group">${g}</div>`+items.filter(([k])=>!(S.settings.moduleToggles&&S.settings.moduleToggles[k]===false)).map(([k,label])=>`<button class="nav-item ${view===k?'active':''}" onclick="go('${k}')"><span>${label}</span>${k==='messages'&&unread?`<span class="badge">${unread}</span>`:''}</button>`).join('')).join('')}</nav>
      <button class="nav-item logout-btn" onclick="logout()"><span>Log Out</span></button>
    </aside>
    <main class="main">
      <div class="topbar"><h2>${esc((nav.find(n=>n[0]===view)||['','Dashboard'])[1])}</h2>
      ${isTeacher()?'':`<div class="portions">${['All','Boys','Girls'].map(p=>`<button class="${portion===p?'active':''}" onclick="setPortion('${p}')">${p==='All'?'All Portions':p+' Portion'}</button>`).join('')}</div>`}
      </div>
      <div id="content"></div>
    </main></div>`;
  renderView();
}
function go(v){view=v;searchText='';render();}
function setPortion(p){portion=p;render();}
function renderView(){
  const c=$('#content');
  if(view==='dashboard')return renderDashboard(c);
  if(view==='timetable')return renderTimetable(c);
  if(view==='messages')return renderMessages(c);
  if(view==='reports')return renderReports(c);
  if(view==='settings')return renderSettings(c);
  if(view==='attendance')return renderAttendance(c);
  return renderModule(c,view);
}
function statCard(num,lbl){return `<div class="card"><div class="num">${esc(num)}</div><div class="lbl">${esc(lbl)}</div></div>`;}
function renderDashboard(c){
  if(isTeacher())return renderTeacherDashboard(c);
  const students=filtered('students'),teachers=filtered('teachers'),fees=filtered('fees');
  const att=filtered('attendance').filter(a=>a.date===today());
  const present=att.filter(a=>a.status==='Present'||a.status==='Late').length;
  const collected=fees.reduce((s,f)=>s+Number(f.paid||0),0);
  const pending=fees.reduce((s,f)=>s+Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0)),0);
  const staffToday=(S.staffAttendance||[]).filter(a=>a.date===today()&&(portion==='All'||a.portion===portion));
  const portionCards=['Boys','Girls'].map(p=>{
    const ps=S.students.filter(s=>s.portion===p),pt=S.teachers.filter(t=>t.portion===p);
    const pa=S.attendance.filter(a=>a.portion===p&&a.date===today());
    const pp=pa.filter(a=>a.status==='Present'||a.status==='Late').length;
    const pf=S.fees.filter(f=>f.portion===p);
    return `<div class="card portion-card">${photoImg(p==='Boys'?'schoolkids':'kids','portion-photo',p+' portion students')}<div class="portion-body"><b>${p} Portion</b><div class="lbl">${ps.length} students · ${pt.length} teachers</div>
      <div class="lbl">Attendance today: ${pa.length?Math.round(pp/pa.length*100)+'%':'not marked'}</div>
      <div class="lbl">Fees collected ${money(pf.reduce((s,f)=>s+Number(f.paid||0),0))}</div>
      <button class="btn-sm" style="margin-top:8px" onclick="setPortion('${p}')">Open ${p}</button></div></div>`;
  }).join('');
  c.innerHTML=`<div class="hero">${photoImg('campus','hero-img','School campus')}<div class="hero-text"><h3>${esc(S.settings.schoolName)}</h3><p>Boys & Girls portions · ${esc(S.settings.session||'')} · Welcome, ${esc(S.me.name)} (${esc(S.me.role)})</p>
    <div class="quick">${[['students','Students'],['fees','Fees'],['attendance','Attendance'],['timetable','Timetable'],['messages','Messages'],['reports','Reports']].map(([k,l])=>`<button onclick="go('${k}')">${l}</button>`).join('')}</div></div></div>
    ${S.students.length===0?`<div class="panel"><h3>Getting started</h3><p style="color:var(--muted)">Your system is empty. Add students and teachers, or load sample data to see how everything works (sample data can be removed in one click from Settings).</p>
      <button class="btn-primary" onclick="sampleData('load')">Load Sample Data</button>
      <button onclick="go('teachers')">Add a Teacher</button><button onclick="go('students')">Add a Student</button></div>`:''}
    <div class="cards">
      ${statCard(students.length,'Students ('+(portion==='All'?'All Portions':portion)+')')}
      ${statCard(teachers.length,'Teachers')}
      ${statCard(att.length?present+' / '+att.length:'—','Students present today')}
      ${statCard(staffToday.length+' / '+teachers.length,'Teachers checked in today')}
      ${statCard(money(collected),'Fees collected')}
      ${statCard(money(pending),'Fees pending')}
    </div>
    <div class="cards">${portionCards}</div>
    <div class="gallery-strip">${[['classroom','Classrooms'],['library','Library'],['students','Campus Life'],['education','Learning']].map(([k,l])=>`<div class="gallery-item">${photoImg(k,'gallery-img',l)}<span>${l}</span></div>`).join('')}</div>
    <details class="panel"><summary><b>More Insights</b></summary>
      <div class="cards" style="margin-top:16px">${statCard(filtered('library').length,'Library books')}${statCard(filtered('transport').length,'Transport routes')}${statCard(filtered('inquiries').filter(i=>i.status==='New').length,'New admission inquiries')}${statCard(filtered('leaves').filter(l=>l.status==='Pending').length,'Pending leave applications')}${statCard(money(filtered('expenses').reduce((s,e)=>s+Number(e.amount||0),0)),'Total expenses')}${statCard(filtered('events').length,'Calendar events')}</div>
    </details>
    ${notificationsPanel()}
    <div class="panel"><h3>Today's timetable periods</h3>${timetableTable(filtered('timetable').filter(p=>p.day===dayName()))}</div>`;
}
function dayName(){return ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][new Date().getDay()];}
function notificationsPanel(){
  const notes=(S.notifications||[]).slice(0,8);
  if(!notes.length)return '';
  return `<div class="panel"><h3>Notifications ${notes.some(n=>!n.read)?`<button class="btn-sm" onclick="markNotesRead()">Mark all read</button>`:''}</h3>
    ${notes.map(n=>`<div class="msg"><b>${esc(n.title)}</b> ${n.read?'':'<span class="badge">new</span>'}<div>${esc(n.body||'')}</div><div class="meta">${esc((n.at||'').slice(0,16).replace('T',' '))}</div></div>`).join('')}</div>`;
}
async function markNotesRead(){for(const n of S.notifications.filter(x=>!x.read)){try{await api('/api/notifications/'+n.id,{method:'PUT',body:JSON.stringify({read:true})});}catch(e){}}await reload();}
async function sampleData(action){
  if(action==='delete'&&!confirm('Remove all sample data? Your real records will not be touched.'))return;
  try{const r=await api('/api/sample-data',{method:'POST',body:JSON.stringify({action})});S=r.state;render();toast(action==='load'?'Sample data loaded. Sample teacher login is in the README.':'Sample data removed.');}
  catch(e){toast(e.message);}
}
function renderTeacherDashboard(c){
  const t=S.teachers[0]||{};
  const mine=(S.staffAttendance||[]).find(a=>a.date===today());
  const att=(S.attendance||[]).filter(a=>a.date===today());
  const counts={Present:0,Absent:0,Late:0,Leave:0};
  att.forEach(a=>{if(counts[a.status]!=null)counts[a.status]++;});
  const fees=S.fees||[];
  const pending=fees.reduce((s,f)=>s+Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0)),0);
  const periods=(S.timetable||[]).filter(p=>p.day===dayName()).sort((a,b)=>String(a.startTime).localeCompare(String(b.startTime)));
  c.innerHTML=`
    <div class="hero hero-sm">${photoImg('classroom','hero-img','Classroom')}<div class="hero-text"><h3>Welcome, ${esc(t.name||S.me.name)}</h3><p>Teacher Dashboard · ${esc(S.settings.schoolName)}</p></div></div>
    <div class="panel"><h3>My Attendance Today — ${esc(t.name||S.me.name)} ${t.employeeId?'('+esc(t.employeeId)+')':''}</h3>
      ${mine&&mine.checkIn?`<p>Checked in at <b>${esc(mine.checkIn)}</b> ${pill(mine.status)} ${mine.checkOut?'· Checked out at <b>'+esc(mine.checkOut)+'</b>':''}</p>
        ${mine.checkOut?'':'<button class="btn-primary" onclick="myAttendance(\'checkout\')">Check Out</button>'}`
      :`<p style="color:var(--muted)">You have not marked your attendance today. School start ${esc(S.settings.schoolStart)} (+${esc(S.settings.graceMinutes)} min grace).</p>
        <button class="btn-primary" style="padding:12px 22px" onclick="myAttendance('checkin')">Mark My Attendance (Check In)</button>`}
      <p style="color:var(--muted);font-size:13px">Linked with Admin &amp; Principal — your attendance, class and requests are visible to them.</p>
    </div>
    <div class="cards">
      ${statCard((S.students||[]).length,'Students in my in-charge class(es)')}
      ${statCard(counts.Present+counts.Late,'Present today')}
      ${statCard(counts.Absent,'Absent today')}
      ${statCard(counts.Late,'Late today')}
      ${statCard(money(pending),'My class fees pending')}
      ${statCard(periods.length,'My periods today')}
    </div>
    <div class="panel"><h3>My in-charge class(es)</h3>
      ${(t.inchargeClasses||[]).length?t.inchargeClasses.map(x=>`<span class="pill">${esc(x.portion)} · ${esc(x.className)} ${esc(x.section||'')}</span>`).join(' '):'<span class="empty">No class assigned yet. Please ask Admin/Principal.</span>'}
      <h3 style="margin-top:16px">Classes I teach</h3>
      ${(t.teachingClasses||[]).length?t.teachingClasses.map(x=>`<span class="pill">${esc(x.portion)} · ${esc(x.className)} ${esc(x.section||'')} · ${esc(x.subject)}</span>`).join(' '):'<span style="color:var(--muted)">From timetable periods.</span>'}
    </div>
    ${notificationsPanel()}
    <div class="panel"><h3>Today's Periods</h3>${timetableTable(periods)}</div>
    <div class="panel"><h3>My attendance history</h3>${simpleTable(['Date','Check In','Check Out','Status'],(S.staffAttendance||[]).slice(0,31).map(a=>[a.date,a.checkIn||'',a.checkOut||'',pill(a.status)]))}</div>`;
}
async function myAttendance(action){
  try{const r=await api('/api/my-attendance',{method:'POST',body:JSON.stringify({action})});
    toast(action==='checkin'?('Attendance marked: '+r.record.status+' at '+r.record.checkIn):('Checked out at '+r.record.checkOut));
    await reload();
  }catch(e){toast(e.message);}
}
function simpleTable(headers,rows){
  if(!rows.length)return '<div class="empty">Nothing here yet.</div>';
  return `<table><thead><tr>${headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(v=>`<td>${v==null?'':v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function timetableTable(periods){
  const rows=[...periods].sort((a,b)=>(a.day||'').localeCompare(b.day||'')||String(a.startTime).localeCompare(String(b.startTime)))
    .map(p=>[esc(p.day),esc((p.startTime||'')+(p.endTime?'–'+p.endTime:'' )),esc(p.portion),esc(p.className+' '+(p.section||'')),esc(p.subject),esc(p.teacherName||''),esc(p.room||'')]);
  return simpleTable(['Day','Time','Portion','Class','Subject','Teacher','Room'],rows);
}

/* ---------- Generic modules ---------- */
const F={
  portion:{k:'portion',label:'Portion',type:'select',options:()=>['Boys','Girls','Unassigned']},
  className:{k:'className',label:'Class',type:'select',options:()=>S.settings.classes||[]},
  section:{k:'section',label:'Section',type:'text',def:'A'},
  subject:{k:'subject',label:'Subject',type:'select',options:()=>S.settings.subjects||[]},
  student:{k:'studentId',label:'Student',type:'select',options:()=>filtered('students').map(s=>({v:s.id,t:`${s.name} — ${s.portion} ${s.className} ${s.section||''} (Roll ${s.rollNo||''})`}))},
  teacher:{k:'teacherId',label:'Teacher',type:'select',options:()=>(S.teachers||[]).map(t=>({v:t.id,t:`${t.name} (${t.employeeId||''}) — ${t.portion}`}))},
};
function txt(k,label,def){return {k,label,type:'text',def};}
function num(k,label,def){return {k,label,type:'number',def};}
function dateF(k,label){return {k,label,type:'date',def:today()};}
function sel(k,label,options){return {k,label,type:'select',options:()=>options};}
function area(k,label){return {k,label,type:'textarea'};}
const MODULES={
 students:{title:'Student',studentForm:true,cols:[['Photo',r=>studentAvatar(r)],['Name',r=>esc(r.name)],['Portion',r=>esc(r.portion)],['Class',r=>esc(r.className+' '+(r.section||''))],['Roll',r=>esc(r.rollNo)],['Father',r=>esc(r.fatherName)],['Phone',r=>esc(r.phone)],['Status',r=>pill(r.status||'Active')]],
  fields:[txt('name','Student name'),F.portion,F.className,F.section,num('rollNo','Roll number'),txt('fatherName','Father name'),txt('phone','Parent phone'),dateF('admissionDate','Admission date'),num('monthlyFee','Monthly fee'),sel('status','Status',['Active','Left','Graduated'])],
  actions:r=>`<button class="btn-sm" onclick="viewStudent('${r.id}')">Profile</button> <button class="btn-sm" onclick="printDoc('idcard','${r.id}')">ID Card</button> <button class="btn-sm" onclick="printDoc('reportcard','${r.id}')">Report Card</button>`},
 teachers:{title:'Teacher',cols:[['Employee ID',r=>esc(r.employeeId)],['Name',r=>esc(r.name)],['Portion',r=>esc(r.portion)],['Subject',r=>esc(r.subject)],['In-charge',r=>(r.inchargeClasses||[]).map(x=>esc(x.className+' '+(x.section||''))).join(', ')],['Login',r=>esc(r.loginUsername||'—')],['Status',r=>pill(r.status||'Active')]],
  fields:[txt('name','Teacher name'),F.portion,F.subject,txt('phone','Phone'),txt('qualification','Qualification'),dateF('joiningDate','Joining date'),num('salary','Monthly salary'),sel('status','Status',['Active','Left'])],teacherForm:true},
 fees:{title:'Fee Record',cols:[['Student',r=>esc(r.studentName)],['Class',r=>esc(r.portion+' '+r.className+' '+(r.section||''))],['Month',r=>esc(r.month)],['Total',r=>money(r.total)],['Paid',r=>money(r.paid)],['Balance',r=>money(Math.max(0,Number(r.total||0)+Number(r.lateFine||0)-Number(r.concession||0)-Number(r.paid||0)))],['Due',r=>esc(r.dueDate)],['Status',r=>pill(r.status)]],
  fields:[F.student,txt('month','Month (YYYY-MM)',new Date().toISOString().slice(0,7)),num('total','Total fee'),num('paid','Paid amount',0),num('concession','Concession',0),num('lateFine','Late fine',0),dateF('dueDate','Due date'),sel('status','Status',['Pending','Partial','Paid','Overdue'])],
  actions:r=>`<button class="btn-sm" onclick="feeDetails('${r.id}')">Details</button> <button class="btn-sm" onclick="printDoc('challan','${r.id}')">Challan (3 Copies)</button> <button class="btn-sm" onclick="whatsappFee('${r.id}')">WhatsApp Parent</button> ${!isTeacher()&&r.status!=='Paid'?`<button class="btn-sm" onclick="collectFee('${r.id}')">Collect</button>`:''}`},
 staffAttendance:{title:'Staff Attendance',cols:[['Teacher',r=>esc(r.teacherName)],['Employee ID',r=>esc(r.employeeId)],['Portion',r=>esc(r.portion)],['Date',r=>esc(r.date)],['Check In',r=>esc(r.checkIn)],['Check Out',r=>esc(r.checkOut)],['Status',r=>pill(r.status)]],
  fields:[F.teacher,dateF('date','Date'),{k:'checkIn',label:'Check-in time',type:'time'},{k:'checkOut',label:'Check-out time',type:'time'},sel('status','Status',['Present','Late','Absent','Leave'])]},
 exams:{title:'Exam Marks',cols:[['Student',r=>esc(r.studentName)],['Class',r=>esc(r.portion+' '+r.className+' '+(r.section||''))],['Exam',r=>esc(r.exam)],['Subject',r=>esc(r.subject)],['Marks',r=>esc(r.obtained+' / '+r.totalMarks)],['%',r=>r.totalMarks?Math.round(r.obtained/r.totalMarks*100)+'%':''],['Grade',r=>grade(r.totalMarks?r.obtained/r.totalMarks*100:0)]],
  fields:[F.student,txt('exam','Exam name','First Term'),F.subject,num('totalMarks','Total marks',100),num('obtained','Obtained marks')],
  actions:r=>`<button class="btn-sm" onclick="printDoc('reportcard','${r.studentId}')">Report Card</button>`},
 library:{title:'Book',cols:[['Title',r=>esc(r.title)],['Author',r=>esc(r.author)],['Copies',r=>esc(r.copies)],['Available',r=>esc(r.available)],['Issued To',r=>esc(r.issuedTo)],['Status',r=>pill(r.status)]],
  fields:[txt('title','Book title'),txt('author','Author'),num('copies','Total copies',1),num('available','Available',1),txt('issuedTo','Issued to'),dateF('issueDate','Issue date'),sel('status','Status',['Available','Issued','Overdue'])]},
 transport:{title:'Transport Route',cols:[['Route',r=>esc(r.route)],['Vehicle',r=>esc(r.vehicle)],['Driver',r=>esc(r.driver)],['Capacity',r=>esc(r.capacity)],['Students',r=>esc(r.students)+(Number(r.students)>Number(r.capacity)?' ⚠ over capacity':'')],['Doc Expiry',r=>esc(r.docExpiry||'')],['Portion',r=>esc(r.portion)],['Status',r=>pill(r.status)]],
  fields:[txt('route','Route'),txt('vehicle','Vehicle'),txt('driver','Driver'),txt('driverPhone','Driver phone'),num('capacity','Capacity'),num('students','Students on route'),dateF('docExpiry','Vehicle document expiry'),F.portion,sel('status','Status',['Active','Inactive'])]},
 payroll:{title:'Salary Record',cols:[['Teacher',r=>esc(r.teacherName)],['Employee ID',r=>esc(r.employeeId)],['Month',r=>esc(r.month)],['Basic',r=>money(r.basic)],['Allowances',r=>money(r.allowances)],['Deductions',r=>money(r.deductions)],['Net',r=>money(r.net)],['Status',r=>pill(r.status)]],
  fields:[F.teacher,txt('month','Month (YYYY-MM)',new Date().toISOString().slice(0,7)),num('basic','Basic salary'),num('allowances','Allowances',0),num('deductions','Deductions',0),sel('status','Status',['Pending','Approved','Paid'])],
  actions:r=>`<button class="btn-sm" onclick="printDoc('salary','${r.id}')">Salary Slip</button> ${S.me.role==='Principal'&&r.status==='Pending'?`<button class="btn-sm btn-primary" onclick="salaryAction('${r.id}','Approved')">Approve → Accountant</button>`:''} ${S.me.role==='Accountant'&&r.status==='Approved'?`<button class="btn-sm btn-primary" onclick="salaryAction('${r.id}','Paid')">Pay Salary</button>`:''}`},
 expenses:{title:'Expense',cols:[['Date',r=>esc(r.date)],['Category',r=>esc(r.category)],['Amount',r=>money(r.amount)],['Portion',r=>esc(r.portion)],['Note',r=>esc(r.note)],['Status',r=>pill(r.status||'Paid')]],
  fields:[dateF('date','Date'),sel('category','Category',['Utilities','Stationery','Maintenance','Transport','Events','Salaries','Miscellaneous']),num('amount','Amount'),F.portion,txt('note','Note'),sel('status','Status',['Paid','Pending'])]},
 libraryIssues:{title:'Library Issue',cols:[['Book',r=>esc(r.title)],['Issued To',r=>esc(r.issuedTo)],['Issue Date',r=>esc(r.issueDate)],['Due Date',r=>esc(r.dueDate)],['Fine',r=>money(r.fine)],['Status',r=>pill(r.status)]],
  fields:[txt('title','Book title'),txt('issuedTo','Issued to (student/teacher)'),dateF('issueDate','Issue date'),dateF('dueDate','Due date'),num('fine','Fine',0),F.portion,sel('status','Status',['Issued','Returned','Overdue'])],
  actions:r=>r.status!=='Returned'?`<button class="btn-sm" onclick="returnBook('${r.id}')">Return Book</button>`:''},
 accounts:{title:'Account Entry',cols:[['Date',r=>esc(r.date)],['Type',r=>pill(r.type)],['Category',r=>esc(r.category)],['Amount',r=>money(r.amount)],['Portion',r=>esc(r.portion)],['Note',r=>esc(r.note)]],
  fields:[dateF('date','Date'),sel('type','Type',['Income','Expense']),txt('category','Category'),num('amount','Amount'),F.portion,txt('note','Note')]},
 homework:{title:'Homework',cols:[['Class',r=>esc(r.portion+' '+r.className+' '+(r.section||''))],['Subject',r=>esc(r.subject)],['Homework',r=>esc(r.title)],['Due',r=>esc(r.dueDate)],['Teacher',r=>esc(r.teacherName)]],
  fields:[F.portion,F.className,F.section,F.subject,txt('title','Homework'),dateF('dueDate','Due date')]},
 inquiries:{title:'Admission Inquiry',cols:[['Name',r=>esc(r.name)],['Phone',r=>esc(r.phone)],['Portion',r=>esc(r.portion)],['Class',r=>esc(r.className)],['Date',r=>esc(r.date)],['Status',r=>pill(r.status)]],
  fields:[txt('name','Parent / student name'),txt('phone','Phone'),F.portion,F.className,dateF('date','Date'),sel('status','Status',['New','Contacted','Admitted','Closed']),area('note','Note')]},
 events:{title:'Event',cols:[['Event',r=>esc(r.title)],['Date',r=>esc(r.date)],['Portion',r=>esc(r.portion)],['Note',r=>esc(r.note)]],
  fields:[txt('title','Event title'),dateF('date','Date'),sel('portion','Portion',['All','Boys','Girls']),area('note','Note')]},
 notices:{title:'Notice',cols:[['Notice',r=>esc(r.title)],['Date',r=>esc(r.date)],['Portion',r=>esc(r.portion)],['Details',r=>esc(r.body)]],
  fields:[txt('title','Notice title'),dateF('date','Date'),sel('portion','Portion',['All','Boys','Girls']),area('body','Details')]},
 leaves:{title:'Leave Application',cols:[['Teacher',r=>esc(r.teacherName)],['From',r=>esc(r.fromDate)],['To',r=>esc(r.toDate)],['Reason',r=>esc(r.reason)],['Status',r=>pill(r.status)]],
  fields:[dateF('fromDate','From date'),dateF('toDate','To date'),area('reason','Reason')],
  actions:r=>(!isTeacher()&&r.status==='Pending')?`<button class="btn-sm" onclick="setLeave('${r.id}','Approved')">Approve</button> <button class="btn-sm btn-danger" onclick="setLeave('${r.id}','Rejected')">Reject</button>`:''},
};
const PRINT_DOCS=[['challan','Fee Challan'],['reportcard','Report Card'],['idcard','Student ID Card'],['salary','Salary Slip'],['reports','Reports']];
const ID_FORMATS=['Classic Portrait','Classic Landscape','Modern Portrait','Modern Landscape','Emerald Portrait','Emerald Landscape','Navy Portrait','Gold Landscape','Minimal Portrait'];
function printFormatFor(type){const pf=(S.settings&&S.settings.printFormats)||{};return Math.min(type==='idcard'?9:5,Math.max(1,Number(pf[type]||S.settings.printFormat||1)));}
async function savePrintDefaults(patch,msg){
  try{await api('/api/settings',{method:'PUT',body:JSON.stringify(patch)});Object.assign(S.settings,patch);toast(msg||'Permanent print default saved.');}
  catch(e){toast(e.message);}
}
async function connectPrinter(showAll){
  if(!navigator.usb){toast('Is browser mein USB printer permission available nahi. Chrome use karein, ya Print dabayein — connected printer dialog mein khud aa jayega.');return;}
  try{
    const device=await navigator.usb.requestDevice(showAll?{filters:[]}:{filters:[{classCode:7}]});
    const name=device.productName||device.manufacturerName||'USB Printer';
    await savePrintDefaults({printerName:name},'Printer add ho gaya: '+name+' — permanent default save hai.');
    render();
  }catch(e){
    if(e&&e.name==='NotFoundError')toast('Koi printer select nahi hua. Printer on karke USB se connect karein, phir dobara try karein — ya Show All USB Devices dabayein.');
    else toast('Printer connect nahi ho saka: '+(e.message||e)+' — Print dialog wala tareeqa bhi available hai.');
  }
}
function testPrint(){printDoc('test');}
function grade(p){return p>=90?'A+':p>=80?'A':p>=70?'B':p>=60?'C':p>=50?'D':p>=40?'E':'F';}
function enrich(coll,body){
  if(body.studentId){const s=(S.students||[]).find(x=>x.id===body.studentId);if(s){body.studentName=s.name;body.portion=s.portion;body.className=s.className;body.section=s.section;}}
  if(body.teacherId){const t=(S.teachers||[]).find(x=>x.id===body.teacherId);if(t){body.teacherName=t.name;body.employeeId=t.employeeId;if(!body.portion)body.portion=t.portion;}}
  if(coll==='fees'){const bal=Number(body.total||0)+Number(body.lateFine||0)-Number(body.concession||0)-Number(body.paid||0);
    body.status=bal<=0?'Paid':(Number(body.paid||0)>0?'Partial':(body.dueDate&&body.dueDate<today()?'Overdue':'Pending'));}
  if(coll==='payroll')body.net=Number(body.basic||0)+Number(body.allowances||0)-Number(body.deductions||0);
  if(coll==='homework'&&isTeacher())body.teacherName=S.me.name;
  return body;
}
function renderModule(c,key){
  const cfg=MODULES[key];if(!cfg){c.innerHTML='<div class="empty">Module not found.</div>';return;}
  let rows=filtered(key);
  if(searchText){const q=searchText.toLowerCase();rows=rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q));}
  const writable=canWrite(key);
  const banner={students:'schoolkids',teachers:'classroom',attendance:'kids',staffAttendance:'students',exams:'study',timetable:'room',homework:'books',library:'library',libraryIssues:'books',transport:'campus',fees:'education',payroll:'education',expenses:'books',accounts:'books',notices:'campus',events:'students',messages:'classroom',leaves:'room',inquiries:'building'}[key];
  c.innerHTML=`${banner?`<div class="module-banner">${photoImg(banner,'module-banner-img',cfg.title)}<span>${esc(cfg.title)}s</span></div>`:''}<div class="panel">
    <div class="toolbar"><input type="search" placeholder="Search..." value="${esc(searchText)}" oninput="searchText=this.value;renderView();const i=document.querySelector('input[type=search]');i.focus();i.setSelectionRange(i.value.length,i.value.length)">
    <span style="color:var(--muted)">${rows.length} record(s)${isTeacher()?'': ' · '+(portion==='All'?'All Portions':portion+' Portion')}</span><span class="spacer"></span>
    <button onclick="exportCsv('${key}')">Export CSV</button>
    ${writable?`<button class="btn-primary" onclick="openForm('${key}')">+ Add ${cfg.title}</button>`:''}</div>
    ${key==='teachers'?'<p style="color:var(--muted);font-size:13px">Employee ID is generated automatically. In the Add Teacher form you also assign the in-charge class, teaching classes and the teacher\'s own username/password.</p>':''}
    ${key==='fees'?feeSummary()+feeTools():''}${key==='students'?studentTools():''}${key==='payroll'?payrollTools():''}${key==='expenses'?expenseReport():''}${key==='exams'?positionsPanel():''}${key==='staffAttendance'?staffReportTools():''}
    ${simpleTable([...cfg.cols.map(x=>x[0]),'Actions'],rows.map(r=>[...cfg.cols.map(x=>x[1](r)),
      `${cfg.actions?cfg.actions(r):''} ${writable?`<button class="btn-sm" onclick="openForm('${key}','${r.id}')">Edit</button>`:''} ${!isTeacher()&&writable?`<button class="btn-sm btn-danger" onclick="deleteRecord('${key}','${r.id}')">Delete</button>`:''}`]))}
  </div>`;
}
function feeSummary(){
  const fees=filtered('fees');
  const col=fees.reduce((s,f)=>s+Number(f.paid||0),0);
  const pen=fees.reduce((s,f)=>s+Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0)),0);
  const def=fees.filter(f=>f.status==='Overdue'||f.status==='Pending').length;
  return `<div class="cards">${statCard(money(col),'Collected')}${statCard(money(pen),'Pending balance')}${statCard(def,'Pending / overdue records')}</div>`;
}
async function collectFee(id){
  const f=S.fees.find(x=>x.id===id);if(!f)return;
  const total=Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0);
  try{await api('/api/fees/'+id,{method:'PUT',body:JSON.stringify({...f,paid:total,status:'Paid'})});toast('Fee collected for '+f.studentName);await reload();}
  catch(e){toast(e.message);}
}
async function setLeave(id,status){
  const l=S.leaves.find(x=>x.id===id);
  try{await api('/api/leaves/'+id,{method:'PUT',body:JSON.stringify({...l,status})});toast('Leave '+status.toLowerCase()+'. Teacher notified.');await reload();}
  catch(e){toast(e.message);}
}
async function deleteRecord(coll,id){
  if(!confirm('Delete this record?'))return;
  try{await api('/api/'+coll+'/'+id,{method:'DELETE'});toast('Deleted.');await reload();}catch(e){toast(e.message);}
}
function exportCsv(coll){
  const rows=filtered(coll);if(!rows.length)return toast('Nothing to export.');
  const keys=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(k=>!['sample'].includes(k));
  const csv=[keys.join(','),...rows.map(r=>keys.map(k=>'"'+String(typeof r[k]==='object'?JSON.stringify(r[k]):(r[k]==null?'':r[k])).replace(/"/g,'""')+'"').join(','))].join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download=coll+'.csv';a.click();
}
/* ---------- Forms ---------- */
function fieldHtml(f,rec){
  const v=rec&&rec[f.k]!=null?rec[f.k]:(f.def!=null?f.def:'');
  if(f.type==='select'){
    const opts=f.options().map(o=>typeof o==='object'?o:{v:o,t:o});
    return `<div class="field"><label>${esc(f.label)}</label><select id="in_${f.k}">${opts.map(o=>`<option value="${esc(o.v)}" ${String(o.v)===String(v)?'selected':''}>${esc(o.t)}</option>`).join('')}</select></div>`;
  }
  if(f.type==='textarea')return `<div class="field" style="grid-column:1/-1"><label>${esc(f.label)}</label><textarea id="in_${f.k}" rows="3">${esc(v)}</textarea></div>`;
  return `<div class="field"><label>${esc(f.label)}</label><input id="in_${f.k}" type="${f.type}" value="${esc(v)}"></div>`;
}
function openForm(key,id){
  const cfg=MODULES[key];const rec=id?(S[key]||[]).find(r=>r.id===id):null;
  let extra='';
  if(cfg.studentForm){
    pendingStudentPhoto=(rec&&rec.photo)||'';
    extra=`<div class="field" style="grid-column:1/-1"><label>Student photo (admission time par lagayein)</label>
      <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
        <span id="studentPhotoPreview">${studentAvatar(rec||{name:''},'large')}</span>
        <span><input id="in_photoFile" type="file" accept="image/*" onchange="handleStudentPhoto(this)" style="max-width:320px">
        <div style="color:var(--muted);font-size:13px;margin-top:6px">Photo auto choti/compress ho kar save hogi. ID card aur profile par show hogi.</div>
        <button type="button" class="btn-sm btn-danger" style="margin-top:8px" onclick="removeStudentPhoto()">Remove photo</button></span>
      </div></div>`;
  }
  if(cfg.teacherForm){
    const inch=(rec&&rec.inchargeClasses||[]).map(x=>`${x.portion} | ${x.className} | ${x.section||'A'}`).join('\n');
    const teach=(rec&&rec.teachingClasses||[]).map(x=>`${x.portion} | ${x.className} | ${x.section||'A'} | ${x.subject}`).join('\n');
    extra=`<div class="field" style="grid-column:1/-1"><label>In-charge class(es) — one per line: Portion | Class | Section</label>
      <textarea id="in_incharge" rows="2" placeholder="Boys | Class 1 | A">${esc(inch)}</textarea></div>
      <div class="field" style="grid-column:1/-1"><label>Teaching classes &amp; subjects — one per line: Portion | Class | Section | Subject</label>
      <textarea id="in_teaching" rows="3" placeholder="Boys | Class 5 | A | Mathematics">${esc(teach)}</textarea></div>
      <div class="field"><label>Teacher login username</label><input id="in_username" value="${esc(rec?rec.loginUsername||'':'')}" placeholder="e.g. imran.shahid"></div>
      <div class="field"><label>${rec?'New password (leave blank to keep)':'Teacher login password'}</label><input id="in_password" type="password" placeholder="At least 6 characters"></div>
      <div class="field"><label>Login active</label><select id="in_loginActive"><option value="true" ${!rec||rec.loginActive!==false?'selected':''}>Yes</option><option value="false" ${rec&&rec.loginActive===false?'selected':''}>No</option></select></div>
      ${rec?`<div class="field"><label>Employee ID (auto)</label><input value="${esc(rec.employeeId||'')}" disabled></div>`:'<div class="field"><label>Employee ID</label><input value="Auto-generated on save" disabled></div>'}`;
  }
  document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="modalBg"><div class="modal">
    <h3>${rec?'Edit':'Add'} ${cfg.title}</h3>
    <div class="grid2">${cfg.fields.map(f=>fieldHtml(f,rec)).join('')}${extra}</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px">
      <button onclick="closeModal()">Cancel</button>
      <button class="btn-primary" onclick="saveForm('${key}','${id||''}')">Save</button>
    </div></div></div>`);
}
function closeModal(){const m=$('#modalBg');if(m)m.remove();}
function parseLines(text,parts){
  return String(text||'').split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
    const p=l.split('|').map(x=>x.trim());
    const o={portion:p[0]||'Boys',className:p[1]||'',section:p[2]||'A'};
    if(parts>3)o.subject=p[3]||'';
    return o;
  }).filter(o=>o.className);
}
function handleStudentPhoto(input){
  const file=input.files&&input.files[0];if(!file)return;
  if(!file.type.startsWith('image/'))return toast('Please select an image file for the student photo.');
  const reader=new FileReader();
  reader.onload=()=>{
    const img=new Image();
    img.onload=()=>{
      const size=400,canvas=document.createElement('canvas');canvas.width=size;canvas.height=size;
      const ctx=canvas.getContext('2d');const side=Math.min(img.width,img.height);
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,size,size);
      ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,size,size);
      pendingStudentPhoto=canvas.toDataURL('image/jpeg',0.82);
      const prev=$('#studentPhotoPreview');if(prev)prev.innerHTML=`<img class="student-photo large" src="${pendingStudentPhoto}" alt="Student photo preview">`;
      toast('Photo ready. Save dabane par student ke sath save ho jayegi.');
    };
    img.onerror=()=>toast('Photo read nahi ho saki. Dusri image try karein.');
    img.src=reader.result;
  };
  reader.readAsDataURL(file);
}
function removeStudentPhoto(){
  pendingStudentPhoto='';
  const prev=$('#studentPhotoPreview');if(prev)prev.innerHTML=studentAvatar({name:($('#in_name')||{}).value||''},'large');
  const f=$('#in_photoFile');if(f)f.value='';
}
function viewStudent(id){
  const st=(S.students||[]).find(x=>x.id===id);if(!st)return;
  document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="modalBg"><div class="modal">
    <h3>Student Profile</h3>
    <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">${studentAvatar(st,'xl')}
      <div><div style="font-size:24px;font-weight:800">${esc(st.name)}</div>
      <div style="color:var(--muted)">${esc(st.portion)} Portion · ${esc(st.className)} ${esc(st.section||'')} · Roll ${esc(st.rollNo||'')}</div></div></div>
    <div style="margin-top:18px">${simpleTable(['Detail','Value'],[['Father Name',esc(st.fatherName||'')],['Parent Phone',esc(st.phone||'')],['Admission Date',esc(st.admissionDate||'')],['Monthly Fee',money(st.monthlyFee)],['Status',pill(st.status||'Active')]])}</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap">
      <button onclick="printDoc('idcard','${st.id}')">Print ID Card</button>
      <button onclick="printDoc('reportcard','${st.id}')">Print Report Card</button>
      <button class="btn-primary" onclick="closeModal()">Close</button>
    </div></div></div>`);
}
async function saveForm(key,id){
  const cfg=MODULES[key];const body={};
  for(const f of cfg.fields){const el=$('#in_'+f.k);if(el)body[f.k]=f.type==='number'?Number(el.value||0):el.value;}
  if(cfg.teacherForm){
    body.inchargeClasses=parseLines($('#in_incharge').value,3);
    body.teachingClasses=parseLines($('#in_teaching').value,4);
    body.username=$('#in_username').value.trim();
    const pw=$('#in_password').value;if(pw)body.password=pw;
    body.loginActive=$('#in_loginActive').value==='true';
  }
  if(cfg.studentForm)body.photo=pendingStudentPhoto||'';
  enrich(key,body);
  try{
    if(id)await api('/api/'+key+'/'+id,{method:'PUT',body:JSON.stringify(body)});
    else await api('/api/'+key,{method:'POST',body:JSON.stringify(body)});
    closeModal();toast(cfg.title+' saved.');await reload();
  }catch(e){toast(e.message);}
}

/* ---------- Attendance ---------- */
let attDate=today(), attClass='';
function renderAttendance(c){
  const students=filtered('students');
  const classes=[...new Set(students.map(s=>s.portion+'|'+s.className+'|'+(s.section||'A')))];
  if(!attClass&&classes.length)attClass=classes[0];
  const [p,cls,sec]=(attClass||'').split('|');
  const list=students.filter(s=>s.portion===p&&s.className===cls&&(s.section||'A')===sec);
  const att=S.attendance||[];
  const rows=list.map(s=>{
    const rec=att.find(a=>a.studentId===s.id&&a.date===attDate);
    const btn=st=>`<button class="btn-sm ${rec&&rec.status===st?'btn-primary':''}" onclick="markAtt('${s.id}','${st}')">${st}</button>`;
    return [esc(s.rollNo),studentAvatar(s)+' '+esc(s.name),rec?pill(rec.status):'<span style="color:var(--muted)">Not marked</span>',btn('Present')+' '+btn('Absent')+' '+btn('Late')+' '+btn('Leave')];
  });
  c.innerHTML=`<div class="panel"><div class="toolbar">
    <label style="margin:0">Date <input type="date" style="width:auto" value="${attDate}" onchange="attDate=this.value;renderView()"></label>
    <label style="margin:0">Class <select style="width:auto" onchange="attClass=this.value;renderView()">
      ${classes.map(x=>{const a=x.split('|');return `<option value="${esc(x)}" ${x===attClass?'selected':''}>${esc(a[0]+' '+a[1]+' '+a[2])}</option>`;}).join('')}
    </select></label>
    <span style="color:var(--muted)">${isTeacher()?'Only your in-charge class students are shown.':''}</span></div>
    ${list.length?`<div class="toolbar"><button class="btn-primary" onclick="markAllPresent()">Mark All Present & Save</button><span style="color:var(--muted)">${['Present','Absent','Late','Leave'].map(st=>st+': '+list.filter(s=>{const r=att.find(a=>a.studentId===s.id&&a.date===attDate);return r&&r.status===st;}).length).join(' · ')}</span></div>`+simpleTable(['Roll','Student','Status','Mark'],rows):'<div class="empty">No students in this class yet. Add students first.</div>'}
  </div>
  <div class="panel"><h3>Attendance records (${esc(attDate)})</h3>
    ${simpleTable(['Student','Class','Status'],att.filter(a=>a.date===attDate&&(portion==='All'||a.portion===portion)).map(a=>[esc(a.studentName),esc(a.portion+' '+a.className+' '+(a.section||'')),pill(a.status)]))}
  </div>`;
}
async function markAtt(studentId,status){
  const s=(S.students||[]).find(x=>x.id===studentId);if(!s)return;
  const existing=(S.attendance||[]).find(a=>a.studentId===studentId&&a.date===attDate);
  const body={studentId,studentName:s.name,portion:s.portion,className:s.className,section:s.section,date:attDate,status};
  try{
    if(existing)await api('/api/attendance/'+existing.id,{method:'PUT',body:JSON.stringify(body)});
    else await api('/api/attendance',{method:'POST',body:JSON.stringify(body)});
    await reload();
  }catch(e){toast(e.message);}
}
/* ---------- Timetable ---------- */
function renderTimetable(c){
  if(isTeacher()){
    const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    c.innerHTML=`<div class="panel"><h3>My Timetable</h3><p style="color:var(--muted)">Periods assigned by Admin/Principal appear here automatically.</p>
      ${days.map(d=>{const ps=(S.timetable||[]).filter(p=>p.day===d);return ps.length?`<h4>${d}</h4>${timetableTable(ps)}`:'';}).join('')||'<div class="empty">No periods assigned yet.</div>'}
    </div>`;
    return;
  }
  const periods=filtered('timetable');
  let body='';
  if(ttTab==='class'){
    const list=periods.filter(p=>p.className===ttClass);
    body=`<div class="toolbar"><label style="margin:0">Class <select style="width:auto" onchange="ttClass=this.value;renderView()">
      ${(S.settings.classes||[]).map(x=>`<option ${x===ttClass?'selected':''}>${esc(x)}</option>`).join('')}</select></label>
      <span style="color:var(--muted)">${esc(portion==='All'?'All Portions':portion+' Portion')}</span></div>
      ${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].map(d=>{const ps=list.filter(p=>p.day===d);return ps.length?`<h4>${d}</h4>${ttAdminTable(ps)}`:'';}).join('')||'<div class="empty">No periods for this class yet.</div>'}`;
  }else{
    if(!ttTeacher&&(S.teachers||[]).length)ttTeacher=S.teachers[0].id;
    const list=periods.filter(p=>p.teacherId===ttTeacher);
    body=`<div class="toolbar"><label style="margin:0">Teacher <select style="width:auto" onchange="ttTeacher=this.value;renderView()">
      ${(S.teachers||[]).map(t=>`<option value="${t.id}" ${t.id===ttTeacher?'selected':''}>${esc(t.name)} (${esc(t.employeeId||'')}) — ${esc(t.portion)}</option>`).join('')}</select></label>
      <span style="color:var(--muted)">${list.length} period(s) per week</span></div>
      ${ttAdminTable(list)}`;
  }
  const banner={students:'schoolkids',teachers:'classroom',attendance:'kids',staffAttendance:'students',exams:'study',timetable:'room',homework:'books',library:'library',libraryIssues:'books',transport:'campus',fees:'education',payroll:'education',expenses:'books',accounts:'books',notices:'campus',events:'students',messages:'classroom',leaves:'room',inquiries:'building'}[key];
  c.innerHTML=`${banner?`<div class="module-banner">${photoImg(banner,'module-banner-img',cfg.title)}<span>${esc(cfg.title)}s</span></div>`:''}<div class="panel">
    <div class="toolbar">
      <button class="${ttTab==='class'?'btn-primary':''}" onclick="ttTab='class';renderView()">Class-wise</button>
      <button class="${ttTab==='teacher'?'btn-primary':''}" onclick="ttTab='teacher';renderView()">Teacher-wise</button>
      <span class="spacer"></span>
      <button class="btn-primary" onclick="openTimetableForm()">+ Add Period</button>
    </div>
    <p style="color:var(--muted);font-size:13px">When you save a period, it automatically appears in that teacher's account with a notification.</p>
    ${body}</div>`;
}
function ttAdminTable(periods){
  const rows=[...periods].sort((a,b)=>String(a.startTime).localeCompare(String(b.startTime))).map(p=>[
    esc(p.day),esc((p.startTime||'')+(p.endTime?'–'+p.endTime:'')),esc(p.portion),esc(p.className+' '+(p.section||'')),esc(p.subject),esc(p.teacherName||''),esc(p.room||''),
    `<button class="btn-sm" onclick="openTimetableForm('${p.id}')">Edit</button> <button class="btn-sm btn-danger" onclick="deleteRecord('timetable','${p.id}')">Delete</button>`]);
  return simpleTable(['Day','Time','Portion','Class','Subject','Teacher','Room','Actions'],rows);
}
function openTimetableForm(id){
  const rec=id?(S.timetable||[]).find(p=>p.id===id):null;
  const fields=[F.portion,F.className,F.section,F.subject,F.teacher,
    sel('day','Day',['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']),
    num('period','Period number',1),{k:'startTime',label:'Start time',type:'time',def:'08:00'},{k:'endTime',label:'End time',type:'time',def:'08:40'},txt('room','Room')];
  document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="modalBg"><div class="modal">
    <h3>${rec?'Edit':'Add'} Timetable Period</h3><div class="grid2">${fields.map(f=>fieldHtml(f,rec)).join('')}</div>
    <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px"><button onclick="closeModal()">Cancel</button>
    <button class="btn-primary" onclick="saveTimetable('${id||''}')">Save Period</button></div></div></div>`);
}
async function saveTimetable(id){
  const body={};
  for(const k of ['portion','className','section','subject','teacherId','day','startTime','endTime','room'])body[k]=$('#in_'+k).value;
  body.period=Number($('#in_period').value||1);
  enrich('timetable',body);
  // Conflict check
  const clash=(S.timetable||[]).find(p=>p.id!==id&&p.day===body.day&&p.startTime===body.startTime&&
    (p.teacherId===body.teacherId||(p.portion===body.portion&&p.className===body.className&&(p.section||'A')===(body.section||'A'))||(body.room&&p.room===body.room)));
  if(clash&&!confirm('Warning: clash with '+clash.teacherName+' — '+clash.portion+' '+clash.className+' '+clash.subject+' at '+clash.startTime+'. Save anyway?'))return;
  try{
    if(id)await api('/api/timetable/'+id,{method:'PUT',body:JSON.stringify(body)});
    else await api('/api/timetable',{method:'POST',body:JSON.stringify(body)});
    closeModal();toast('Period saved. It is now in the teacher\'s account.');await reload();
  }catch(e){toast(e.message);}
}
/* ---------- Messages ---------- */
function renderMessages(c){
  const msgs=[...(S.messages||[])].sort((a,b)=>String(b.at||b.createdAt).localeCompare(String(a.at||a.createdAt)));
  const compose=isTeacher()
    ?`<div class="grid2">
        <div class="field"><label>Send to</label><select id="msg_to">${['Admin','Principal','Vice Principal','Head Teacher','Coordinator Matric Branch','Coordinator Junior Branch','Coordinator Female Branch','Accountant','Reception'].map(r=>`<option>${r}</option>`).join('')}</select></div>
        <div class="field"><label>Type</label><select id="msg_type"><option>Message</option><option>Request</option><option>Leave</option><option>Timetable Change</option><option>Class Issue</option></select></div>
      </div>`
    :`<div class="grid2">
        <div class="field"><label>Send to teacher</label><select id="msg_teacher">${(S.teachers||[]).map(t=>`<option value="${t.id}">${esc(t.name)} — ${esc(t.portion)}</option>`).join('')}</select></div>
        <div class="field"><label>Type</label><select id="msg_type"><option>Message</option><option>Notice</option><option>Instruction</option></select></div>
      </div>`;
  c.innerHTML=`<div class="panel"><h3>${isTeacher()?'Message Admin / Principal':'Message a Teacher'}</h3>
    ${compose}
    <div class="field"><label>Subject</label><input id="msg_subject" placeholder="Subject"></div>
    <div class="field"><label>Message</label><textarea id="msg_body" rows="3" placeholder="Write your message..."></textarea></div>
    <button class="btn-primary" onclick="sendMessage()">Send</button></div>
    ${notificationsPanel()}
    <div class="panel"><h3>Inbox</h3>
    ${msgs.length?msgs.map(m=>`<div class="msg">
      <b>${esc(m.subject||'(no subject)')}</b> ${pill(m.status||'Open')} <span class="pill">${esc(m.type||'Message')}</span>
      <div class="meta">From ${esc(m.fromName||'')} (${esc(m.fromRole||'')})${m.toRole?' to '+esc(m.toRole):''} · ${esc(String(m.at||m.createdAt||'').slice(0,16).replace('T',' '))}</div>
      <div style="margin:6px 0">${esc(m.body||'')}</div>
      ${m.reply?`<div style="background:#f1f5f9;border-radius:8px;padding:8px"><b>Reply:</b> ${esc(m.reply)}</div>`:''}
      ${!isTeacher()?`<div style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn-sm" onclick="replyMessage('${m.id}')">Reply</button>
        ${m.status==='Pending'||m.status==='Open'?`<button class="btn-sm" onclick="setMessageStatus('${m.id}','Approved')">Approve</button><button class="btn-sm btn-danger" onclick="setMessageStatus('${m.id}','Rejected')">Reject</button>`:''}
      </div>`:''}
    </div>`).join(''):'<div class="empty">No messages yet.</div>'}
    </div>`;
}
async function sendMessage(){
  const body={subject:$('#msg_subject').value,body:$('#msg_body').value,type:$('#msg_type').value,status:isTeacher()?'Pending':'Open'};
  if(isTeacher())body.toRole=$('#msg_to').value;
  else{body.toTeacherId=$('#msg_teacher').value;const t=(S.teachers||[]).find(x=>x.id===body.toTeacherId);body.toTeacherName=t?t.name:'';}
  if(!body.subject&&!body.body)return toast('Write a subject or message first.');
  try{await api('/api/messages',{method:'POST',body:JSON.stringify(body)});toast('Message sent.');await reload();}catch(e){toast(e.message);}
}
async function replyMessage(id){
  const m=S.messages.find(x=>x.id===id);const reply=prompt('Your reply:');if(reply==null)return;
  try{await api('/api/messages/'+id,{method:'PUT',body:JSON.stringify({...m,reply,status:m.status==='Pending'?'Replied':m.status})});toast('Reply sent.');await reload();}
  catch(e){toast(e.message);}
}
async function setMessageStatus(id,status){
  const m=S.messages.find(x=>x.id===id);
  try{await api('/api/messages/'+id,{method:'PUT',body:JSON.stringify({...m,status})});toast('Request '+status.toLowerCase()+'.');await reload();}
  catch(e){toast(e.message);}
}
/* ---------- Reports ---------- */
function renderReports(c){
  const fees=filtered('fees'),att=filtered('attendance').filter(a=>a.date===today());
  const exams=filtered('exams'),payroll=filtered('payroll'),accounts=filtered('accounts');
  const income=accounts.filter(a=>a.type==='Income').reduce((s,a)=>s+Number(a.amount||0),0);
  const expense=accounts.filter(a=>a.type==='Expense').reduce((s,a)=>s+Number(a.amount||0),0);
  const avg=exams.length?Math.round(exams.reduce((s,e)=>s+(e.totalMarks?e.obtained/e.totalMarks*100:0),0)/exams.length):0;
  c.innerHTML=`<div class="cards">
    ${statCard(filtered('students').length,'Students')}
    ${statCard(filtered('teachers').length,'Teachers')}
    ${statCard(att.filter(a=>a.status==='Present'||a.status==='Late').length+' / '+att.length,'Present today')}
    ${statCard(money(fees.reduce((s,f)=>s+Number(f.paid||0),0)),'Fees collected')}
    ${statCard(money(fees.reduce((s,f)=>s+Math.max(0,Number(f.total||0)-Number(f.paid||0)),0)),'Fees pending')}
    ${statCard(avg+'%','Average exam score')}
    ${statCard(money(payroll.reduce((s,p)=>s+Number(p.net||0),0)),'Payroll total')}
    ${statCard(money(income-expense),'Accounts balance (income − expense)')}
  </div>
  <div class="panel"><h3>Portion summary</h3>
    ${simpleTable(['Portion','Students','Teachers','Fees Collected','Fees Pending'],['Boys','Girls','Unassigned'].map(p=>{
      const pf=S.fees.filter(f=>f.portion===p);
      return [p,S.students.filter(s=>s.portion===p).length,S.teachers.filter(t=>t.portion===p).length,
        money(pf.reduce((s,f)=>s+Number(f.paid||0),0)),money(pf.reduce((s,f)=>s+Math.max(0,Number(f.total||0)-Number(f.paid||0)),0))];
    }))}
  </div>
  <div class="panel"><h3>Print Report</h3><p style="color:var(--muted)">Saved permanent Reports format (Format ${printFormatFor('reports')}) par print hoga. Format Settings &gt; Printers se change karein.</p><button class="btn-primary" onclick="printDoc('reports')">Print Report</button></div>
  <div class="panel"><h3>Export data (CSV)</h3>
    ${['students','teachers','fees','attendance','staffAttendance','exams','timetable','payroll','accounts'].map(k=>`<button style="margin:4px" onclick="exportCsv('${k}')">${k}</button>`).join('')}
  </div>`;
}
/* ---------- Settings ---------- */
function renderSettings(c){
  if(isTeacher()){
    c.innerHTML=`<div class="panel"><h3>My Account</h3>
      <p><b>${esc(S.me.name)}</b> · username <b>${esc(S.me.username)}</b> · Teacher</p>
      <h4>Change password</h4>
      <div class="grid2"><div class="field"><label>Current password</label><input id="pw_cur" type="password"></div>
      <div class="field"><label>New password</label><input id="pw_new" type="password"></div></div>
      <button class="btn-primary" onclick="changePassword()">Change Password</button></div>`;
    return;
  }
  const st=S.settings;
  c.innerHTML=`
  <div class="panel printer-panel"><h3>Printers — Add / Connect Printer</h3>
    <p style="color:var(--muted)">Permission dein aur apna printer select karein — woh <b>permanent default printer</b> save ho jayega har document ke liye.</p>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin:14px 0">
      <button class="btn-primary" style="padding:16px 26px;font-size:16px" onclick="connectPrinter(false)">Add Printer / Connect Printer (USB Permission)</button>
      <button onclick="connectPrinter(true)">Show All USB Devices</button>
      <button onclick="testPrint()">Test Print</button>
    </div>
    <p style="color:var(--muted);font-size:13px">Saaf note: website Windows ke saaray printers ki list khud nahi dekh sakti aur chup chaap auto-print bhi nahi kar sakti — browser security. Permission ke baad jo USB printer aap select karein ge wohi add hoga. Normal A4/Wi-Fi printer ke liye Print dabate hi dialog khulta hai, connected printer wahan khud show ho jata hai, bas Print dabana hai.</p>
    <div class="grid2">
      <div class="field"><label>Default printer (permanent)</label><input id="set_printerName" value="${esc(st.printerName||'')}" placeholder="e.g. HP LaserJet / Epson"></div>
      <div class="field"><label>Print pages (copies)</label><input id="set_printerCopies" type="number" min="1" max="10" value="${esc(st.printerCopies||1)}"></div>
    </div>
    <h4>Permanent Print Formats — ek dafa select karein, hamesha usi design par print hoga</h4>
    <div class="grid2">
      ${PRINT_DOCS.map(([k,label])=>`<div class="field"><label>${label} format</label><select id="set_fmt_${k}">${(k==='idcard'?ID_FORMATS.map((t,i)=>[i+1,t]):[1,2,3,4,5].map(n=>[n,'Format '+n])).map(([n,t])=>`<option value="${n}" ${printFormatFor(k)===n?'selected':''}>${t}</option>`).join('')}</select></div>`).join('')}
    </div>
    <p style="color:var(--muted);font-size:13px">Fee Challan hamesha ek A4 page par 3 copies print hota hai: <b>School Copy · Parent Copy · Record Copy</b>.</p>
    <button class="btn-primary" onclick="saveSettings()">Save Printer &amp; Formats (Permanent)</button>
  </div>
  <div class="panel"><h3>School Profile &amp; Settings</h3>
    <div class="grid2">
      <div class="field"><label>School name</label><input id="set_schoolName" value="${esc(st.schoolName)}"></div>
      <div class="field"><label>Tagline</label><input id="set_tagline" value="${esc(st.tagline||'')}"></div>
      <div class="field"><label>Address</label><input id="set_address" value="${esc(st.address||'')}"></div>
      <div class="field"><label>Phone</label><input id="set_phone" value="${esc(st.phone||'')}"></div>
      <div class="field"><label>Theme (5 themes)</label><select id="set_themeName">${Object.keys(THEMES).map(t=>`<option ${st.themeName===t?'selected':''}>${t}</option>`).join('')}</select></div>
      <div class="field"><label>Dark mode</label><select id="set_darkMode"><option value="false" ${!st.darkMode?'selected':''}>Off</option><option value="true" ${st.darkMode?'selected':''}>On</option></select></div>
      <div class="field"><label>Theme colour (custom)</label><input id="set_theme" type="color" value="${esc(st.theme||'#0d9488')}"></div>
      <div class="field"><label>Session</label><input id="set_session" value="${esc(st.session||'2026-27')}"></div>
      <div class="field"><label>Holidays (comma separated YYYY-MM-DD)</label><input id="set_holidays" value="${esc((st.holidays||[]).join(', '))}"></div>
      <div class="field"><label>ID card tagline</label><input id="set_idCardTagline" value="${esc(st.idCardTagline||'')}"></div>
      <div class="field"><label>ID card validity</label><input id="set_idCardValidity" value="${esc(st.idCardValidity||'')}"></div>
      <div class="field"><label>Paper size</label><select id="set_paperSize">${['A4','A5','Letter','Card','Thermal'].map(n=>`<option ${String(st.paperSize||'A4')===n?'selected':''}>${n}</option>`).join('')}</select></div>
      <div class="field"><label>Employee ID prefix</label><input id="set_empPrefix" value="${esc(st.empPrefix||'EMP')}"></div>
      <div class="field"><label>Employee ID starting number</label><input id="set_empStart" type="number" value="${esc(st.empStart||1)}"></div>
      <div class="field"><label>School start time</label><input id="set_schoolStart" type="time" value="${esc(st.schoolStart||'08:00')}"></div>
      <div class="field"><label>Late grace (minutes)</label><input id="set_graceMinutes" type="number" value="${esc(st.graceMinutes||10)}"></div>
      <div class="field"><label>Classes (comma separated)</label><input id="set_classes" value="${esc((st.classes||[]).join(', '))}"></div>
      <div class="field"><label>Subjects (comma separated)</label><input id="set_subjects" value="${esc((st.subjects||[]).join(', '))}"></div>
      <div class="field"><label>School logo (PNG/JPG)</label><input id="set_logoFile" type="file" accept="image/*"></div>
      <div class="field">${st.logo?`<img src="${st.logo}" style="max-height:70px" alt="logo"> <button class="btn-sm btn-danger" onclick="removeLogo()">Remove logo</button>`:'<span style="color:var(--muted)">No logo yet. It will appear on login, header and all prints.</span>'}</div>
    </div>
    <button class="btn-primary" onclick="saveSettings()">Save Settings</button>
  </div>
  ${['Admin','Head Teacher'].includes(S.me.role)?`<div class="panel"><h3>Users & Roles (Head Teacher / Admin create & assign)</h3>
    ${simpleTable(['Name','Username','Role','Active','Actions'],(S.users||[]).map(u=>[esc(u.name),esc(u.username),esc(u.role),u.active===false?pill('Inactive'):pill('Active'),
      u.id===S.me.id?'':`<button class="btn-sm" onclick="toggleUser('${u.id}',${u.active===false})">${u.active===false?'Enable':'Disable'}</button> <button class="btn-sm" onclick="resetUserPassword('${u.id}','${esc(u.username)}')">Reset Password</button>`]))}
    <h4>Create office login</h4><div class="grid2">
      <div class="field"><label>Name</label><input id="nu_name"></div>
      <div class="field"><label>Role</label><select id="nu_role">${['Principal','Vice Principal','Head Teacher','Coordinator Matric Branch','Coordinator Junior Branch','Coordinator Female Branch','Accountant','Reception','Admin'].map(r=>`<option>${r}</option>`).join('')}</select></div>
      <div class="field"><label>Username</label><input id="nu_user"></div>
      <div class="field"><label>Password</label><input id="nu_pass" type="password"></div>
    </div><button class="btn-primary" onclick="createOfficeUser()">Create Login</button>
    <p style="color:var(--muted);font-size:13px">Teacher logins are created in the Teachers module, with their class assignment. Coordinators are branch-scoped: Matric Class 9-12, Junior Nursery-Class 8, Female Girls portion. New users appear automatically as login tiles.</p>
  </div>
  <div class="panel"><h3>Sample Data &amp; Backup</h3>
    <button onclick="sampleData('load')">Load Sample Data</button>
    <button class="btn-danger" onclick="sampleData('delete')">Remove Sample Data</button>
    <a href="/api/backup"><button>Download Backup (JSON)</button></a>
    <label style="display:inline-block;margin-left:8px">Import backup <input type="file" accept=".json" style="width:auto" onchange="importBackup(this)"></label>
    <p style="color:var(--muted);font-size:13px">Download a backup regularly, especially on free hosting. Importing a backup restores records and settings; your logins stay the same.</p>
  </div>`:''}
  <div class="panel"><h3>Change My Password</h3>
    <div class="grid2"><div class="field"><label>Current password</label><input id="pw_cur" type="password"></div>
    <div class="field"><label>New password</label><input id="pw_new" type="password"></div></div>
    <button class="btn-primary" onclick="changePassword()">Change Password</button>
  </div>
  ${(S.audit||[]).length?`<div class="panel"><h3>Recent activity</h3>${simpleTable(['When','Who','Action','Detail'],S.audit.slice(0,30).map(a=>[esc(String(a.at).slice(0,16).replace('T',' ')),esc(a.by+' ('+a.role+')'),esc(a.action),esc(a.detail)]))}</div>`:''}`;
}
let pendingLogo=null;
async function saveSettings(){
  const body={};
  for(const k of ['schoolName','tagline','address','phone','theme','empPrefix','schoolStart','themeName','session','idCardTagline','idCardValidity']){const el=$('#set_'+k);if(el)body[k]=el.value;}
  body.darkMode=($('#set_darkMode')||{}).value==='true';
  body.holidays=(($('#set_holidays')||{}).value||'').split(',').map(x=>x.trim()).filter(Boolean);
  body.empStart=Number($('#set_empStart').value||1);
  body.graceMinutes=Number($('#set_graceMinutes').value||0);
  body.printFormats={};for(const [k] of PRINT_DOCS){const el=$('#set_fmt_'+k);body.printFormats[k]=el?Number(el.value||1):printFormatFor(k);}
  body.printFormat=body.printFormats.challan;
  body.printerName=$('#set_printerName').value.trim();
  body.paperSize=$('#set_paperSize').value;
  body.printerCopies=Math.min(10,Math.max(1,Number($('#set_printerCopies').value||1)));
  body.classes=$('#set_classes').value.split(',').map(x=>x.trim()).filter(Boolean);
  body.subjects=$('#set_subjects').value.split(',').map(x=>x.trim()).filter(Boolean);
  const file=$('#set_logoFile').files[0];
  if(file){
    if(file.size>1500000)return toast('Logo is too large. Please use an image under 1.5 MB.');
    body.logo=await new Promise(res=>{const r=new FileReader();r.onload=()=>res(r.result);r.readAsDataURL(file);});
  }else if(pendingLogo!==null){body.logo=pendingLogo;}
  try{await api('/api/settings',{method:'PUT',body:JSON.stringify(body)});pendingLogo=null;toast('Settings saved.');await reload();}
  catch(e){toast(e.message);}
}
function removeLogo(){pendingLogo='';toast('Logo will be removed when you press Save Settings.');}
async function changePassword(){
  try{await api('/api/change-password',{method:'POST',body:JSON.stringify({current:$('#pw_cur').value,next:$('#pw_new').value})});toast('Password changed.');}
  catch(e){toast(e.message);}
}
async function createOfficeUser(){
  try{await api('/api/users',{method:'POST',body:JSON.stringify({name:$('#nu_name').value,role:$('#nu_role').value,username:$('#nu_user').value,password:$('#nu_pass').value})});
    toast('Login created.');await reload();}catch(e){toast(e.message);}
}
async function toggleUser(id,active){
  try{await api('/api/users/'+id,{method:'PUT',body:JSON.stringify({active})});await reload();}catch(e){toast(e.message);}
}
async function resetUserPassword(id,username){
  const pw=prompt('New password for '+username+' (at least 6 characters):');if(!pw)return;
  try{await api('/api/users/'+id,{method:'PUT',body:JSON.stringify({password:pw})});toast('Password reset for '+username);}catch(e){toast(e.message);}
}
async function importBackup(input){
  const file=input.files[0];if(!file)return;
  if(!confirm('Import this backup? Current records will be replaced (logins stay).'))return;
  try{const data=JSON.parse(await file.text());
    const r=await api('/api/backup',{method:'POST',body:JSON.stringify(data)});S=r.state;render();toast('Backup imported.');
  }catch(e){toast('Import failed: '+e.message);}
}
/* ---------- Printing ---------- */
function printDoc(type,id){
  const st=S.settings;const fmt=printFormatFor(type==='test'?'reports':type);
  let title='',body='';
  if(type==='challan'){
    const f=S.fees.find(x=>x.id===id);if(!f)return;
    const bal=Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0));
    title='Fee Challan'; window.__challanBody=null;
    body=printRows([['Student',f.studentName],['Portion / Class',`${f.portion} · ${f.className} ${f.section||''}`],['Month',f.month],['Total Fee',money(f.total)],['Concession',money(f.concession)],['Late Fine',money(f.lateFine)],['Paid',money(f.paid)],['Balance',money(bal)],['Due Date',f.dueDate],['Status',f.status]]);
  }else if(type==='salary'){
    const p=S.payroll.find(x=>x.id===id);if(!p)return;
    title='Salary Slip';
    body=printRows([['Teacher',p.teacherName],['Employee ID',p.employeeId],['Portion',p.portion],['Month',p.month],['Basic Salary',money(p.basic)],['Allowances',money(p.allowances)],['Deductions',money(p.deductions)],['Net Salary',money(p.net)],['Status',p.status]]);
  }else if(type==='idcard'){
    const s=S.students.find(x=>x.id===id);if(!s)return;
    title='Student ID Card';
    body=`<div class="center" style="margin:10px 0">${s.photo?`<img src="${s.photo}" alt="Student photo" style="width:130px;height:130px;object-fit:cover;border-radius:16px;border:2px solid #cbd5e1">`:`<span style="display:inline-flex;width:130px;height:130px;align-items:center;justify-content:center;border-radius:16px;background:#e2e8f0;font-size:44px;font-weight:800;color:#475569">${esc(initials(s.name))}</span>`}</div>`
      +printRows([['Name',s.name],['Portion / Class',`${s.portion} · ${s.className} ${s.section||''}`],['Roll Number',s.rollNo],['Father Name',s.fatherName],['Phone',s.phone]]);
  }else if(type==='reportcard'){
    const s=S.students.find(x=>x.id===id);if(!s)return;
    const marks=(S.exams||[]).filter(e=>e.studentId===id);
    const tot=marks.reduce((a,e)=>a+Number(e.totalMarks||0),0),obt=marks.reduce((a,e)=>a+Number(e.obtained||0),0);
    const pct=tot?Math.round(obt/tot*100):0;
    title='Report Card';
    body=`<div class="center" style="margin:10px 0">${s.photo?`<img src="${s.photo}" alt="Student photo" style="width:90px;height:90px;object-fit:cover;border-radius:50%;border:2px solid #cbd5e1">`:''}</div>`
      +printRows([['Student',s.name],['Portion / Class',`${s.portion} · ${s.className} ${s.section||''}`],['Roll Number',s.rollNo]])
      +`<table>${marks.map(e=>`<tr><td>${esc(e.exam)}</td><td>${esc(e.subject)}</td><td>${esc(e.obtained)} / ${esc(e.totalMarks)}</td><td>${grade(e.totalMarks?e.obtained/e.totalMarks*100:0)}</td></tr>`).join('')||'<tr><td>No marks recorded yet.</td></tr>'}</table>`
      +printRows([['Total',obt+' / '+tot],['Percentage',pct+'%'],['Grade',grade(pct)]]);
  }
  if(type==='reports'){
    const fees=filtered('fees'),att=filtered('attendance').filter(a=>a.date===today());
    title='School Report';
    body=printRows([['Students',filtered('students').length],['Teachers',filtered('teachers').length],
      ['Present Today',att.filter(a=>a.status==='Present'||a.status==='Late').length+' / '+att.length],
      ['Fees Collected',money(fees.reduce((s,f)=>s+Number(f.paid||0),0))],
      ['Fees Pending',money(fees.reduce((s,f)=>s+Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0)),0))],
      ['Portion',portion==='All'?'All Portions':portion+' Portion']]);
  }else if(type==='test'){
    title='Test Print';
    body=printRows([['Printer',st.printerName||'(dialog mein select karein)'],['Paper Size',st.paperSize||'A4'],['Fee Challan Format','Format '+printFormatFor('challan')+' — 3 copies ek A4 par'],['Date',today()]])
      +'<p class="center">Agar yeh page print ho gaya to printer theek connected hai.</p>';
  }
  const styles=[
    'body{font-family:Georgia,serif} .doc{border:3px double #333;padding:28px} h1{text-align:center} table{width:100%;border-collapse:collapse} td{border-bottom:1px solid #ccc;padding:8px}',
    `body{font-family:Arial} .head{background:${st.theme};color:#fff;padding:18px;text-align:center;border-radius:10px} .doc{padding:10px} table{width:100%;border-collapse:collapse} td{border:1px solid #ddd;padding:9px} td:first-child{background:#f1f5f9;font-weight:bold;width:40%}`,
    'body{font-family:Arial;color:#222} .doc{max-width:640px;margin:auto} h1{border-bottom:4px solid #222;padding-bottom:8px} table{width:100%} td{padding:7px 4px;border-bottom:1px dashed #bbb}',
    `body{font-family:Verdana} .doc{border:2px solid ${st.theme};border-radius:16px;padding:26px} h1{color:${st.theme};text-align:center} table{width:100%;border-collapse:collapse} td{border:1px solid ${st.theme};padding:9px}`,
    'body{font-family:Courier New,monospace} .doc{max-width:420px;margin:auto;border:1px dashed #333;padding:18px} h1{font-size:20px;text-align:center} table{width:100%} td{padding:5px}'
  ];
  const paperSizes={A4:'A4 portrait',A5:'A5 portrait',Letter:'Letter portrait',Card:'85mm 54mm',Thermal:'80mm auto'};
  const paper=(type==='challan')?'A4 landscape':(paperSizes[st.paperSize]||paperSizes.A4);
  const copies=Math.min(10,Math.max(1,Number(st.printerCopies||1)));
  const makeDoc=label=>`<div class="doc">
    ${label?`<div class="copy-label">${esc(label)}</div>`:''}
    ${st.logo?`<img class="logo" src="${st.logo}">`:''}
    <div class="center"><h1>${esc(st.schoolName)}</h1><div>${esc(st.tagline||'')}</div>${st.address?`<div>${esc(st.address)}</div>`:''}${st.phone?`<div>${esc(st.phone)}</div>`:''}</div>
    <h2 class="center">${esc(title)}</h2>${body}
    <p class="center" style="margin-top:26px">Printed on ${today()} · Format ${fmt} (permanent)</p>
    ${type==='challan'?'<p style="margin-top:34px">Received by: ______________________</p>':''}
  </div>`;
  const isChallan=type==='challan';
  const pageHtml=isChallan
    ? `<div class="challan-page">${['School Copy','Parent Copy','Record Copy'].map(l=>`<div class="challan-copy">${makeDoc(l)}</div>`).join('')}</div>`
    : makeDoc('');
  const w=window.open('','_blank');
  if(!w)return toast('Print window block ho gayi hai. Browser mein popups allow karke dobara Print dabayein.');
  w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)} — ${esc(st.schoolName)}</title><style>${styles[fmt-1]||styles[0]} .logo{max-height:80px;display:block;margin:0 auto} .center{text-align:center} @page{size:${paper};margin:10mm} .copy{page-break-after:always} .copy-label{text-align:center;font-weight:800;letter-spacing:.08em;text-transform:uppercase;border:2px solid #333;border-radius:8px;padding:6px;margin-bottom:12px} .challan-page{display:flex;gap:0;width:100%} .challan-copy{flex:1;min-width:0;padding:0 10px;border-right:2px dashed #888} .challan-copy:last-child{border-right:0} .challan-copy .doc{padding:14px} .challan-copy h1{font-size:19px} .challan-copy h2{font-size:16px} .challan-copy td{font-size:12.5px;padding:6px} .copy:last-child{page-break-after:auto} @media print{button,.no-print{display:none}}</style></head>
  <body>
    <p class="center no-print" style="font-family:Arial;color:#475569">${st.printerName?`Printer: <b>${esc(st.printerName)}</b> · `:''}Paper: <b>${isChallan?'A4 (3 copies: School / Parent / Record)':esc(st.paperSize||'A4')}</b> · Pages: <b>${copies}</b> · Format <b>${fmt} (permanent)</b><br>Print dialog khul raha hai — connected printer wahan khud show ho jayega, bas Print dabayein.</p>
    ${Array.from({length:copies},()=>`<div class="copy">${pageHtml}</div>`).join('')}
    <p class="center no-print"><button onclick="window.print()" style="padding:12px 28px;font-size:16px">Print</button></p>
    <script>window.addEventListener('load',function(){setTimeout(function(){window.focus();window.print();},350);});<\/script>
  </body></html>`);
  w.document.close();
}
function printRows(pairs){return `<table>${pairs.map(([k,v])=>`<tr><td><b>${esc(k)}</b></td><td>${esc(v==null?'':v)}</td></tr>`).join('')}</table>`;}
/* ---------- Full-system extras ---------- */
async function markAllPresent(){
  const students=filtered('students');const [p,cls,sec]=(attClass||'').split('|');
  const list=students.filter(s=>s.portion===p&&s.className===cls&&(s.section||'A')===sec);
  for(const s of list){const ex=(S.attendance||[]).find(a=>a.studentId===s.id&&a.date===attDate);
    const body={studentId:s.id,studentName:s.name,portion:s.portion,className:s.className,section:s.section,date:attDate,status:'Present'};
    try{if(ex)await api('/api/attendance/'+ex.id,{method:'PUT',body:JSON.stringify(body)});else await api('/api/attendance',{method:'POST',body:JSON.stringify(body)});}catch(e){}}
  toast('Whole class marked Present and saved.');await reload();
}
function feeTools(){return `<div class="toolbar"><button class="btn-primary" onclick="generateChallans()">Auto-Generate Monthly Challans</button><button onclick="printAllChallans()">Print All Challans (3 Copies Each)</button><span style="color:var(--muted)">Name par click = fee details · WhatsApp button parent ko ready message kholta hai, Send aap dabayein ge.</span></div>`;}
async function generateChallans(){
  const month=prompt('Month (YYYY-MM):',new Date().toISOString().slice(0,7));if(!month)return;
  let made=0;
  for(const s of filtered('students').filter(x=>x.status!=='Left')){
    if((S.fees||[]).some(f=>f.studentId===s.id&&f.month===month))continue;
    try{await api('/api/fees',{method:'POST',body:JSON.stringify({studentId:s.id,studentName:s.name,portion:s.portion,className:s.className,section:s.section,month,total:Number(s.monthlyFee||0),paid:0,concession:0,lateFine:0,dueDate:month+'-10',status:'Pending'})});made++;}catch(e){}
  }
  toast(made+' challan(s) generated for '+month+'. Accountant ko bhi show honge.');await reload();
}
function printAllChallans(){const fees=filtered('fees');if(!fees.length)return toast('No fee records.');fees.slice(0,30).forEach((f,i)=>setTimeout(()=>printDoc('challan',f.id),i*700));}
function feeDetails(id){const f=S.fees.find(x=>x.id===id);if(!f)return;const bal=Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0));
  document.body.insertAdjacentHTML('beforeend',`<div class="modal-bg" id="modalBg"><div class="modal"><h3>Fee Details — ${esc(f.studentName)}</h3>
  ${simpleTable(['Detail','Value'],[['Class',esc(f.portion+' '+f.className+' '+(f.section||''))],['Month',esc(f.month)],['Total',money(f.total)],['Paid',money(f.paid)],['Concession',money(f.concession)],['Late Fine',money(f.lateFine)],['Balance',money(bal)],['Due Date',esc(f.dueDate)],['Status',pill(f.status)]])}
  <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:16px;flex-wrap:wrap"><button onclick="whatsappFee('${f.id}')">WhatsApp Parent</button><button onclick="printDoc('challan','${f.id}')">Print Challan (3 Copies)</button><button class="btn-primary" onclick="closeModal()">Close</button></div></div></div>`);}
function whatsappFee(id){const f=S.fees.find(x=>x.id===id);if(!f)return;const s=(S.students||[]).find(x=>x.id===f.studentId);
  const bal=Math.max(0,Number(f.total||0)+Number(f.lateFine||0)-Number(f.concession||0)-Number(f.paid||0));
  const phone=String((s&&s.phone)||'').replace(/\D/g,'').replace(/^0/,'92');
  const msg=encodeURIComponent(`Assalamualaikum, ${S.settings.schoolName}: ${f.studentName} (${f.className}) ki ${f.month} fee ${money(bal)} pending hai. Due date: ${f.dueDate}. Shukriya.`);
  window.open('https://wa.me/'+phone+'?text='+msg,'_blank');}
function studentTools(){return `<div class="toolbar"><button onclick="bulkImportStudents()">Bulk Import Students (CSV)</button><button onclick="promoteClass()">Bulk Promotion</button><button onclick="printClassIdCards()">Print Whole-Class ID Card Sheet</button></div>`;}
async function bulkImportStudents(){
  const text=prompt('CSV paste karein: Name,Portion,Class,Section,Roll,Father,Phone,MonthlyFee (har line ek student)');if(!text)return;
  let made=0;
  for(const line of text.split('\n').map(x=>x.trim()).filter(Boolean)){
    const p=line.split(',').map(x=>x.trim());if(p[0].toLowerCase()==='name')continue;
    try{await api('/api/students',{method:'POST',body:JSON.stringify({name:p[0],portion:p[1]||'Boys',className:p[2]||'Class 1',section:p[3]||'A',rollNo:Number(p[4]||0),fatherName:p[5]||'',phone:p[6]||'',monthlyFee:Number(p[7]||0),status:'Active',admissionDate:today()})});made++;}catch(e){}
  }
  toast(made+' student(s) imported.');await reload();
}
async function promoteClass(){
  const from=prompt('kis class ko promote karein? (e.g. Class 5)');if(!from)return;
  const classes=S.settings.classes||[];const idx=classes.indexOf(from);const to=classes[idx+1];
  if(!to)return toast('Agli class nahi mili.');
  if(!confirm(from+' ke saaray students '+to+' mein promote kar dein?'))return;
  let n=0;for(const s of filtered('students').filter(x=>x.className===from)){try{await api('/api/students/'+s.id,{method:'PUT',body:JSON.stringify({...s,className:to})});n++;}catch(e){}}
  toast(n+' student(s) promoted to '+to+'.');await reload();
}
function printClassIdCards(){const list=filtered('students');if(!list.length)return toast('No students.');list.slice(0,40).forEach((s,i)=>setTimeout(()=>printDoc('idcard',s.id),i*700));}
function positionsPanel(){
  const by={};for(const e of filtered('exams')){const k=e.studentId;by[k]=by[k]||{name:e.studentName,cls:e.portion+' '+e.className,tot:0,obt:0};by[k].tot+=Number(e.totalMarks||0);by[k].obt+=Number(e.obtained||0);}
  const rows=Object.values(by).map(x=>({...x,pct:x.tot?Math.round(x.obt/x.tot*100):0})).sort((a,b)=>b.pct-a.pct);
  if(!rows.length)return '';
  return `<div class="panel"><h3>Class Positions</h3>${simpleTable(['Position','Student','Class','Marks','%','Grade'],rows.map((x,i)=>[i+1,esc(x.name),esc(x.cls),x.obt+' / '+x.tot,x.pct+'%',grade(x.pct)]))}</div>`;
}
function payrollTools(){return `<div class="toolbar"><button class="btn-primary" onclick="generateSalaries()">Generate Monthly Salaries (Absent Deduction)</button><span style="color:var(--muted)">Salaries sirf Principal ko show hoti hain. Principal Approve kare to Accountant ko show hongi, Accountant Pay karega. Saturday/Sunday aur holidays par deduction nahi.</span></div>`;}
function workingDays(month){
  const [y,m]=month.split('-').map(Number);const days=new Date(y,m,0).getDate();const hol=new Set(S.settings.holidays||[]);let wd=0;
  for(let d=1;d<=days;d++){const dt=new Date(y,m-1,d);const iso=dt.toISOString().slice(0,10);if(dt.getDay()!==0&&dt.getDay()!==6&&!hol.has(iso))wd++;}
  return wd;
}
async function generateSalaries(){
  const month=prompt('Month (YYYY-MM):',new Date().toISOString().slice(0,7));if(!month)return;
  const wd=workingDays(month);let made=0;
  for(const t of filtered('teachers')){
    if((S.payroll||[]).some(p=>p.teacherId===t.id&&p.month===month))continue;
    const absent=(S.staffAttendance||[]).filter(a=>a.teacherId===t.id&&String(a.date).startsWith(month)&&a.status==='Absent').length;
    const basic=Number(t.salary||0);const ded=wd?Math.round(basic/wd*absent):0;
    try{await api('/api/payroll',{method:'POST',body:JSON.stringify({teacherId:t.id,teacherName:t.name,employeeId:t.employeeId,portion:t.portion,month,basic,allowances:0,deductions:ded,absentDays:absent,workingDays:wd,net:basic-ded,status:'Pending'})});made++;}catch(e){}
  }
  toast(made+' salary record(s) generated. Principal approve karein ge.');await reload();
}
async function salaryAction(id,status){const p=S.payroll.find(x=>x.id===id);if(!p)return;
  try{await api('/api/payroll/'+id,{method:'PUT',body:JSON.stringify({...p,status,paidDate:status==='Paid'?today():p.paidDate})});
  toast(status==='Approved'?'Salary approved, Accountant ko bhej di gayi.':'Salary paid mark ho gayi.');await reload();}catch(e){toast(e.message);}}
function expenseReport(){
  const month=new Date().toISOString().slice(0,7);const rows=filtered('expenses').filter(e=>String(e.date).startsWith(month));
  const by={};rows.forEach(e=>by[e.category]=(by[e.category]||0)+Number(e.amount||0));
  return `<div class="panel"><h3>Month-End Expense Report (${month}) — Accountant</h3>${simpleTable(['Category','Total'],Object.entries(by).map(([k,v])=>[esc(k),money(v)]))}<p><b>Grand Total: ${money(rows.reduce((s,e)=>s+Number(e.amount||0),0))}</b></p><button onclick="exportCsv('expenses')">Export Expenses CSV</button> <button onclick="printDoc('reports')">Print Report</button></div>`;
}
function staffReportTools(){
  const month=new Date().toISOString().slice(0,7);
  const rows=(S.teachers||[]).map(t=>{const a=(S.staffAttendance||[]).filter(x=>x.teacherId===t.id&&String(x.date).startsWith(month));
    return [esc(t.name),esc(t.employeeId||''),a.filter(x=>x.status==='Present').length,a.filter(x=>x.status==='Late').length,a.filter(x=>x.status==='Absent').length,a.filter(x=>x.status==='Leave').length];});
  return `<div class="panel"><h3>Principal Portal — Month-End Staff Report (${month})</h3>
  <div class="toolbar"><button class="btn-primary" onclick="autoAbsent()">Mark Auto-Absent (missed working days)</button><span style="color:var(--muted)">Saturday/Sunday aur Settings holidays exclude hain.</span></div>
  ${simpleTable(['Teacher','Employee ID','Present','Late','Absent','Leave'],rows)}</div>`;
}
async function autoAbsent(){
  const month=new Date().toISOString().slice(0,7);const [y,m]=month.split('-').map(Number);
  const hol=new Set(S.settings.holidays||[]);const upto=Math.min(new Date().getDate()-1,new Date(y,m,0).getDate());let made=0;
  for(const t of S.teachers||[]){
    for(let d=1;d<=upto;d++){const dt=new Date(y,m-1,d);const iso=dt.toISOString().slice(0,10);
      if(dt.getDay()===0||dt.getDay()===6||hol.has(iso))continue;
      if((S.staffAttendance||[]).some(a=>a.teacherId===t.id&&a.date===iso))continue;
      try{await api('/api/staffAttendance',{method:'POST',body:JSON.stringify({teacherId:t.id,teacherName:t.name,employeeId:t.employeeId,portion:t.portion,date:iso,status:'Absent'})});made++;}catch(e){}
    }
  }
  toast(made+' auto-Absent record(s) ban gaye.');await reload();
}
async function returnBook(id){const r=S.libraryIssues.find(x=>x.id===id);if(!r)return;
  const late=Math.max(0,Math.round((new Date(today())-new Date(r.dueDate))/86400000));const fine=late*10;
  try{await api('/api/libraryIssues/'+id,{method:'PUT',body:JSON.stringify({...r,status:'Returned',returnDate:today(),fine})});
  toast('Book returned.'+(fine?' Late fine: '+money(fine):''));await reload();}catch(e){toast(e.message);}}

boot();
