"use strict";
/* Phòng thi trực tiếp (giống Kahoot), phần của HỌC SINH, cần API /api/room trên Vercel.
   Học sinh: quét QR (/p/1234) hoặc gõ mã ở cổng -> nhập tên -> phòng chờ (tên các bạn, khởi động, đổi tên)
   -> làm từng câu cùng cả lớp. Trang p/ (js/room.js gắn sự kiện). Phần giáo viên ở js/host.js, trên trang giao-vien/.
   Máy học sinh hỏi trạng thái phòng mỗi ~1,5 giây; mỗi câu có 3 giây chuẩn bị để cả lớp bắt đầu cùng lúc.
   Trong phòng: giữ màn hình sáng (Wake Lock, nếu có), lỗi mạng liên tiếp thì hiện "Mất kết nối, đang thử lại…".
   Bản lưu LIVE_KEY (localStorage, dùng chung các tab): {code, name, pid, left?} để tải lại tự vào lại phòng;
   thêm {v, at, perm (thứ tự đáp án đã xáo), log [[qi, đúng]], pick {qi, k} (đáp án đã chọn), ended?} để tải lại
   giữ đúng thứ tự đáp án, đáp án đã chọn và câu sai. Phần thêm cũ hơn 3 giờ thì không dùng. */
const pollMs=()=>window.LIVE_POLL||1500;
const rid=()=>'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
async function roomApi(method,params,body,headers){
  const url=API+'room'+(params?'?'+new URLSearchParams(params):'');
  const o={method,headers:Object.assign({},headers||{})};
  if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body);}
  const r=await fetch(url,o);let j=null;try{j=await r.json();}catch(e){}
  return {status:r.status,ok:r.ok&&!!j&&j.ok===true,body:j||{}};
}

/* ================= Học sinh ================= */
/* lock: Wake Lock đang giữ; warm: bộ xoay "Khởi động"; fails: số lần hỏi máy chủ lỗi liên tiếp; cd: số đếm ngược đang hiện;
   prev: tên cũ vừa đổi (CDN có thể còn trả tên cũ một lượt). */
const LV={code:null,name:'',pid:'',room:null,off:0,poll:null,wake:null,qi:-1,revealed:-1,ans:null,score:0,log:{},on:false,seen:-9,joinAns:null,ended:false,ask:null,ranked:false,
  lock:null,warm:null,fails:0,cd:0,prev:''};
