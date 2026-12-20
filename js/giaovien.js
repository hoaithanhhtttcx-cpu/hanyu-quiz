"use strict";
/* Trang giáo viên (giao-vien/): đăng nhập, phiên đăng nhập, mở cho ôn tập, tài khoản, gắn sự kiện và khởi động.
   Phiên đăng nhập là cookie HttpOnly do /api/admin đặt; trang không đọc được cookie, chỉ hỏi máy chủ ?a=me.
   Không có máy chủ (mở file trên máy) thì chạy chế độ ngoại tuyến: chỉ mã QR, bảng trên máy này và nhập mã kết quả. */
const ME={user:null,offline:false};
const ROLE_VI={admin:'quản trị',teacher:'giáo viên'};

async function adminApi(method,params,body){
  const url=API+'admin'+(params?'?'+new URLSearchParams(params):'');
  const o={method,credentials:'same-origin',headers:{}};
  if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body);}
  let r;try{r=await fetch(url,o);}catch(e){return {status:0,ok:false,body:{}};}
  let j=null;try{j=await r.json();}catch(e){}
  const out={status:r.status,ok:r.ok&&!!j&&j.ok===true,body:j||{}};
  if(r.status===401&&j&&j.error==='login'&&ME.user)sessionExpired();
  return out;
}

/* ---------- Đăng nhập ---------- */
function showLogin(msg,needSetup){
  ME.user=null;hostStop();show('login');
  $('#loginCard').classList.toggle('hide',!!needSetup);
  $('#setupCard').classList.toggle('hide',!needSetup);
  if(needSetup)setupMode(true);
  $('#lMsg').textContent=msg||'';$('#lPass').value='';
  (needSetup?$('#sToken'):$('#lUser')).focus();
}
function sessionExpired(){showLogin('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.');}
/* first: chưa có tài khoản nào (tạo quản trị đầu tiên); không thì là đặt lại mật khẩu quản trị khi quên. */
function setupMode(first){
  $('#sTitle').textContent=first?'Tạo tài khoản quản trị đầu tiên':'Đặt lại mật khẩu quản trị';
  $('#sNote').textContent=(first?'Chưa có tài khoản nào. ':'Dùng khi quên mật khẩu tài khoản quản trị. ')+
    'Nhập mã ADMIN_TOKEN (người deploy đặt trong Vercel: Settings, Environment Variables), tên đăng nhập và mật khẩu mới.';
  $('#toLogin').classList.toggle('hide',!!first);$('#sMsg').textContent='';
}
async function doLogin(){
  const u=$('#lUser').value.trim(),p=$('#lPass').value,msg=$('#lMsg');
  if(!u||!p){msg.textContent='Nhập tên đăng nhập và mật khẩu.';return;}
  $('#lGo').disabled=true;msg.textContent='Đang đăng nhập…';
  const r=await adminApi('POST',null,{action:'login',username:u,password:p});
  $('#lGo').disabled=false;
  if(r.ok){$('#lPass').value='';msg.textContent='';enter(r.body.user);return;}
  msg.textContent=r.status===401?'Tên đăng nhập hoặc mật khẩu chưa đúng.':r.status===429?'Sai quá nhiều lần. Thử lại sau '+(r.body.minutes||15)+' phút.':r.status===0?'Không kết nối được máy chủ.':'Không đăng nhập được (mã '+r.status+').';
}
async function doSetup(){
  const t=$('#sToken').value.trim(),u=$('#sUser').value.trim(),p=$('#sPass').value,p2=$('#sPass2').value,msg=$('#sMsg');
  if(!t||!u||!p){msg.textContent='Nhập đủ mã ADMIN_TOKEN, tên đăng nhập và mật khẩu.';return;}
  if(p.length<8){msg.textContent='Mật khẩu cần ít nhất 8 ký tự.';return;}
  if(p!==p2){msg.textContent='Hai lần nhập mật khẩu chưa giống nhau.';return;}
  $('#sGo').disabled=true;msg.textContent='Đang lưu…';
  const r=await adminApi('POST',null,{action:'setup',token:t,username:u,password:p});
  $('#sGo').disabled=false;
  if(r.ok){['#sToken','#sPass','#sPass2'].forEach(s=>$(s).value='');msg.textContent='';enter(r.body.user);return;}
  const e=r.body.error;
  msg.textContent=r.status===401?'Mã ADMIN_TOKEN chưa đúng.':r.status===403?'Máy chủ chưa đặt ADMIN_TOKEN.':r.status===429?'Sai quá nhiều lần. Thử lại sau '+(r.body.minutes||15)+' phút.'
    :e==='exists'?'Tên này đang là tài khoản giáo viên. Chọn tên khác.':e==='username'?'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.'
    :e==='password'?'Mật khẩu cần 8–200 ký tự.':r.status===0?'Không kết nối được máy chủ.':'Không lưu được (mã '+r.status+').';
}
async function doLogout(){await adminApi('POST',null,{action:'logout'});showLogin('Đã đăng xuất.');}

