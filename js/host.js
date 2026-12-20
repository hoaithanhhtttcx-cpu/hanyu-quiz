"use strict";
/* Trang giáo viên: phòng thi trực tiếp (mở phòng, danh sách phòng đang mở, điều khiển từng câu).
   Mọi lệnh đi qua /api/admin bằng phiên đăng nhập (adminApi trong js/giaovien.js); phòng gắn với tài khoản đã mở,
   nên giáo viên đăng nhập ở máy nào cũng điều khiển tiếp được.
   Địa chỉ "#/phong/1234" khi đang điều khiển: tải lại trang thì vào thẳng màn điều khiển (restore). */
const HV={code:null,room:null,poll:null,tick:null,busy:false,on:false,off:0,restore:false};
const hNow=()=>Date.now()+HV.off;
const pollMs=()=>window.LIVE_POLL||1500;
const ROOM_STATE={lobby:'Đang chờ',question:'Đang làm câu',reveal:'Đang hiện đáp án câu'};

function roomCardInit(){
  const sel=$('#rlesson');
  if(!sel.options.length)Object.keys(LESSONS).map(Number).sort((a,b)=>a-b).forEach(L=>{const o=el('option','',LESSONS[L].title);o.value=L;sel.append(o);});
}
async function hostCreate(){
  const L=+$('#rlesson').value,msg=$('#roomMsg');
  const limits=LESSONS[L].qs.map(q=>q.lim||LIM[q.t]);
  $('#mkroom').disabled=true;msg.textContent='Đang mở phòng…';
  const r=await adminApi('POST',null,{action:'createRoom',lesson:L,limits});
  $('#mkroom').disabled=false;
  if(!r.ok){msg.textContent=r.status===401?'':r.status===0?'Không kết nối được máy chủ.':'Không mở được phòng (mã '+r.status+').';return;}
  msg.textContent='';$('#roomList').replaceChildren();
  hostOpen(r.body.code,r.body.room,{how:'push'});
  const closed=r.body.closed||[];
  if(closed.length)$('#hMsg').textContent='Đã đóng phòng cũ: '+closed.join(', ')+'.';
}
/* Danh sách phòng đang mở của mình (quản trị thấy mọi phòng): Điều khiển hoặc Đóng (bấm hai lần). */
async function roomList(){
  const msg=$('#roomMsg'),box=$('#roomList');
  const r=await adminApi('GET',{a:'rooms'});
  if(!r.ok){if(r.status!==401)msg.textContent='Không tải được danh sách phòng (mã '+r.status+').';return;}
  box.replaceChildren(...r.body.rooms.map(x=>{
    const d=el('div','grow'),t=el('div'),L=LESSONS[x.lesson];
    const st=ROOM_STATE[x.state]||x.state,q=x.state==='lobby'?'':' '+(x.qi+1)+'/'+x.total;
    const who=x.owner&&ME.user&&x.owner!==ME.user.name?' · của '+x.owner:(!x.owner?' · phòng cũ (không có chủ)':'');
    t.append(el('b','','Phòng '+x.code),el('div','note',(L?L.title:'Bài '+x.lesson)+' · '+st+q+' · '+x.count+' bạn'+who));
    const go=el('button','btn small ghost','Điều khiển');go.dataset.host=x.code;go.onclick=()=>hostOpen(x.code,null,{how:'push'});
    const c=el('button','btn small ghost','Đóng');c.dataset.close=x.code;
    c.onclick=async()=>{
      if(!c.dataset.sure){c.dataset.sure='1';c.textContent='Bấm lần nữa';setTimeout(()=>{if(c.isConnected){c.removeAttribute('data-sure');c.textContent='Đóng';}},4000);return;}
      c.disabled=true;
      const q2=await adminApi('POST',null,{action:'closeRoom',code:x.code});
      if(!q2.ok&&q2.status!==404){c.disabled=false;if(q2.status!==401)msg.textContent='Không đóng được phòng (mã '+q2.status+').';return;}
      await roomList();msg.textContent='Đã đóng phòng '+x.code+'.';gateLoadT();
    };
    d.append(t,go,c);return d;
  }));
  if(!r.body.rooms.length)box.append(el('p','note','Không có phòng nào đang mở.'));
}
/* o.how: 'push' (từ danh sách: thêm mục '#/phong/mã'), 'replace', hoặc không đổi địa chỉ; o.restore: vào lại sau khi tải lại/Forward. */
function hostOpen(code,room,o){
  o=o||{};
  if(o.how){const u=location.pathname+location.search+'#/phong/'+code;nav(u,o.how==='push'?{state:{s:'host',back:1}}:{replace:true,state:{s:'host',back:hstate().back}});}
  HV.code=code;HV.room=room||null;HV.on=true;HV.busy=false;HV.restore=!!o.restore;
  show('host');$('#hMsg').textContent='';
  const url=pageUrl('room',code);   // <origin>/p/1234 (mở file: p/index.html?room=1234)
  $('#hCode').textContent=code;$('#hCodeSmall').textContent='Phòng '+code;$('#hLink').textContent=url;
  const box=$('#hQr');box.replaceChildren();
  if(window.QRCode){try{new QRCode(box,{text:url,width:240,height:240,correctLevel:QRCode.CorrectLevel.M});}catch(e){}}
  if(HV.room){HV.off=HV.room.now-Date.now();hostRender();}
  clearInterval(HV.tick);HV.tick=setInterval(hostTick,250);
  hostPoll();
}
function hostStop(){HV.on=false;clearTimeout(HV.poll);clearInterval(HV.tick);}
/* Về trang giáo viên (danh sách phòng), phòng vẫn chạy. fromPop: đã ở mục lịch sử của danh sách (nút Back). */
function hostLeave(msg,fromPop){
  hostStop();
  if(!fromPop){
    const st=hstate();
    if(!(st.s==='host'&&st.back&&!msg&&histGo(-1)))nav(location.pathname+location.search,{replace:true,state:{s:'list'}});
  }
  show('teacher');roomList();gateLoadT();refreshBoards();
  $('#roomMsg').textContent=msg||'';
}
async function hostPoll(){
  clearTimeout(HV.poll);if(!HV.on)return;
  const r=await adminApi('GET',{a:'room',code:HV.code});
  if(!HV.on)return;
  if(r.ok&&HV.restore&&r.body.room.state==='end'){hostLeave('Phòng '+HV.code+' đã kết thúc.');return;}   // tải lại khi phòng đã kết thúc
  if(r.ok){HV.restore=false;HV.off=r.body.room.now-Date.now();HV.room=r.body.room;hostRender();hostAuto();$('#hMsg').textContent=/Mất kết nối/.test($('#hMsg').textContent)?'':$('#hMsg').textContent;}
  else if(HV.restore&&(r.status===404||r.status===403)){hostLeave(r.status===404?'Phòng '+HV.code+' không còn (đã đóng hoặc hết hạn).':'Phòng này không phải của bạn.');return;}
  else if(r.status===404||r.status===403){hostStop();$('#hMsg').textContent=r.status===404?'Phòng đã hết hạn. Hãy mở phòng mới.':'Phòng này không phải của bạn.';return;}
  else if(r.status===401)return;   // phiên hết hạn: adminApi đã đưa về màn hình đăng nhập
  else $('#hMsg').textContent='Mất kết nối máy chủ, đang thử lại…';
  if(HV.on)HV.poll=setTimeout(hostPoll,pollMs());
}
/* Tự hiện đáp án khi hết giờ hoặc khi mọi bạn đã trả lời. */
function hostAuto(){
  const r=HV.room;if(!r||r.state!=='question'||HV.busy)return;
  if(hNow()>r.qEnd+300||(r.players.length&&r.answered>=r.players.length&&hNow()>=r.qStart))hostAct('reveal');
}
/* Mời một bạn ra khỏi phòng: bấm ✕ hai lần (lần đầu hỏi lại) để tránh bấm nhầm. */
async function hostKick(name,x){
  if(!x.dataset.sure){x.dataset.sure='1';x.textContent='Mời ra?';x.classList.add('sure');setTimeout(()=>{if(x.isConnected){delete x.dataset.sure;x.textContent='✕';x.classList.remove('sure');}},3000);return;}
  x.disabled=true;
  const r=await adminApi('POST',null,{action:'kick',code:HV.code,name});
  if(r.ok){HV.room=r.body.room;hostRender();$('#hMsg').textContent='Đã mời '+name+' ra khỏi phòng.';}
  else{x.disabled=false;$('#hMsg').textContent=r.status===0?'Mất kết nối máy chủ.':'Không mời ra được (mã '+r.status+').';}
}
async function hostAct(action){
  if(HV.busy||!HV.room)return;HV.busy=true;
  const r=await adminApi('POST',null,{action,code:HV.code,qi:HV.room.qi});
  if(r.ok){HV.room=r.body.room;hostRender();$('#hMsg').textContent='';}
  else if(r.status===0)$('#hMsg').textContent='Mất kết nối máy chủ.';
  else if(r.status!==409&&r.status!==401)$('#hMsg').textContent='Không thực hiện được (mã '+r.status+').';
  HV.busy=false;if(r.status!==401)hostPoll();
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
    const box=$('#hNames');box.replaceChildren(...r.players.map(p=>{
      const c=el('span','chip',p.name),x=el('button','kick','✕');
      x.type='button';x.title='Mời '+p.name+' ra khỏi phòng';x.setAttribute('aria-label',x.title);
      x.onclick=()=>hostKick(p.name,x);c.append(x);return c;}));
    $('#hStart').disabled=!r.players.length;
    return;
  }
  if(r.state==='end'){
    $('#hEnd').classList.remove('hide');
    drawRows($('#hBoard'),r.players,null,50);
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
  if(rev){$('#hAnsT').textContent='Đáp án: '+(q.t==='mc'?q.o[q.a]:q.w.join('')+'。');$('#hAnsE').textContent=q.e;formulaHost(r.lesson,q);$('#hTime').textContent='';}
  $('#hAnswered').textContent=r.answered+'/'+r.players.length+' bạn đã trả lời';
  $('#hReveal').classList.toggle('hide',rev);
  $('#hNext').classList.toggle('hide',!rev);$('#hNext').textContent=r.qi+1<r.total?'Câu tiếp':'Xem kết quả cuối';
  $('#hTopCard').classList.toggle('hide',!rev);
  if(rev)drawRows($('#hTop'),r.players,null,5);
  hostTick();
}
/* Khung "Ghi nhớ" trên màn chiếu khi hiện đáp án (công thức trong forms của bài, xem js/data/helpers.js F()). */
function formulaHost(lesson,q){const L=LESSONS[lesson],t=L&&L.forms&&q.f?L.forms[q.f]:'',b=$('#hF');b.classList.toggle('hide',!t);b.querySelector('span').textContent=t||'';}