const sNow=()=>Date.now()+LV.off;
function liveStop(){
  LV.on=false;clearTimeout(LV.poll);clearTimeout(LV.wake);S.live=false;stopTimer();
  liveWarmStop();liveWakeOff();liveConn(false);$('#jLobby').classList.add('hide');
}
function jHomeText(t){const b=$('#jHome');if(!b.dataset.sure)b.textContent=t;}
/* cd: số đếm ngược 3–2–1 (chữ rất to). */
function liveWait(title,big,status,cd){
  jHomeText(LV.on?'Rời phòng':'Về trang đầu');
  show('join');$('#jForm').classList.add('hide');$('#jWait').classList.remove('hide');
  $('#jHello').textContent=title;$('#jBig').textContent=big||'';$('#jStatus').textContent=status||'';
  $('#jBig').classList.toggle('cd',!!cd);
}
async function liveOpen(code){
  code=String(code||'').trim();
  liveStop();LV.code=code;LV.room=null;LV.ended=false;
  delete $('#jHome').dataset.sure;jHomeText('Nhầm phòng? Về trang đầu');
  show('join');$('#jCode').textContent=code;$('#jLesson').textContent='';$('#jMsg').textContent='';$('#jCount').textContent='';
  $('#jForm').classList.remove('hide');$('#jWait').classList.add('hide');$('#jGo').disabled=true;
  if(!/^\d{4}$/.test(code)){$('#jForm').classList.add('hide');liveWait('Mã phòng không đúng','','Mã phòng gồm 4 chữ số.');return;}
  let r;try{r=await roomApi('GET',{code});}catch(e){r={status:0};}
  const saved=liveSaved(),mine=!!(saved&&saved.code===code&&saved.name);
  if(!r.ok&&r.status===404&&mine)lsSet(LIVE_KEY,null);   // phòng đã đóng hoặc hết hạn: bỏ bản lưu
  if(!r.ok&&r.status===404){$('#jForm').classList.add('hide');liveWait('Không tìm thấy phòng '+code,'','Kiểm tra lại mã với giáo viên, hoặc phòng đã đóng.');jHomeText('Về trang đầu');return;}
  if(!r.ok){$('#jMsg').textContent=r.status===404?'Không tìm thấy phòng '+code+'. Kiểm tra lại mã, hoặc phòng đã đóng.':'Không kết nối được máy chủ. Thử lại sau giây lát.';return;}
  if(!LESSONS[r.body.lesson]){$('#jMsg').textContent='Trang này chưa có bài '+r.body.lesson+'. Hãy tải lại trang.';return;}
  LV.room=r.body;$('#jLesson').textContent=LESSONS[r.body.lesson].title;
  if(r.body.state==='end'){
    if(mine&&!saved.left&&fresh(saved)){liveEndRestore(saved,r.body);return;}   // tải lại ở màn hết bài
    if(!(r.body.qi>=0)){liveClosedEarly();return;}
    liveWait('Phòng '+code+' đã kết thúc','','Chờ giáo viên đưa mã phòng mới.');jHomeText('Về trang đầu');return;
  }
  $('#jGo').disabled=false;
  if(mine){$('#jName').value=saved.name;if(!saved.left)liveJoin();}   // left: bạn đã bấm Rời phòng, không tự vào lại
  else{if(!$('#jName').value)$('#jName').value=nameGet();$('#jName').focus();}   // điền sẵn tên dùng lần trước
}
async function liveJoin(){
  const name=cleanName($('#jName').value);
  if(!name){$('#jName').focus();return;}
  const saved=liveSaved();
  const pid=saved&&saved.code===LV.code&&saved.name&&saved.name.toLowerCase()===name.toLowerCase()?saved.pid:rid();
  $('#jGo').disabled=true;$('#jMsg').textContent='Đang vào phòng…';
  let r;try{r=await roomApi('POST',null,{action:'join',code:LV.code,name,pid});}catch(e){r={status:0,body:{}};}
  $('#jGo').disabled=false;
  if(!r.ok){
    const e=r.body.error;
    if(e==='started'){$('#jMsg').innerHTML='Phòng đã bắt đầu thi, không vào thêm được.'+(PRACTICE_ON?' Bạn có thể ôn lại bài này ở <a class="link" href="'+pageUrl('ontap')+'">trang Ôn tập</a> sau giờ học.':'');return;}
    $('#jMsg').textContent=e==='name-taken'?'Tên này đã có bạn khác dùng. Thêm họ hoặc lớp, ví dụ "Lan 12A".':e==='ended'?'Phòng này đã kết thúc.':e==='full'?'Phòng đã đủ người.':e==='kicked'?'Giáo viên đã mời tên này ra khỏi phòng.':e==='badname'?'Tên này không phù hợp. Hãy dùng tên thật của bạn.':e==='slow'?'Đang có quá nhiều người vào cùng lúc. Chờ vài giây rồi bấm lại.':r.status===404?'Phòng đã đóng.':'Không vào được phòng. Thử lại.';
    return;
  }
  LV.name=r.body.me.name;LV.pid=pid;LV.score=r.body.me.score||0;LV.qi=-1;LV.revealed=-1;LV.ans=null;LV.log={};LV.seen=-9;LV.ended=false;
  LV.joinAns=r.body.me.ans||null;   // máy chủ báo lại câu hiện tại đã trả lời chưa (tải lại, hoặc trả lời ở tab khác)
  S.lesson=r.body.room.lesson;S.name=LV.name;S.score=LV.score;
  /* Cùng phòng, cùng người, bản lưu còn mới: dùng lại thứ tự đáp án và câu sai đã có. */
  const old=saved&&saved.code===LV.code&&saved.pid===pid&&fresh(saved)?saved:null;
  S.qs=(old&&applyPerm(S.lesson,old.perm))||LESSONS[S.lesson].qs.map(prep);
  liveLogLoad(old);
  lsSet(LIVE_KEY,{code:LV.code,name:LV.name,pid});liveRemember({pick:old&&old.pick||null});nameSet(LV.name);
  LV.on=true;LV.fails=0;LV.prev='';liveGuard();liveWakeOn();liveApply(r.body.room);livePoll();
}
/* Đã vào phòng: thêm một mục lịch sử "chốt" (cùng địa chỉ) để nút Back hỏi "Rời phòng?" thay vì rời trang (xem js/room.js). */
function liveGuard(){
  const st=hstate();if(st.g)return;   // tải lại: mục chốt vẫn còn
  nav(here(),{state:{s:'room',g:1,gate:st.gate}});
}
function liveLogLoad(saved){
  LV.log={};
  if(saved&&Array.isArray(saved.log))saved.log.forEach(x=>{if(Array.isArray(x)&&Number.isInteger(x[0])&&S.qs[x[0]])LV.log[x[0]]={q:S.qs[x[0]],ok:!!x[1]};});
}
/* Ghi thêm vào LIVE_KEY: thứ tự đáp án, câu đã làm, đáp án đã chọn của câu hiện tại. */
function liveRemember(extra){
  const s=liveSaved();if(!s||s.code!==LV.code||!S.qs.length)return;
  lsSet(LIVE_KEY,Object.assign(s,{v:SAVE_V,at:Date.now(),perm:permOf(S.qs),
    log:Object.keys(LV.log).map(Number).map(i=>[i,LV.log[i].ok?1:0]),pick:S.pickK>=0?{qi:S.i,k:S.pickK}:null},extra||{}));
}
/* Câu trả lời máy chủ báo lại khi vào lại phòng, nếu đúng câu r.qi: đặt đáp án đã chọn từ bản lưu trên máy. */
function liveRestoreAns(r){
  const a=LV.joinAns;LV.joinAns=null;
  if(!a||a.qi!==r.qi)return null;
  const s=liveSaved(),old=LV.log[r.qi];
  S.pickK=s&&s.pick&&s.pick.qi===r.qi&&Number.isInteger(s.pick.k)?s.pick.k:-1;
  const ok=a.answered?!!(old&&old.ok):!!a.ok;
  LV.log[r.qi]={q:S.qs[r.qi],ok};
  return {qi:r.qi,ok,timedOut:false,pending:false,pts:+a.pts||0,bonus:+a.bonus||0};
}
/* Thứ tự giai đoạn của phòng; GET bị CDN giữ 1 giây có thể trả trạng thái cũ hơn, bỏ qua trạng thái lùi. */
const liveStage=r=>r.state==='lobby'?-1:r.state==='end'?1e6:r.qi*2+(r.state==='reveal'?1:0);
async function livePoll(){
  clearTimeout(LV.poll);if(!LV.on)return;
  try{
    const r=await roomApi('GET',{code:LV.code});
    if(!LV.on)return;
    if(r.ok){LV.fails=0;liveConn(false);liveApply(r.body);}
    else if(r.status===404){liveStop();lsSet(LIVE_KEY,null);liveWait('Phòng đã đóng','','Giáo viên đã đóng phòng hoặc phòng đã hết hạn.');return;}
    else liveFail();
  }catch(e){if(LV.on)liveFail();}
  if(LV.on)LV.poll=setTimeout(livePoll,pollMs());
}
/* Lỗi lẻ một lần thì thôi; từ lần thứ hai liên tiếp hiện dòng "Mất kết nối", màn hình giữ nguyên, vẫn thử lại. */
function liveKicked(){liveStop();lsSet(LIVE_KEY,null);liveWait('Bạn đã được mời ra khỏi phòng','','Giáo viên đã mời bạn ra khỏi phòng này.');}
function liveFail(){LV.fails++;if(LV.fails>=2)liveConn(true);}
function liveConn(on){const c=$('#jConn');if(c)c.classList.toggle('hide',!on);}
function liveApply(r){
  if(Array.isArray(r.kicked)&&LV.name&&r.kicked.includes(LV.name.toLowerCase())){liveKicked();return;}
  const stg=liveStage(r);if(stg<LV.seen)return;LV.seen=stg;
  if(typeof r.now==='number')LV.off=r.now-Date.now();
  LV.room=r;clearTimeout(LV.wake);
  const lobby=r.state==='lobby';
  $('#jLobby').classList.toggle('hide',!lobby);
  if(!lobby){liveWarmStop();liveRenOpen(false);}
  if(lobby){
    liveWait('Chào '+LV.name+'!','','Đã vào phòng. Chờ giáo viên bắt đầu…');
    liveChips(r);liveWarm(r.lesson);
  }else if(r.state==='question'){
    if(LV.qi===r.qi)return;   // đang làm câu này
    const wait=r.qStart-sNow();
    if(wait>0){
      const n=Math.ceil(wait/1000);
      liveWait('Câu '+(r.qi+1)+'/'+r.total,String(n),'Chuẩn bị…',true);$('#jCount').textContent='Điểm của bạn: '+LV.score;
      if(LV.cd!==n){LV.cd=n;try{if(navigator.vibrate)navigator.vibrate(30);}catch(e){}}   // rung nhẹ mỗi số (nếu có)
      LV.wake=setTimeout(()=>liveApply(LV.room),Math.min(wait,1000));
    }else liveShowQ(r);
  }else if(r.state==='reveal'){
    if(LV.revealed!==r.qi||(r.ranking&&!LV.ranked))liveReveal(r);   // phản hồi join không có bảng xếp hạng: vẽ lại khi GET có
  }else if(r.state==='end')liveEnd(r);
}
function liveShowQ(r){
  LV.cd=0;LV.qi=r.qi;LV.ans=null;S.live=true;S.i=r.qi;S.score=LV.score;
  show('quiz');showQ();
  $('#next').classList.add('hide');$('#fbR').classList.add('hide');$('#fbR').textContent='';
  const a=liveRestoreAns(r);
  if(a){   // đã trả lời câu này (trước khi tải lại hoặc ở tab khác): khoá, không gửi lần hai
    stopTimer();S.locked=true;LV.ans=a;$('#orderBtns').classList.add('hide');
    const b=$$('#body .opt')[S.pickK];if(b)b.classList.add('sel');
    liveWaitFb('Đã trả lời, chờ đáp án');
  }
}
function liveWaitFb(t){
  const fb=$('#fb');fb.className='fb wait';
  $('#fbT').textContent=t;
  $('#stk').replaceChildren();$('#fbA').textContent='';$('#fbG').classList.add('hide');$('#fbF').classList.add('hide');
  $('#fbE').textContent='Chờ giáo viên hiện đáp án…';$('#fbR').classList.add('hide');$('#fbR').textContent='';$('#next').classList.add('hide');
  fb.classList.remove('hide');
}
function liveTiming(){
  const r=LV.room;S.limit=r.limit;
  S.t0=performance.now()-Math.max(0,sNow()-r.qStart);
}
async function liveFinish(ok,timedOut){
  const q=S.qs[S.i],qi=S.i;
  $('#orderBtns').classList.add('hide');
  LV.log[qi]={q,ok:!timedOut&&ok};
  LV.ans={qi,ok:!timedOut&&ok,timedOut,pending:!timedOut,pts:0,bonus:0,got:timedOut?'':gotText(q)};
  liveWaitFb(timedOut?'Hết giờ':'Đã gửi câu trả lời');
  liveRemember();
  if(timedOut)return;
  let r;try{r=await roomApi('POST',null,{action:'answer',code:LV.code,name:LV.name,pid:LV.pid,qi,ok});}catch(e){r={ok:false,body:{}};}
  const a=LV.ans;if(!a||a.qi!==qi)return;
  a.pending=false;
  if(r.ok){a.pts=r.body.pts;a.bonus=r.body.bonus;LV.score=r.body.score;}
  else if(r.body.error==='player'){liveKicked();return;}
  else if(r.body.error!=='answered'){a.lost=true;a.ok=false;LV.log[qi].ok=false;}
  liveRemember();
  if(LV.revealed===qi)liveReveal(LV.room);
}
function liveReveal(r){
  LV.revealed=r.qi;LV.ranked=!!r.ranking;
  if(LV.qi!==r.qi){LV.qi=r.qi;S.live=true;S.i=r.qi;show('quiz');showQ();LV.ans=liveRestoreAns(r);}   // vào phòng giữa chừng hoặc tải lại
  stopTimer();S.locked=true;$('#orderBtns').classList.add('hide');
  const q=S.qs[r.qi],a=LV.ans&&LV.ans.qi===r.qi?LV.ans:null;
  if(!LV.log[r.qi]){LV.log[r.qi]={q,ok:false};liveRemember();}
  if(q.t==='mc'){const bs=$$('#body .opt');bs.forEach(b=>b.classList.toggle('sel',false));q.opts.forEach((o,j)=>{if(o.ok)bs[j].classList.add('ok');else if(j===S.pickK&&a&&!a.timedOut)bs[j].classList.add('no');});}
  const ok=!!(a&&a.ok&&!a.lost);
  const fb=$('#fb');fb.className='fb '+(ok?'ok':'no');
  $('#fbT').textContent=ok?'Đúng rồi! +'+a.pts+' điểm'+(a.bonus?' (thưởng chuỗi đúng +'+a.bonus+')':''):(!a||a.timedOut?'Không kịp trả lời':a.lost?'Câu trả lời chưa gửi được':'Chưa đúng');
  $('#stk').replaceChildren(makeSticker(ok?'ok':'no',!a||a.timedOut));
  const correct=q.t==='mc'?q.opts.find(o=>o.ok).t:q.w.join('')+'。';
  $('#fbA').textContent=ok?'':'Đáp án: '+correct;$('#fbE').textContent=q.e;
  fbExtras(q,ok,a&&!a.timedOut&&!a.lost?a.got||'':'');
  $('#sc').textContent=LV.score;
  const rk=(r.ranking||[]).findIndex(x=>x.name.toLowerCase()===LV.name.toLowerCase());
  $('#fbR').textContent=(rk>=0?'Bạn đang hạng '+(rk+1)+'/'+r.ranking.length+' · '+r.ranking[rk].score+' điểm. ':'')+'Chờ giáo viên chuyển câu…';
  $('#fbR').classList.remove('hide');$('#next').classList.add('hide');
  fb.classList.remove('hide');
}
/* Hết bài: giữ bản lưu (ended) tới khi học sinh về trang đầu, để tải lại vẫn thấy kết quả và câu sai. */
function liveEnd(r){
  if(!(r.qi>=0)){liveClosedEarly();return;}
  liveStop();LV.ended=true;liveRemember({ended:true});
  const rows=r.ranking||[],k=rows.findIndex(x=>x.name.toLowerCase()===LV.name.toLowerCase()),me=rows[k]||{score:LV.score,correct:0,time:0};
  show('result');
  $('#rCodeWrap').classList.add('hide');$('#again').classList.add('hide');$('#rPractice').classList.remove('hide');
  $('#rName').textContent=LV.name+' · '+LESSONS[S.lesson].title+' · phòng '+LV.code;
  $('#rStk').replaceChildren(makeSticker(me.correct>=S.qs.length*0.7?'ok':'no',false,(+LV.code||0)+me.score));
  $('#rScore').textContent=me.score;$('#rOk').textContent=me.correct+'/'+S.qs.length;$('#rTime').textContent=fmt(me.time);
  $('#rRank').textContent=k>=0?'#'+(k+1):'—';$('#rSave').textContent='Kết quả của cả phòng '+LV.code+'.';
  drawRows($('#rBoard'),rows,x=>x.name.toLowerCase()===LV.name.toLowerCase(),10);
  const wrong=Object.keys(LV.log).map(Number).sort((a,b)=>a-b).map(i=>LV.log[i]).filter(x=>!x.ok);
  $('#missCard').classList.toggle('hide',!wrong.length);
  const m=$('#miss');m.replaceChildren();
  wrong.forEach(x=>{const d=el('div','miss');d.append(el('div','',x.q.q),el('b','',x.q.t==='mc'?x.q.opts.find(o=>o.ok).t:x.q.w.join('')+'。'),el('div','note',x.q.e));m.append(d);});
}