/* ---------- Vào trang giáo viên ---------- */
function enter(user){
  ME.user=user;ME.offline=false;
  show('teacher');
  $('#whoami').textContent='Đăng nhập: '+user.name+' ('+(ROLE_VI[user.role]||user.role)+')';
  $('#logout').classList.remove('hide');
  $$('.srv').forEach(x=>x.classList.remove('hide'));$('#offNote').classList.add('hide');
  $('#usersCard').classList.toggle('hide',user.role!=='admin');
  roomCardInit();roomList();gateLoadT();if(user.role==='admin')usersLoad();
  tabGo(tabFromUrl());
  dashCommon();
  const c=route().phong;if(c)hostOpen(c,null,{restore:true});   // tải lại khi đang điều khiển phòng (cả sau khi đăng nhập lại)
}
function offline(){
  ME.user=null;ME.offline=true;
  show('teacher');
  $('#whoami').textContent='';$('#logout').classList.add('hide');
  $$('.srv').forEach(x=>x.classList.add('hide'));$('#offNote').classList.remove('hide');
  $('#codeBox').open=true;tabGo(TAB_NOW==='kq'?'kq':'lop');
  dashCommon();
}
function dashCommon(){
  if(!$('#qrlink').value)$('#qrlink').value=studentUrl();
  $('#otlink').value=pageUrl('ontap');
  boardButtons();refreshBoards();drawQR();
  if(boardMode==='api')pollAPI(tLesson).catch(()=>{});
}

/* ---------- Các mục (tab): Lên lớp · Bài học · Kết quả · Tài khoản ----------
   Địa chỉ /giao-vien#/bai-hoc…; tải lại vẫn ở đúng mục. Màn điều khiển phòng (#/phong/mã) không đổi. */
const TABS={lop:'#/lop',bai:'#/bai-hoc',kq:'#/xep-hang',tk:'#/tai-khoan'};
let TAB_NOW='lop';
function tabFromUrl(){
  const h=location.hash;for(const k in TABS)if(TABS[k]===h)return k;
  const v=ssGet('quiz_gvtab_v1');return v&&TABS[v.t]?v.t:'lop';
}
function tabGo(t,user){
  if(!TABS[t]||(ME.offline&&(t==='bai'||t==='tk')))t='lop';
  TAB_NOW=t;ssSet('quiz_gvtab_v1',{t});
  $$('#tabs [data-tab]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===t)));
  $$('#teacher [data-panel]').forEach(p=>p.classList.toggle('hide',p.dataset.panel!==t));
  if(user&&!route().phong)try{history.replaceState(history.state,'',location.pathname+location.search+TABS[t]);}catch(e){}
  if(t==='bai'&&ME.user)gateLoadT();
}

/* ---------- Mở cho ôn tập (khoá trang on-tap/) ---------- */
const TG={open:[],live:[]};
async function gateLoadT(){
  try{const r=await fetch(API+'practice',{cache:'no-store'});const j=await r.json();if(j&&j.ok){TG.open=j.open.map(Number);TG.live=(j.live||[]).map(Number);}}catch(e){}
  gateTeacherRender();
}
function gateTeacherRender(){
  $('#gateRows').replaceChildren(...Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).map(L=>{
    const open=TG.open.includes(L),live=TG.live.includes(L),d=el('div','grow'),t=el('div');
    t.append(el('b','',LESSONS[L].title),el('div','note',live?(open?'Đang thi trên lớp: tạm khoá, tự mở lại khi phòng kết thúc':'Đang thi trên lớp · đang khoá'):open?'Đang mở cho ôn tập':'Đang khoá'));
    /* Công tắc bật/tắt: nhìn vào biết ngay bài nào đang mở cho ôn tập. */
    const b=el('button','switch');b.setAttribute('role','switch');b.setAttribute('aria-checked',String(open));
    b.setAttribute('aria-label','Mở cho ôn tập '+LESSONS[L].title);b.title=open?'Đang mở · bấm để khoá':'Đang khoá · bấm để mở';
    b.dataset.gl=L;b.onclick=()=>gateToggle(L,!open,b);
    d.append(t,b);return d;
  }));
}
async function gateToggle(L,open,btn){
  const msg=$('#gateMsg');
  btn.disabled=true;msg.textContent='Đang lưu…';
  const r=await adminApi('POST',null,{action:'practice',lesson:L,open});
  btn.disabled=false;
  if(r.ok){TG.open=r.body.open;TG.live=r.body.live;msg.textContent=(open?'Đã mở cho ôn tập ':'Đã khoá ')+LESSONS[L].title+'. Máy học sinh cập nhật sau khoảng 15 giây.';}
  else msg.textContent=r.status===401?'':r.status===0?'Không kết nối được máy chủ.':'Không lưu được (mã '+r.status+').';
  gateTeacherRender();
}

