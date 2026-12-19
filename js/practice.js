"use strict";
/* Khoá chế độ tự ôn (tự chọn bài ở trang đầu), cần API /api/practice trên Vercel.
   - Bài mới mặc định khoá: học sinh chỉ làm được trong phòng thi giáo viên mở.
   - Giáo viên mở từng bài cho tự ôn trong chế độ giáo viên (cần mật khẩu).
   - Bài đang có phòng thi thì tự khoá tới khi phòng kết thúc.
   Không có máy chủ (mở file trên máy, artifact trên claude.ai) thì không khoá gì.
   Câu hỏi vẫn nằm trong file JS công khai, nên đây chỉ là khoá ở giao diện. */
const GATE={mode:'loading',open:[],live:[],p:null};   // mode: loading | api | off | error
const GATE_TXT={closed:'Đang khoá · giáo viên chưa mở bài này để tự ôn',live:'Đang thi trên lớp · tự làm được sau khi phòng kết thúc'};
function gateSet(j){GATE.mode='api';GATE.open=j.open.map(Number);GATE.live=(j.live||[]).map(Number);}
function gateState(L){
  if(GATE.mode==='off')return 'open';
  if(GATE.mode!=='api')return GATE.mode;
  return GATE.live.includes(L)?'live':GATE.open.includes(L)?'open':'closed';
}
function gateLoad(){
  if(GATE.p)return GATE.p;
  GATE.p=(async()=>{
    const first=GATE.mode==='loading';let r=null,j=null;
    try{if(typeof fetch==='function')r=await fetch('api/practice',{cache:'no-store'});}catch(e){}
    if(r){try{j=await r.json();}catch(e){}}
    if(r&&r.ok&&j&&j.ok===true&&Array.isArray(j.open))gateSet(j);
    else if(GATE.mode!=='api')GATE.mode=r&&r.status>=500&&j&&j.ok===false?'error':'off';
    GATE.p=null;
    if(first)gatePick();
    gateRender();
  })();
  return GATE.p;
}
/* Lần tải đầu: nếu bài đang chọn bị khoá mà có bài khác mở thì chọn sẵn bài mở. */
function gatePick(){
  if(gateState(S.lesson)==='open')return;
  const b=$$('[data-l]').find(x=>gateState(+x.dataset.l)==='open');
  if(b)b.click();
}
function gateRender(){
  let anyOpen=false;
  $$('[data-l]').forEach(b=>{
    const st=gateState(+b.dataset.l);if(st==='open')anyOpen=true;
    let s=b.querySelector('.lk');if(!s){s=el('span','lk');b.append(s);}
    s.textContent=GATE_TXT[st]||'';s.classList.toggle('live',st==='live');
    b.classList.toggle('locked',st==='closed'||st==='live');
  });
  const st=gateState(S.lesson);
  $('#start').disabled=st==='loading';
  $('#startMsg').textContent=st==='open'?'':st==='loading'?'Đang kiểm tra bài nào được mở…':st==='error'?'Chưa kiểm tra được bài nào được mở. Thử lại sau giây lát.'
    :st==='live'?'Bài này đang thi trên lớp. Hãy vào phòng thi bằng mã giáo viên đưa (ô bên dưới).'
    :anyOpen?'Bài này đang khoá. Chọn bài khác, hoặc vào phòng thi bằng mã giáo viên đưa.'
    :'Giáo viên chưa mở bài nào để tự ôn. Trong giờ học, hãy vào phòng thi bằng mã giáo viên đưa (ô bên dưới).';
  if(!$('#teacher').classList.contains('hide'))gateTeacherRender();
}
/* Bấm Bắt đầu khi bài đang khoá: hỏi lại máy chủ (giáo viên có thể vừa mở), mở được thì vào bài luôn,
   không thì hiện thông báo. */
function gateRetry(){
  show('home');
  gateLoad().then(()=>{if(gateState(S.lesson)==='open')startQuiz();else gateDialog();});
}
function gateDialog(){
  const st=gateState(S.lesson),L=LESSONS[S.lesson],name=L?L.title:'Bài '+S.lesson;
  const [t,p]=st==='live'?['Bài này đang thi trên lớp',name+' đang có phòng thi. Hãy vào phòng bằng mã 4 số giáo viên đưa, hoặc quét mã QR trên màn hình. Phòng kết thúc rồi bạn mới tự ôn được bài này.']
    :st==='error'?['Chưa kiểm tra được','Không kết nối được máy chủ để xem bài nào được mở. Thử lại sau giây lát.']
    :['Bài này chưa được mở',name+' chưa được giáo viên mở để tự ôn. Trong giờ học, hãy vào phòng thi bằng mã 4 số giáo viên đưa.'];
  $('#gateDlgT').textContent=t;$('#gateDlgP').textContent=p;
  $('#gateDlgGo').classList.toggle('hide',st==='error');
  $('#gateDlg').classList.remove('hide');
  (st==='error'?$('#gateDlgX'):$('#gateDlgGo')).focus();
}
function gateDialogClose(toRoom){
  $('#gateDlg').classList.add('hide');
  if(toRoom){const i=$('#roomin');i.focus();try{i.scrollIntoView({block:'center'});}catch(e){}}
  else $('#start').focus();
}

/* ---- Chế độ giáo viên ---- */
function gateTeacherRender(){
  const rows=$('#gateRows'),api=GATE.mode==='api';
  $('#gateAuth').classList.toggle('hide',!api);
  if(!api){
    rows.replaceChildren(el('p','note',GATE.mode==='loading'?'Đang tải…':GATE.mode==='error'?'Không đọc được trạng thái từ máy chủ. Thử tải lại trang.'
      :'Bản đang mở chưa kết nối máy chủ nên không khoá được: học sinh tự làm được mọi bài. Khoá bài cần bản đã đưa lên Vercel (có Upstash).'));
    return;
  }
  rows.replaceChildren(...Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).map(L=>{
    const st=gateState(L),open=GATE.open.includes(L),d=el('div','grow'),t=el('div');
    t.append(el('b','',LESSONS[L].title),el('div','note',st==='live'?(open?'Đang thi trên lớp: tạm khoá, tự mở lại khi phòng kết thúc':'Đang thi trên lớp · đang khoá'):open?'Đang mở cho học sinh tự ôn':'Đang khoá'));
    const b=el('button','btn small'+(open?' ghost':''),open?'Khoá lại':'Mở cho tự ôn');
    b.dataset.gl=L;b.onclick=()=>gateToggle(L,!open,b);
    d.append(t,b);return d;
  }));
}
async function gateToggle(L,open,btn){
  const msg=$('#gateMsg'),token=$('#ptoken').value.trim();
  if(!token){msg.textContent='Nhập mật khẩu giáo viên trước.';$('#ptoken').focus();return;}
  btn.disabled=true;msg.textContent='Đang lưu…';
  let r=null,j=null;
  try{
    r=await fetch('api/practice',{method:'POST',headers:{'Content-Type':'application/json','x-admin-token':token},body:JSON.stringify({lesson:L,open})});
    j=await r.json();
  }catch(e){}
  btn.disabled=false;
  if(r&&r.ok&&j&&j.ok===true){gateSet(j);msg.textContent=(open?'Đã mở ':'Đã khoá ')+LESSONS[L].title+'. Máy học sinh cập nhật sau khoảng 15 giây.';}
  else msg.textContent=!r?'Không kết nối được máy chủ.':r.status===401?'Mật khẩu chưa đúng.':r.status===403?'Máy chủ chưa đặt ADMIN_TOKEN.':'Không lưu được (mã '+r.status+').';
  gateRender();
}