/* Giáo viên đóng phòng khi chưa bắt đầu câu nào: không có kết quả để xem. */
function liveClosedEarly(){
  liveStop();LV.ended=true;const s=lsGet(LIVE_KEY);if(s&&s.code===LV.code)lsSet(LIVE_KEY,null);
  liveWait('Giáo viên đã đóng phòng','','Phòng '+LV.code+' kết thúc trước khi bắt đầu câu hỏi nào. Chờ giáo viên đưa mã phòng mới.');
  $('#jCount').textContent='';jHomeText('Về trang đầu');
}
/* Tải lại ở màn hết bài: GET đã có bảng xếp hạng (join trả 409 'ended'), câu sai lấy từ bản lưu trên máy. */
function liveEndRestore(saved,room){
  LV.name=cleanName(saved.name);LV.pid=saved.pid;S.lesson=room.lesson;S.name=LV.name;
  S.qs=applyPerm(S.lesson,saved.perm)||LESSONS[S.lesson].qs.map(prep);
  liveLogLoad(saved);liveEnd(room);
}
/* Về trang đầu từ màn hết bài: quên phòng này. */
function liveForget(){
  const s=lsGet(LIVE_KEY);if(s&&s.code===LV.code)lsSet(LIVE_KEY,null);
  LV.ended=false;
}
/* Rời phòng: giữ lại khoá người chơi (pid) để nếu vào lại đúng phòng với cùng tên thì vẫn giữ điểm;
   bỏ thứ tự câu và câu đã làm. Bản lưu của phòng khác thì để nguyên. Rồi về cổng. */