/* ---------- Tài khoản ---------- */
async function changePassword(){
  const o=$('#pOld').value,p=$('#pNew').value,p2=$('#pNew2').value,msg=$('#pMsg');
  if(!o||!p){msg.textContent='Nhập mật khẩu hiện tại và mật khẩu mới.';return;}
  if(p.length<8){msg.textContent='Mật khẩu mới cần ít nhất 8 ký tự.';return;}
  if(p!==p2){msg.textContent='Hai lần nhập mật khẩu mới chưa giống nhau.';return;}
  const r=await adminApi('POST',null,{action:'password',old:o,password:p});
  if(r.ok){['#pOld','#pNew','#pNew2'].forEach(s=>$(s).value='');msg.textContent='Đã đổi mật khẩu. Các máy khác đang đăng nhập tài khoản này đã bị đăng xuất.';}
  else msg.textContent=r.body.error==='old'?'Mật khẩu hiện tại chưa đúng.':r.status===0?'Không kết nối được máy chủ.':'Không đổi được (mã '+r.status+').';
}
async function usersLoad(){
  const r=await adminApi('GET',{a:'users'});
  if(!r.ok)return;
  $('#usersBox').replaceChildren(...r.body.users.map(u=>{
    const d=el('div','grow'),t=el('div');
    t.append(el('b','',u.name),el('div','note',ROLE_VI[u.role]||u.role));d.append(t);
    if(ME.user&&u.name!==ME.user.name){
      const x=el('button','btn small ghost','Xoá');x.dataset.deluser=u.name;
      x.onclick=async()=>{
        if(!x.dataset.sure){x.dataset.sure='1';x.textContent='Bấm lần nữa';setTimeout(()=>{if(x.isConnected){x.removeAttribute('data-sure');x.textContent='Xoá';}},4000);return;}
        const q=await adminApi('POST',null,{action:'deleteUser',username:u.name});
        $('#uMsg').textContent=q.ok?'Đã xoá tài khoản '+u.name+'.':'Không xoá được (mã '+q.status+').';usersLoad();
      };
      d.append(x);
    }
    return d;
  }));
}
async function userAction(action){
  const u=$('#uName').value.trim(),p=$('#uPass').value,msg=$('#uMsg');
  if(!u||!p){msg.textContent='Nhập tên đăng nhập và mật khẩu.';return;}
  const r=await adminApi('POST',null,action==='createUser'?{action,username:u,password:p,role:$('#uRole').value}:{action,username:u,password:p});
  const e=r.body.error;
  if(r.ok){$('#uPass').value='';msg.textContent=action==='createUser'?'Đã tạo tài khoản '+u.toLowerCase()+'. Gửi tên và mật khẩu cho người dùng.':'Đã đặt lại mật khẩu cho '+u.toLowerCase()+'. Các máy đang đăng nhập tài khoản đó đã bị đăng xuất.';usersLoad();}
  else msg.textContent=e==='exists'?'Tên này đã có.':e==='user'?'Không có tài khoản tên này.':e==='username'?'Tên đăng nhập 3–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.'
    :e==='password'?'Mật khẩu cần 8–200 ký tự.':r.status===0?'Không kết nối được máy chủ.':'Không thực hiện được (mã '+r.status+').';
}

