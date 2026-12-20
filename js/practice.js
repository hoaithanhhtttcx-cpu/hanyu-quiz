"use strict";
/* Khoá ôn tập (trang on-tap/), cần API /api/practice trên Vercel.
   - Bài mới mặc định khoá ("Chờ cô mở"): học sinh chỉ làm được trong phòng thi giáo viên mở.
   - Giáo viên mở từng bài cho ôn tập ở trang giáo viên (giao-vien/, cần đăng nhập).
   - Bài đang có phòng thi thì tự khoá tới khi phòng kết thúc ("Đang thi trên lớp").
   Không có máy chủ (mở file trên máy, artifact trên claude.ai) thì không khoá gì.
   Câu hỏi vẫn nằm trong file JS công khai, nên đây chỉ là khoá ở giao diện. */
const GATE={mode:'loading',open:[],live:[],p:null};   // mode: loading | api | off | error
const GATE_TXT={open:'Được ôn',closed:'Chờ cô mở',live:'Đang thi trên lớp',loading:'Đang kiểm tra…',error:'Chưa kiểm tra được'};
function gateSet(j){GATE.mode='api';GATE.open=j.open.map(Number);GATE.live=(j.live||[]).map(Number);}
function gateState(L){
  if(GATE.mode==='off')return 'open';
  if(GATE.mode!=='api')return GATE.mode;
  return GATE.live.includes(L)?'live':GATE.open.includes(L)?'open':'closed';
}
function gateLoad(){
  if(GATE.p)return GATE.p;
  GATE.p=(async()=>{
    let r=null,j=null;
    try{if(typeof fetch==='function')r=await fetch(API+'practice',{cache:'no-store'});}catch(e){}
    if(r){try{j=await r.json();}catch(e){}}
    if(r&&r.ok&&j&&j.ok===true&&Array.isArray(j.open))gateSet(j);
    else if(GATE.mode!=='api')GATE.mode=r&&r.status>=500&&j&&j.ok===false?'error':'off';
    GATE.p=null;
    gateRender();
  })();
  return GATE.p;
}
/* Trạng thái trên từng thẻ bài, nút chế độ (tắt khi đang kiểm tra) và dòng nhắc dưới danh sách. */
function gateRender(){
  let anyOpen=false;
  $$('[data-l]').forEach(b=>{
    const st=gateState(+b.dataset.l);if(st==='open')anyOpen=true;
    let s=b.querySelector('.lk');if(!s){s=el('span','lk');b.append(s);}
    s.textContent=GATE_TXT[st]||'';s.className='lk '+st;
    b.classList.toggle('locked',st==='closed'||st==='live');
  });
  $$('[data-mode]').forEach(x=>{x.disabled=gateState(S.lesson)==='loading';});
  const st=gateState(S.lesson),m=$('#startMsg');if(!m)return;
  m.textContent=st==='open'?'':st==='loading'?'Đang kiểm tra bài nào được mở…':st==='error'?'Chưa kiểm tra được bài nào được mở. Thử lại sau giây lát.'
    :st==='live'?'Bài này đang thi trên lớp. Hãy vào phòng bằng mã giáo viên đưa.'
    :anyOpen?'Bài này chưa được mở. Chọn bài khác, hoặc vào phòng bằng mã giáo viên đưa.'
    :'Cô chưa mở bài nào để ôn. Trong giờ học, hãy vào phòng bằng mã giáo viên đưa.';
}
/* Bắt đầu bài đang khoá: hỏi lại máy chủ (giáo viên có thể vừa mở), mở được thì vào bài luôn, không thì hiện thông báo. */
function gateRetry(mode){
  show('home');
  gateLoad().then(()=>{if(gateState(S.lesson)==='open')startQuiz(mode);else gateDialog();});
}
function gateDialog(){
  const st=gateState(S.lesson),L=LESSONS[S.lesson],name=L?L.title:'Bài '+S.lesson;
  const [t,p]=st==='live'?['Bài này đang thi trên lớp',name+' đang có phòng thi. Hãy vào phòng bằng mã 4 số giáo viên đưa, hoặc quét mã QR trên màn hình. Phòng kết thúc rồi bạn mới ôn được bài này.']
    :st==='error'?['Chưa kiểm tra được','Không kết nối được máy chủ để xem bài nào được mở. Thử lại sau giây lát.']
    :['Bài này chưa được mở',name+' chưa được giáo viên mở cho ôn tập. Trong giờ học, hãy vào phòng thi bằng mã 4 số giáo viên đưa.'];
  $('#gateDlgT').textContent=t;$('#gateDlgP').textContent=p;
  $('#gateDlgGo').classList.toggle('hide',st==='error');
  $('#gateDlg').classList.remove('hide');
  (st==='error'?$('#gateDlgX'):$('#gateDlgGo')).focus();
}
/* toRoom: sang cổng, ô nhập mã được focus (#ma). Không thì trả focus về thẻ bài. */
function gateDialogClose(toRoom){
  $('#gateDlg').classList.add('hide');
  if(toRoom){goPage(pageUrl('gate')+'#ma');return;}
  const b=$('[data-l="'+S.lesson+'"]');if(b)b.focus();
}