function liveLeave(){
  const s=liveSaved();liveStop();liveAskEnd();
  if(s&&s.code===LV.code)lsSet(LIVE_KEY,{code:s.code,name:s.name,pid:s.pid,left:true});
  LV.ended=false;gateHome();
}
/* Về cổng (tài liệu khác): mục ngay trước trang phòng là cổng thì lùi về đó (Back sau đó không vào lại phòng),
   không thì thay mục hiện tại bằng cổng. */
function gateHome(){
  const st=hstate();
  if(st.gate&&histGo(st.g?-2:-1))return;
  goPage(pageUrl('gate'),{replace:true});
}
/* Hỏi "Rời phòng?" (nút Rời phòng bấm lần đầu, hoặc nút Back của điện thoại). Trả true nếu đã rời. */
function askLeave(fromBack){
  const b=$('#jHome');
  if(!LV.on||b.dataset.sure||LV.ask){liveLeave();return true;}
  b.dataset.sure='1';b.textContent='Bấm lần nữa để rời phòng';
  if(fromBack||$('#join').classList.contains('hide'))$('#leaveDlg').classList.remove('hide');
  LV.ask=setTimeout(liveAskEnd,$('#leaveDlg').classList.contains('hide')?4000:12000);
  return false;
}
function liveAskEnd(){
  clearTimeout(LV.ask);LV.ask=null;$('#leaveDlg').classList.add('hide');
  const b=$('#jHome');if(b.dataset.sure){delete b.dataset.sure;b.textContent=LV.on?'Rời phòng':'Về trang đầu';}
}