/* ---------- Gắn sự kiện ---------- */
$('#lGo').onclick=doLogin;
['#lUser','#lPass'].forEach(s=>$(s).addEventListener('keydown',e=>{if(e.key==='Enter')doLogin();}));
$('#toSetup').onclick=()=>{$('#loginCard').classList.add('hide');$('#setupCard').classList.remove('hide');setupMode(false);$('#sToken').focus();};
$('#toLogin').onclick=()=>{$('#setupCard').classList.add('hide');$('#loginCard').classList.remove('hide');$('#lUser').focus();};
$('#sGo').onclick=doSetup;
$('#sPass2').addEventListener('keydown',e=>{if(e.key==='Enter')doSetup();});
$('#logout').onclick=doLogout;
$('#mkroom').onclick=hostCreate;
$('#listrooms').onclick=roomList;
$('#mkqr').onclick=()=>{const q=$('#qr'),h=q.classList.toggle('hide');$('#mkqr').textContent=h?'Hiện mã QR':'Ẩn mã QR';if(!h)drawQR();};
const copyFrom=id=>async()=>{const i=$(id),m=$('#copyMsg');
  try{await navigator.clipboard.writeText(i.value);m.textContent='Đã sao chép: '+i.value;}catch(e){i.select();m.textContent='Chưa sao chép được tự động: link đã được bôi đen, bấm giữ để sao chép.';}};
$('#copyLink').onclick=copyFrom('#qrlink');$('#copyOt').onclick=copyFrom('#otlink');
$$('#tabs [data-tab]').forEach(b=>b.onclick=()=>tabGo(b.dataset.tab,true));
$('#addcode').onclick=addCode;
$('#clearboard').onclick=clearBoard;
$('#clearlocal').onclick=()=>{saveLocal([]);$('#codeMsg').textContent='Đã xoá kết quả lưu trên máy này.';refreshBoards();};
$('#pGo').onclick=changePassword;
$('#uAdd').onclick=()=>userAction('createUser');
$('#uReset').onclick=()=>userAction('resetPassword');
$('#hStart').onclick=()=>hostAct('start');
$('#hReveal').onclick=()=>hostAct('reveal');
$('#hNext').onclick=()=>hostAct('next');
$('#hEndBtn').onclick=()=>{const b=$('#hEndBtn');if(b.dataset.sure){b.removeAttribute('data-sure');b.textContent='Kết thúc phòng';hostAct('end');}else{b.dataset.sure='1';b.textContent='Bấm lần nữa để kết thúc';setTimeout(()=>{b.removeAttribute('data-sure');b.textContent='Kết thúc phòng';},4000);}};
$('#hBack').onclick=()=>hostLeave();
/* Nút Back/Forward: bỏ '#/phong/' thì về danh sách (phòng vẫn chạy); có '#/phong/mã' thì vào lại màn điều khiển. */
window.addEventListener('popstate',()=>{
  if(popSkip()||!ME.user)return;
  const c=route().phong;
  if(c){if(!HV.on||HV.code!==c)hostOpen(c,null,{restore:true});}
  else if(HV.on||!$('#host').classList.contains('hide'))hostLeave('',true);
});

/* ---------- Khởi động ---------- */
async function boot(){
  const r=await adminApi('GET',{a:'me'});
  if(r.ok)enter(r.body.user);
  else if(r.status===401&&r.body.error==='login')showLogin('',r.body.needSetup);
  else if(r.status>=500&&r.body.error)showLogin('Máy chủ đang lỗi (mã '+r.status+'). Thử tải lại trang sau giây lát.');
  else offline();   // không có /api/admin: mở file trên máy hoặc chạy ngoài Vercel
}
initDB().then(()=>{if(!$('#teacher').classList.contains('hide'))refreshBoards();});
window.LESSONS_READY.then(boot);
$('#hCopy').onclick=async()=>{const b=$('#hCopy'),t=$('#hLink').textContent;
  try{await navigator.clipboard.writeText(t);b.textContent='Đã sao chép ✓';}
  catch(e){const r=document.createRange();r.selectNodeContents($('#hLink'));getSelection().removeAllRanges();getSelection().addRange(r);b.textContent='Bấm giữ link để sao chép';}
  setTimeout(()=>b.textContent='Sao chép link',2000);};
