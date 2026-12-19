"use strict";
/* Phòng thi trực tiếp (giống Kahoot), cần API /api/room trên Vercel.
   Học sinh: quét QR (?room=1234) hoặc nhập mã -> nhập tên -> chờ -> làm từng câu cùng cả lớp.
   Giáo viên: chọn bài, mở phòng, chiếu QR, bấm Bắt đầu, Hiện đáp án, Câu tiếp.
   Máy học sinh hỏi trạng thái phòng mỗi ~1,5 giây; mỗi câu có 3 giây chuẩn bị để cả lớp bắt đầu cùng lúc. */
const LIVE_KEY='quiz_live_v1',HOST_KEY='quiz_host_v1';
const pollMs=()=>window.LIVE_POLL||1500;
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch(e){return null;}};
const lsSet=(k,v)=>{try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));}catch(e){}};
const rid=()=>'p'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
async function roomApi(method,params,body,headers){
  const url='api/room'+(params?'?'+new URLSearchParams(params):'');
  const o={method,headers:Object.assign({},headers||{})};
  if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body);}
  const r=await fetch(url,o);let j=null;try{j=await r.json();}catch(e){}
  return {status:r.status,ok:r.ok&&!!j&&j.ok===true,body:j||{}};
}

/* ================= Học sinh ================= */
const LV={code:null,name:'',pid:'',room:null,off:0,poll:null,wake:null,qi:-1,revealed:-1,ans:null,score:0,log:{},on:false};
const sNow=()=>Date.now()+LV.off;
function liveStop(){LV.on=false;clearTimeout(LV.poll);clearTimeout(LV.wake);S.live=false;stopTimer();}
function jHomeText(t){const b=$('#jHome');if(!b.dataset.sure)b.textContent=t;}
function liveWait(title,big,status){
  jHomeText(LV.on?'Rời phòng':'Về trang đầu');
  show('join');$('#jForm').classList.add('hide');$('#jWait').classList.remove('hide');
  $('#jHello').textContent=title;$('#jBig').textContent=big||'';$('#jStatus').textContent=status||'';
}
async function liveOpen(code){
  code=String(code||'').trim();
  liveStop();LV.code=code;LV.room=null;
  delete $('#jHome').dataset.sure;jHomeText('Nhầm phòng? Về trang đầu');
  show('join');$('#jCode').textContent=code;$('#jLesson').textContent='';$('#jMsg').textContent='';
  $('#jForm').classList.remove('hide');$('#jWait').classList.add('hide');$('#jGo').disabled=true;
  if(!/^\d{4}$/.test(code)){$('#jMsg').textContent='Mã phòng gồm 4 chữ số.';return;}
  let r;try{r=await roomApi('GET',{code});}catch(e){r={status:0};}
  if(!r.ok){$('#jMsg').textContent=r.status===404?'Không tìm thấy phòng '+code+'. Kiểm tra lại mã, hoặc phòng đã đóng.':'Không kết nối được máy chủ. Thử lại sau giây lát.';return;}
  if(!LESSONS[r.body.lesson]){$('#jMsg').textContent='Trang này chưa có bài '+r.body.lesson+'. Hãy tải lại trang.';return;}
  LV.room=r.body;$('#jLesson').textContent=LESSONS[r.body.lesson].title;
  if(r.body.state==='end'){$('#jMsg').textContent='Phòng này đã kết thúc.';return;}
  $('#jGo').disabled=false;
  const saved=lsGet(LIVE_KEY);
  if(saved&&saved.code===code&&saved.name){$('#jName').value=saved.name;if(!saved.left)liveJoin();}   // left: bạn đã bấm Rời phòng, không tự vào lại
  else $('#jName').focus();
}
async function liveJoin(){
  const name=cleanName($('#jName').value);
  if(!name){$('#jName').focus();return;}
  const saved=lsGet(LIVE_KEY);
  const pid=saved&&saved.code===LV.code&&saved.name&&saved.name.toLowerCase()===name.toLowerCase()?saved.pid:rid();
  $('#jGo').disabled=true;$('#jMsg').textContent='Đang vào phòng…';
  let r;try{r=await roomApi('POST',null,{action:'join',code:LV.code,name,pid});}catch(e){r={status:0,body:{}};}
  $('#jGo').disabled=false;
  if(!r.ok){
    const e=r.body.error;
    $('#jMsg').textContent=e==='name-taken'?'Tên này đã có bạn khác dùng. Thêm họ hoặc lớp, ví dụ "Lan 12A".':e==='ended'?'Phòng này đã kết thúc.':e==='full'?'Phòng đã đủ người.':r.status===404?'Phòng đã đóng.':'Không vào được phòng. Thử lại.';
    return;
  }
  lsSet(LIVE_KEY,{code:LV.code,name,pid});
  LV.name=r.body.me.name;LV.pid=pid;LV.score=r.body.me.score||0;LV.qi=-1;LV.revealed=-1;LV.ans=null;LV.log={};
  S.lesson=r.body.room.lesson;S.name=LV.name;S.qs=LESSONS[S.lesson].qs.map(prep);S.score=LV.score;
  LV.on=true;liveApply(r.body.room);livePoll();
}
async function livePoll(){
  clearTimeout(LV.poll);if(!LV.on)return;
  try{
    const r=await roomApi('GET',{code:LV.code});
    if(!LV.on)return;
    if(r.ok)liveApply(r.body);
    else if(r.status===404){liveStop();lsSet(LIVE_KEY,null);liveWait('Phòng đã đóng','','Giáo viên đã đóng phòng hoặc phòng đã hết hạn.');return;}
  }catch(e){}
  if(LV.on)LV.poll=setTimeout(livePoll,pollMs());
}
function liveApply(r){
  if(typeof r.now==='number')LV.off=r.now-Date.now();
  LV.room=r;clearTimeout(LV.wake);
  if(r.state==='lobby'){
    liveWait('Chào '+LV.name+'!','','Đã vào phòng. Chờ giáo viên bắt đầu…');
    if(r.count)$('#jCount').textContent=r.count+' bạn đã vào phòng';
  }else if(r.state==='question'){
    if(LV.qi===r.qi)return;   // đang làm câu này
    const wait=r.qStart-sNow();
    if(wait>0){
      liveWait('Câu '+(r.qi+1)+'/'+r.total,String(Math.ceil(wait/1000)),'Chuẩn bị…');$('#jCount').textContent='Điểm của bạn: '+LV.score;
      LV.wake=setTimeout(()=>liveApply(LV.room),Math.min(wait,1000));
    }else liveShowQ(r);
  }else if(r.state==='reveal'){
    if(LV.revealed!==r.qi)liveReveal(r);
  }else if(r.state==='end')liveEnd(r);
}
function liveShowQ(r){
  LV.qi=r.qi;LV.ans=null;S.live=true;S.i=r.qi;S.score=LV.score;S.pickK=-1;
  show('quiz');showQ();
  $('#next').classList.add('hide');$('#fbR').classList.add('hide');$('#fbR').textContent='';
}
function liveTiming(){
  const r=LV.room;S.limit=r.limit;
  S.t0=performance.now()-Math.max(0,sNow()-r.qStart);
}
async function liveFinish(ok,timedOut){
  const q=S.qs[S.i],qi=S.i;
  $('#orderBtns').classList.add('hide');
  LV.log[qi]={q,ok:!timedOut&&ok};
  LV.ans={qi,ok:!timedOut&&ok,timedOut,pending:!timedOut,pts:0,bonus:0};
  const fb=$('#fb');fb.className='fb wait';
  $('#fbT').textContent=timedOut?'Hết giờ':'Đã gửi câu trả lời';
  $('#stk').replaceChildren();$('#fbA').textContent='';
  $('#fbE').textContent='Chờ giáo viên hiện đáp án…';$('#fbR').classList.add('hide');$('#fbR').textContent='';$('#next').classList.add('hide');
  fb.classList.remove('hide');
  if(timedOut)return;
  let r;try{r=await roomApi('POST',null,{action:'answer',code:LV.code,name:LV.name,pid:LV.pid,qi,ok});}catch(e){r={ok:false,body:{}};}
  const a=LV.ans;if(!a||a.qi!==qi)return;
  a.pending=false;
  if(r.ok){a.pts=r.body.pts;a.bonus=r.body.bonus;LV.score=r.body.score;}
  else if(r.body.error!=='answered'){a.lost=true;a.ok=false;LV.log[qi].ok=false;}
  if(LV.revealed===qi)liveReveal(LV.room);
}
function liveReveal(r){
  LV.revealed=r.qi;
  if(LV.qi!==r.qi){LV.qi=r.qi;LV.ans=null;S.live=true;S.i=r.qi;show('quiz');showQ();}   // vào phòng giữa chừng
  stopTimer();S.locked=true;$('#orderBtns').classList.add('hide');
  const q=S.qs[r.qi],a=LV.ans&&LV.ans.qi===r.qi?LV.ans:null;
  if(!LV.log[r.qi])LV.log[r.qi]={q,ok:false};
  if(q.t==='mc'){const bs=$$('#body .opt');bs.forEach(b=>b.classList.toggle('sel',false));q.opts.forEach((o,j)=>{if(o.ok)bs[j].classList.add('ok');else if(j===S.pickK&&a&&!a.timedOut)bs[j].classList.add('no');});}
  const ok=!!(a&&a.ok&&!a.lost);
  const fb=$('#fb');fb.className='fb '+(ok?'ok':'no');
  $('#fbT').textContent=ok?'Đúng rồi! +'+a.pts+' điểm'+(a.bonus?' (thưởng chuỗi đúng +'+a.bonus+')':''):(!a||a.timedOut?'Không kịp trả lời':a.lost?'Câu trả lời chưa gửi được':'Chưa đúng');
  $('#stk').replaceChildren(makeSticker(ok?'ok':'no',!a||a.timedOut));
  const correct=q.t==='mc'?q.opts.find(o=>o.ok).t:q.w.join('')+'。';
  $('#fbA').textContent=ok?'':'Đáp án: '+correct;$('#fbE').textContent=q.e;
  $('#sc').textContent=LV.score;
  const rk=(r.ranking||[]).findIndex(x=>x.name.toLowerCase()===LV.name.toLowerCase());
  $('#fbR').textContent=(rk>=0?'Bạn đang hạng '+(rk+1)+'/'+r.ranking.length+' · '+r.ranking[rk].score+' điểm. ':'')+'Chờ giáo viên chuyển câu…';
  $('#fbR').classList.remove('hide');$('#next').classList.add('hide');
  fb.classList.remove('hide');
}
function liveEnd(r){
  liveStop();lsSet(LIVE_KEY,null);
  const rows=r.ranking||[],k=rows.findIndex(x=>x.name.toLowerCase()===LV.name.toLowerCase()),me=rows[k]||{score:LV.score,correct:0,time:0};
  show('result');
  $('#rCodeWrap').classList.add('hide');$('#again').classList.add('hide');
  $('#rName').textContent=LV.name+' · '+LESSONS[S.lesson].title+' · phòng '+LV.code;
  $('#rStk').replaceChildren(makeSticker(me.correct>=S.qs.length*0.7?'ok':'no',false));
  $('#rScore').textContent=me.score;$('#rOk').textContent=me.correct+'/'+S.qs.length;$('#rTime').textContent=fmt(me.time);
  $('#rRank').textContent=k>=0?'#'+(k+1):'—';$('#rSave').textContent='Kết quả của cả phòng '+LV.code+'.';
  drawRows($('#rBoard'),rows,x=>x.name.toLowerCase()===LV.name.toLowerCase(),10);
  const wrong=Object.keys(LV.log).map(Number).sort((a,b)=>a-b).map(i=>LV.log[i]).filter(x=>!x.ok);
  $('#missCard').classList.toggle('hide',!wrong.length);
  const m=$('#miss');m.replaceChildren();
  wrong.forEach(x=>{const d=el('div','miss');d.append(el('div','',x.q.q),el('b','',x.q.t==='mc'?x.q.opts.find(o=>o.ok).t:x.q.w.join('')+'。'),el('div','note',x.q.e));m.append(d);});
}