/* ---------- Phòng chờ: tên các bạn, khởi động, đổi tên ---------- */
function liveChips(r){
  if(!Array.isArray(r.names))return;   // phản hồi không có danh sách: giữ danh sách đang hiện
  const me=LV.name.toLowerCase();
  let ns=r.names.map(cleanName).filter(Boolean);
  if(!ns.some(n=>n.toLowerCase()===me))ns=[LV.name,...ns.filter(n=>n.toLowerCase()!==LV.prev)];   // CDN còn giữ bản cũ
  $('#jChips').replaceChildren(...ns.map(n=>{
    const c=el('span','chip',n);
    if(n.toLowerCase()===me){c.classList.add('me');c.append(el('small','',' (bạn)'));}
    return c;
  }));
  $('#jCount').textContent=Math.max(+r.count||0,ns.length)+' bạn đã vào phòng';
}
/* Xoay vòng các mẩu kiến thức ngắn của bài (LESSONS[N].tips), đổi mỗi ~6 giây; bài không có tips thì không hiện. */
function liveWarm(L){
  const tips=(LESSONS[L]&&Array.isArray(LESSONS[L].tips)?LESSONS[L].tips:[]).filter(x=>typeof x==='string'&&x);
  $('#jWarm').classList.toggle('hide',!tips.length);
  if(!tips.length||LV.warm)return;
  let k=Math.floor(Math.random()*tips.length);
  const next=()=>{const t=$('#jTip');t.textContent=tips[k++%tips.length];t.classList.remove('tip-in');void t.offsetWidth;t.classList.add('tip-in');};
  next();LV.warm=setInterval(next,window.WARM_MS||6000);
}
function liveWarmStop(){clearInterval(LV.warm);LV.warm=null;$('#jWarm').classList.add('hide');}
function liveRenOpen(on){
  $('#jRen').classList.toggle('hide',!on);$('#jRenB').classList.toggle('hide',on);$('#jRenMsg').textContent='';
  if(on){$('#jNew').value=LV.name;$('#jNew').focus();}
}
async function liveRename(){
  const name=cleanName($('#jNew').value),msg=$('#jRenMsg');
  if(!name){msg.textContent='Nhập tên mới.';$('#jNew').focus();return;}
  if(name===LV.name){liveRenOpen(false);return;}
  $('#jRenGo').disabled=true;msg.textContent='Đang đổi tên…';
  let r;try{r=await roomApi('POST',null,{action:'rename',code:LV.code,name:LV.name,pid:LV.pid,newName:name});}catch(e){r={status:0,body:{}};}
  $('#jRenGo').disabled=false;
  if(!r.ok){
    const e=r.body.error;
    msg.textContent=e==='name-taken'?'Tên này đã có bạn khác dùng. Thêm họ hoặc lớp, ví dụ "Lan 12A".':e==='badname'?'Tên này không phù hợp. Hãy dùng tên thật của bạn.':e==='kicked'?'Tên này đã bị giáo viên mời ra, chọn tên khác.':e==='state'?'Giáo viên đã bắt đầu, không đổi tên được nữa.'
      :e==='name'?'Nhập tên mới.':r.status===404?'Phòng đã đóng.':'Không đổi được tên. Thử lại.';
    return;
  }
  LV.prev=LV.name.toLowerCase();LV.name=r.body.me.name;S.name=LV.name;nameSet(LV.name);
  const s=liveSaved();if(s&&s.code===LV.code)lsSet(LIVE_KEY,Object.assign(s,{name:LV.name}));   // tải lại thì vào bằng tên mới
  liveRenOpen(false);if(LV.on&&r.body.room)liveApply(r.body.room);
}

