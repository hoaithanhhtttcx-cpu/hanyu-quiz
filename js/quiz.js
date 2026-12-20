"use strict";
/* Luồng làm bài: trạng thái, bốc câu, đồng hồ, chấm điểm, thưởng tốc độ và chuỗi đúng. */
const S={live:false,lesson:16,mode:'full',idx:null,name:'',qs:[],i:0,score:0,correct:0,totalMs:0,log:[],streak:0,bestStreak:0,locked:false,picked:[],limit:20,t0:0,qAt:0,done:null,pickK:-1,timer:null};
/* j: chỉ số gốc của đáp án/mảnh ghép, để lưu thứ tự đã xáo (js/router.js permOf/applyPerm). */
function prep(q){
  if(q.t==='mc')return{...q,opts:shuffle(q.o.map((t,i)=>({t,ok:i===q.a,j:i})))};
  const tiles=q.w.map((t,j)=>({t,j}));let s,n=0;
  do{s=shuffle(tiles);n++;}while(s.map(x=>x.t).join('')===q.w.join('')&&n<20);
  return{...q,tiles:s};
}
/* mode: 'full' cả bài (nộp bảng xếp hạng) | 'wrong' chỉ ôn các câu sai lần trước (S.idx: chỉ số gốc, không nộp). */
function startQuiz(mode){
  mode=mode==='wrong'||mode==='full'?mode:S.mode||'full';
  if(gateState(S.lesson)!=='open'){gateRetry(mode);return;}   // bài đang khoá (xem js/practice.js)
  const name=cleanName($('#name').value);
  if(!name){$('#name').focus();const m=$('#startMsg');if(m)m.textContent='Nhập tên của bạn trước khi bắt đầu.';return;}
  const all=LESSONS[S.lesson].qs,idx=mode==='wrong'?wrongGet()[S.lesson]:null;
  S.mode=idx?'wrong':'full';S.idx=idx||null;
  S.name=name;nameSet(name);S.qs=(idx?idx.map(i=>all[i]):all).map(prep);
  S.i=0;S.score=0;S.correct=0;S.totalMs=0;S.log=[];S.streak=0;S.bestStreak=0;S.done=null;S.live=false;
  show('quiz');showQ();draftSave();
  /* Từ kết quả/bài đang làm (Làm lại) thì thay mục lịch sử, từ danh sách thì thêm mục: Back luôn về danh sách. */
  const st=hstate(),u='#/bai/'+S.lesson;
  if(st.s==='quiz'||st.s==='result')nav(u,{replace:true,state:{s:'quiz',back:st.back}});else nav(u,{state:{s:'quiz',back:1}});
}
/* ---------- Câu sai lần làm gần nhất của mỗi bài (localStorage, chỉ số gốc), cho chế độ "Chỉ ôn câu sai" ---------- */
const WRONG_KEY='quiz_wrong_v1';
function wrongGet(){
  const w=lsGet(WRONG_KEY),out={};
  if(w&&typeof w==='object'&&!Array.isArray(w))for(const L in w){
    const qs=LESSONS[L]&&LESSONS[L].qs,a=w[L];
    const v=qs&&Array.isArray(a)?a.filter((i,k)=>Number.isInteger(i)&&qs[i]&&a.indexOf(i)===k):[];
    if(v.length)out[L]=v;
  }
  return out;
}
function wrongSet(L,a){const w=wrongGet();w[L]=a;if(!a.length)w[L]=undefined;lsSet(WRONG_KEY,w);}
/* Điền tên và đánh dấu bài đang chọn ở danh sách (trang ôn tập; trang khác không có các phần tử này). */
function pickUI(name){
  const n=$('#name');if(n&&name)n.value=name;
  $$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.l===S.lesson)));
}
/* ---------- Bài làm dở trong sessionStorage (riêng tab, đóng tab là mất) ---------- */
function draftSave(){
  if(S.live)return;
  ssSet(DRAFT_KEY,{v:SAVE_V,at:Date.now(),lesson:S.lesson,mode:S.mode,idx:S.idx,name:S.name,perm:permOf(S.qs),i:S.i,score:S.score,correct:S.correct,
    totalMs:S.totalMs,streak:S.streak,bestStreak:S.bestStreak,log:S.log.map(x=>[x.i,x.ok?1:0,x.pts]),qAt:S.qAt,done:S.done});
}
const draftClear=()=>ssSet(DRAFT_KEY,null);
const num=x=>typeof x==='number'&&isFinite(x)&&x>=0;
/* Đọc và kiểm tra bản lưu; hỏng, cũ hoặc không khớp bài hiện có thì xoá và trả null. */
function draftLoad(){
  const d=ssGet(DRAFT_KEY);if(d==null)return null;
  const qs=fresh(d)&&LESSONS[d.lesson]?applyPerm(d.lesson,d.perm,d.mode==='wrong'?d.idx:null):null;
  const ok=qs&&Number.isInteger(d.i)&&d.i>=0&&d.i<qs.length&&cleanName(d.name)&&['score','correct','totalMs','streak','bestStreak','qAt'].every(k=>num(d[k]))
    &&Array.isArray(d.log)&&d.log.every(x=>Array.isArray(x)&&Number.isInteger(x[0])&&x[0]>=0&&x[0]<qs.length)
    &&(d.done==null||typeof d.done==='object');
  if(!ok){draftClear();return null;}
  return {...d,qs};
}
/* Làm tiếp bài dở: cùng thứ tự đáp án, cùng điểm; đồng hồ tính theo giờ thật (Date.now) nên vẫn chạy trong lúc tải lại. */
function resumeQuiz(d){
  stopTimer();S.live=false;
  Object.assign(S,{lesson:d.lesson,mode:d.mode==='wrong'?'wrong':'full',idx:d.mode==='wrong'?d.idx:null,name:cleanName(d.name),qs:d.qs,i:d.i,score:d.score,correct:d.correct,totalMs:d.totalMs,
    streak:d.streak,bestStreak:d.bestStreak,qAt:d.qAt,done:d.done||null,pickK:d.done&&Number.isInteger(d.done.k)?d.done.k:-1});
  S.log=d.log.map(x=>({q:S.qs[x[0]],ok:!!x[1],pts:+x[2]||0,i:x[0]}));
  pickUI(S.name);
  show('quiz');showQ(true);
  if(S.done){S.locked=true;stopTimer();renderFeedback();return;}   // đang xem đáp án: hiện lại đúng đáp án đó, không chấm lại
  if(Date.now()-S.qAt>=S.limit*1000)finish(false,true);           // hết giờ trong lúc tải lại: chấm hết giờ, lưu rồi mới vẽ
}
function stopTimer(){clearInterval(S.timer);S.timer=null;}
function startTimer(){
  stopTimer();const bar=$('#tb');
  const tick=end=>{
    const el_=performance.now()-S.t0,left=1-el_/(S.limit*1000);
    bar.style.width=Math.max(0,left*100)+'%';bar.classList.toggle('low',left<.25);
    if(end&&left<=0&&!S.locked)finish(false,true);
  };
  tick(false);S.timer=setInterval(()=>tick(true),100);
}
/* resume: vẽ lại câu đang làm sau khi tải lại, giữ mốc bắt đầu câu cũ (S.qAt). */
function showQ(resume){
  const q=S.qs[S.i];S.locked=false;S.picked=[];
  $('#qno').textContent='Câu '+(S.i+1)+'/'+S.qs.length;$('#sc').textContent=S.score;
  $('#kind').textContent=q.k||(q.t==='mc'?'Trắc nghiệm':'Sắp xếp câu');
  const sn=$('#sent');sn.classList.toggle('hide',!q.s);sn.textContent=q.s||'';
  $('#prompt').textContent=q.q;$('#fb').classList.add('hide');
  const body=$('#body');body.replaceChildren();
  $('#orderBtns').classList.toggle('hide',q.t!=='order');
  if(q.t==='mc'){
    q.opts.forEach((o,k)=>{
      const b=el('button','opt');b.append(el('span','l','ABCD'[k]),el('span','',o.t));
      b.onclick=()=>answerMC(k);body.append(b);
    });
  }else{
    const slot=el('div','slot empty'),pool=el('div','pool');slot.id='slot';pool.id='pool';body.append(slot,pool);renderOrder();
  }
  S.limit=q.lim||LIM[q.t];
  if(!resume){S.qAt=Date.now();S.done=null;S.pickK=-1;}
  S.t0=performance.now()-Math.max(0,Math.min(Date.now()-S.qAt,S.limit*1000));
  if(S.live)liveTiming();   // phòng thi: thời gian theo đồng hồ máy chủ (js/live.js)
  startTimer();
}
function renderOrder(){
  const q=S.qs[S.i],slot=$('#slot'),pool=$('#pool');
  slot.replaceChildren();pool.replaceChildren();
  S.picked.forEach(idx=>{const b=el('button','tile',q.tiles[idx].t);b.onclick=()=>{if(S.locked)return;S.picked=S.picked.filter(x=>x!==idx);renderOrder();};slot.append(b);});
  q.tiles.forEach((t,idx)=>{if(S.picked.includes(idx))return;const b=el('button','tile',t.t);b.onclick=()=>{if(S.locked)return;S.picked.push(idx);renderOrder();};pool.append(b);});
  slot.classList.toggle('empty',!S.picked.length);
  $('#chk').disabled=!S.picked.length;
}
function answerMC(k){
  if(S.locked)return;const q=S.qs[S.i];
  S.pickK=k;
  if(S.live)$$('#body .opt')[k].classList.add('sel');   // phòng thi: chờ giáo viên hiện đáp án
  finish(q.opts[k].ok,false);
}
function checkOrder(){
  if(S.locked||!S.picked.length)return;const q=S.qs[S.i];
  const ans=S.picked.map(i=>q.tiles[i].t).join('');
  finish(ans===q.w.join('')||q.alts.includes(ans),false);
}
function finish(ok,timedOut){
  if(S.locked)return;S.locked=true;stopTimer();
  if(S.live){liveFinish(ok,timedOut);return;}
  const q=S.qs[S.i],lim=S.limit*1000;
  const ms=timedOut?lim:Math.min(performance.now()-S.t0,lim);
  S.streak=ok?S.streak+1:0;S.bestStreak=Math.max(S.bestStreak,S.streak);
  const bonus=ok?Math.min(50,(S.streak-1)*10):0;
  const pts=ok?100+Math.round(50*Math.max(0,1-ms/lim))+bonus:0;
  S.score+=pts;if(ok)S.correct++;S.totalMs+=ms;S.log.push({q,ok,pts,i:S.i});
  S.done={ok,timedOut,pts,bonus,k:timedOut?-1:S.pickK,got:timedOut?'':gotText(q)};
  draftSave();renderFeedback();   // chấm, lưu, rồi mới vẽ: tải lại lúc này không chấm lần hai
}
/* Câu trả lời của học sinh dạng chữ (để hiện dòng ✗ khi sai). */
function gotText(q){
  if(q.t==='mc')return S.pickK>=0&&q.opts[S.pickK]?q.opts[S.pickK].t:'';
  return S.picked&&S.picked.length?S.picked.map(i=>q.tiles[i].t).join('')+'。':'';
}
/* Khung "Ghi nhớ" (công thức trong forms của bài) vào hộp box: <b>Ghi nhớ</b><span>…</span>. */
function formulaFill(box,lesson,q){
  const L=LESSONS[lesson],t=L&&L.forms&&q&&q.f?L.forms[q.f]:'';
  box.classList.toggle('hide',!t);box.querySelector('span').textContent=t||'';
}
/* Phần thêm của khung phản hồi: dòng ✗ (câu học sinh chọn, khi sai) và khung Ghi nhớ. */
function fbExtras(q,ok,got){
  const g=$('#fbG');if(g){g.textContent=!ok&&got?'Bạn chọn: '+got:'';g.classList.toggle('hide',ok||!got);}
  const f=$('#fbF');if(f)formulaFill(f,S.lesson,q);
}
/* Vẽ khung phản hồi của câu đang xem theo S.done (dùng cả khi khôi phục sau tải lại). */
function renderFeedback(){
  const q=S.qs[S.i],{ok,timedOut,pts,bonus,k}=S.done;
  if(q.t==='mc'){const bs=$$('#body .opt');q.opts.forEach((o,j)=>{bs[j].classList.toggle('ok',o.ok);bs[j].classList.toggle('no',!o.ok&&j===k);});}
  $('#sc').textContent=S.score;$('#orderBtns').classList.add('hide');
  const fb=$('#fb');fb.className='fb '+(ok?'ok':'no');
  $('#fbT').textContent=ok?'Đúng rồi! +'+pts+' điểm'+(bonus?' (chuỗi '+S.streak+' câu đúng: thưởng +'+bonus+')':''):(timedOut?'Hết giờ':'Chưa đúng');
  $('#stk').replaceChildren(makeSticker(ok?'ok':'no',timedOut));
  const correct=q.t==='mc'?q.opts.find(o=>o.ok).t:q.w.join('')+'。';
  $('#fbA').textContent=ok?'':'Đáp án: '+correct;
  $('#fbE').textContent=q.e;fbExtras(q,ok,S.done.got||'');
  $('#next').textContent=S.i+1<S.qs.length?'Câu tiếp':'Xem kết quả';
  fb.classList.remove('hide');fb.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function nextQ(){
  if(S.live||!S.locked||S.i>=S.qs.length)return;
  S.i++;if(S.i<S.qs.length){showQ();draftSave();}else showResult();
}