/* Rời phòng: giữ lại khoá người chơi (pid) để nếu vào lại đúng phòng với cùng tên thì vẫn giữ điểm. */
function liveLeave(){
  const s=lsGet(LIVE_KEY);liveStop();
  lsSet(LIVE_KEY,s&&s.code?Object.assign({},s,{left:true}):null);
  try{if(/[?&]room=/.test(location.search))history.replaceState(null,'',location.pathname+location.hash);}catch(e){}
  show('home');gateRender();
}

/* ================= Giáo viên ================= */
const HV={code:null,key:'',room:null,poll:null,tick:null,busy:false,on:false,off:0};
const hNow=()=>Date.now()+HV.off;
function roomCardInit(){
  const sel=$('#rlesson');
  if(!sel.options.length)Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).forEach(L=>{const o=el('option','',LESSONS[L].title);o.value=L;sel.append(o);});
  const api=boardMode==='api';
  $('#mkroom').disabled=!api;$('#listrooms').classList.toggle('hide',!api);
  $('#roomMsg').textContent=api?'':'Phòng thi cần bản đã đưa lên Vercel (có Upstash). Bản đang mở chưa kết nối được máy chủ.';
  const saved=lsGet(HOST_KEY);
  $('#resumeroom').classList.toggle('hide',!(api&&saved&&saved.code));
  if(saved&&saved.code)$('#resumeroom').textContent='Quay lại phòng đang mở ('+saved.code+')';
}
async function hostCreate(){
  const token=$('#rtoken').value.trim(),L=+$('#rlesson').value,msg=$('#roomMsg');
  if(!token){msg.textContent='Nhập mật khẩu giáo viên trước.';$('#rtoken').focus();return;}
  const limits=LESSONS[L].qs.map(q=>q.lim||LIM[q.t]);
  $('#mkroom').disabled=true;msg.textContent='Đang mở phòng…';
  let r;try{r=await roomApi('POST',null,{action:'create',lesson:L,limits},{'x-admin-token':token});}catch(e){r={status:0,body:{}};}
  $('#mkroom').disabled=false;
  if(!r.ok){msg.textContent=r.status===401?'Mật khẩu chưa đúng.':r.status===403?'Máy chủ chưa đặt ADMIN_TOKEN.':'Không mở được phòng (mã '+r.status+').';return;}
  msg.textContent='';$('#roomList').replaceChildren();lsSet(HOST_KEY,{code:r.body.code,key:r.body.hostKey});
  hostOpen(r.body.code,r.body.hostKey);
  const closed=r.body.closed||[];
  if(closed.length)$('#hMsg').textContent='Đã đóng phòng cũ: '+closed.join(', ')+'.';
}
/* Danh sách các phòng đang mở (cần mật khẩu giáo viên): quay lại phòng mở từ máy này, hoặc đóng phòng. */
const ROOM_STATE={lobby:'Đang chờ',question:'Đang làm câu',reveal:'Đang hiện đáp án câu'};
async function roomList(){
  const token=$('#rtoken').value.trim(),msg=$('#roomMsg'),box=$('#roomList');
  if(!token){msg.textContent='Nhập mật khẩu giáo viên trước.';$('#rtoken').focus();return;}
  msg.textContent='Đang tải…';
  let r;try{r=await roomApi('GET',{list:'1'},null,{'x-admin-token':token});}catch(e){r={status:0,body:{}};}
  if(!r.ok){msg.textContent=r.status===401?'Mật khẩu chưa đúng.':'Không tải được danh sách phòng (mã '+r.status+').';return;}
  const saved=lsGet(HOST_KEY);
  if(saved&&saved.code&&!r.body.rooms.some(x=>x.code===saved.code)){lsSet(HOST_KEY,null);roomCardInit();}
  msg.textContent=r.body.rooms.length?'':'Không có phòng nào đang mở.';
  box.replaceChildren(...r.body.rooms.map(x=>{
    const d=el('div','grow'),t=el('div'),L=LESSONS[x.lesson];
    const st=ROOM_STATE[x.state]||x.state,q=x.state==='lobby'?'':' '+(x.qi+1)+'/'+x.total;
    t.append(el('b','','Phòng '+x.code),el('div','note',(L?L.title:'Bài '+x.lesson)+' · '+st+q+' · '+x.count+' bạn'));
    d.append(t);
    if(saved&&saved.code===x.code){const b=el('button','btn small ghost','Quay lại');b.onclick=()=>hostOpen(saved.code,saved.key);d.append(b);}
    const c=el('button','btn small ghost','Đóng');c.dataset.close=x.code;
    c.onclick=async()=>{
      if(!c.dataset.sure){c.dataset.sure='1';c.textContent='Bấm lần nữa';setTimeout(()=>{if(c.isConnected){c.removeAttribute('data-sure');c.textContent='Đóng';}},4000);return;}
      c.disabled=true;
      let q2;try{q2=await roomApi('POST',null,{action:'close',code:x.code},{'x-admin-token':token});}catch(e){q2={status:0};}
      if(!q2.ok&&q2.status!==404){c.disabled=false;msg.textContent='Không đóng được phòng (mã '+q2.status+').';return;}
      await roomList();
      if(!/chưa đúng|Không tải/.test(msg.textContent))msg.textContent=('Đã đóng phòng '+x.code+'. '+msg.textContent).trim();
      gateLoad();
    };
    d.append(c);return d;
  }));
}
function hostOpen(code,key){
  HV.code=code;HV.key=key;HV.room=null;HV.on=true;HV.busy=false;
  show('host');$('#hMsg').textContent='';
  const url=location.href.split(/[?#]/)[0]+'?room='+code;
  $('#hCode').textContent=code;$('#hCodeSmall').textContent='Phòng '+code;$('#hLink').textContent=url;
  const box=$('#hQr');box.replaceChildren();
  if(window.QRCode){try{new QRCode(box,{text:url,width:240,height:240,correctLevel:QRCode.CorrectLevel.M});}catch(e){}}
  clearInterval(HV.tick);HV.tick=setInterval(hostTick,250);
  hostPoll();
}
function hostStop(){HV.on=false;clearTimeout(HV.poll);clearInterval(HV.tick);}
async function hostPoll(){
  clearTimeout(HV.poll);if(!HV.on)return;
  try{
    const r=await roomApi('GET',{code:HV.code,host:'1'},null,{'x-host-key':HV.key});
    if(!HV.on)return;
    if(r.ok){HV.off=r.body.now-Date.now();HV.room=r.body;hostRender();hostAuto();}
    else if(r.status===404||r.status===401){hostStop();lsSet(HOST_KEY,null);$('#hMsg').textContent='Phòng đã hết hạn hoặc không còn quyền điều khiển. Hãy mở phòng mới.';return;}
  }catch(e){$('#hMsg').textContent='Mất kết nối máy chủ, đang thử lại…';}
  if(HV.on)HV.poll=setTimeout(hostPoll,pollMs());
}
/* Tự hiện đáp án khi hết giờ hoặc khi mọi bạn đã trả lời. */
function hostAuto(){
  const r=HV.room;if(!r||r.state!=='question'||HV.busy)return;
  if(hNow()>r.qEnd+300||(r.players.length&&r.answered>=r.players.length&&hNow()>=r.qStart))hostAct('reveal');
}
async function hostAct(action){
  if(HV.busy||!HV.room)return;HV.busy=true;
  try{
    const r=await roomApi('POST',null,{action,code:HV.code,qi:HV.room.qi},{'x-host-key':HV.key});
    if(r.ok){HV.room=Object.assign({},HV.room,r.body.room);hostRender();$('#hMsg').textContent='';}
    else if(r.status!==409)$('#hMsg').textContent='Không thực hiện được (mã '+r.status+').';
  }catch(e){$('#hMsg').textContent='Mất kết nối máy chủ.';}
  HV.busy=false;hostPoll();
}
function hostTick(){
  const r=HV.room;if(!r||r.state!=='question')return;
  const t=$('#hTime'),now=hNow();
  if(now<r.qStart)t.textContent='Chuẩn bị '+Math.ceil((r.qStart-now)/1000);
  else{t.textContent=Math.max(0,Math.ceil((r.qEnd-now)/1000))+'s';if(now>r.qEnd+300)hostAuto();}
}
function hostRender(){
  const r=HV.room;if(!r)return;
  const lesson=LESSONS[r.lesson];
  $('#hTitle').textContent=lesson?lesson.title:'Bài '+r.lesson;
  ['hLobby','hQ','hEnd'].forEach(id=>$('#'+id).classList.add('hide'));
  $('#hEndBtn').classList.toggle('hide',r.state==='end');
  if(r.state==='lobby'){
    $('#hLobby').classList.remove('hide');
    $('#hCount').textContent=r.players.length;
    const box=$('#hNames');box.replaceChildren(...r.players.map(p=>el('span','chip',p.name)));
    $('#hStart').disabled=!r.players.length;
    return;
  }
  if(r.state==='end'){
    $('#hEnd').classList.remove('hide');
    drawRows($('#hBoard'),r.players,null,50);
    lsSet(HOST_KEY,null);
    return;
  }
  const q=lesson.qs[r.qi];
  $('#hQ').classList.remove('hide');
  $('#hQno').textContent='Câu '+(r.qi+1)+'/'+r.total;
  $('#hKind').textContent=q.k||(q.t==='mc'?'Trắc nghiệm':'Sắp xếp câu');
  $('#hPrompt').textContent=q.q;
  $('#hSent').classList.toggle('hide',!q.s);$('#hSent').textContent=q.s||'';
  const rev=r.state==='reveal';
  const opts=$('#hOpts');opts.replaceChildren();
  if(q.t==='mc')q.o.forEach((t,j)=>opts.append(el('div','opt hopt'+(rev&&j===q.a?' ok':''),t)));
  else{const pool=el('div','pool');q.w.slice().sort().forEach(t=>pool.append(el('span','tile',t)));opts.append(pool);}
  $('#hAns').classList.toggle('hide',!rev);
  if(rev){$('#hAnsT').textContent='Đáp án: '+(q.t==='mc'?q.o[q.a]:q.w.join('')+'。');$('#hAnsE').textContent=q.e;$('#hTime').textContent='';}
  $('#hAnswered').textContent=r.answered+'/'+r.players.length+' bạn đã trả lời';
  $('#hReveal').classList.toggle('hide',rev);
  $('#hNext').classList.toggle('hide',!rev);$('#hNext').textContent=r.qi+1<r.total?'Câu tiếp':'Xem kết quả cuối';
  $('#hTopCard').classList.toggle('hide',!rev);
  if(rev)drawRows($('#hTop'),r.players,null,5);
  hostTick();
}