/* ---------- Giữ màn hình sáng khi đang trong phòng (Screen Wake Lock; không hỗ trợ hoặc bị từ chối thì thôi) ---------- */
function liveWakeOn(){
  if(!LV.on||LV.lock||document.hidden)return;
  try{
    const wl=navigator.wakeLock;if(!wl||typeof wl.request!=='function')return;
    Promise.resolve(wl.request('screen')).then(x=>{
      if(!x)return;
      if(!LV.on){try{x.release();}catch(e){}return;}
      LV.lock=x;try{x.addEventListener('release',()=>{if(LV.lock===x)LV.lock=null;});}catch(e){}
    }).catch(()=>{});
  }catch(e){}
}
function liveWakeOff(){const x=LV.lock;LV.lock=null;if(x)try{Promise.resolve(x.release()).catch(()=>{});}catch(e){}}
/* Tab ẩn thì trình duyệt tự nhả; hiện lại thì xin lại. */
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&LV.on){LV.lock=null;liveWakeOn();}});

/* ---------- Sau khi phòng kết thúc: "Ôn lại bài này ở nhà" ---------- */
/* Bài đang mở cho ôn tập thì vào thẳng bài đó (bắt đầu mới, START_KEY), không thì về danh sách ôn tập. */
async function livePractice(){
  const L=S.lesson,name=LV.name;let open=true;
  try{
    const r=await fetch(API+'practice',{cache:'no-store'});let j=null;try{j=await r.json();}catch(e){}
    if(r.ok&&j&&j.ok===true&&Array.isArray(j.open))open=j.open.map(Number).includes(L)&&!(j.live||[]).map(Number).includes(L);
    else if(r.status>=500)open=false;
  }catch(e){}   // không có máy chủ: không khoá gì
  liveForget();liveStop();
  if(open)ssSet(START_KEY,{v:SAVE_V,at:Date.now(),lesson:L,name});
  goPage(pageUrl('ontap',open?'#/bai/'+L:''));
}
