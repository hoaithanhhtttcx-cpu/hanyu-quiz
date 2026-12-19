"use strict";
/* Luồng làm bài: trạng thái, bốc câu, đồng hồ, chấm điểm, thưởng tốc độ và chuỗi đúng. */
const S={live:false,lesson:16,name:'',qs:[],i:0,score:0,correct:0,totalMs:0,log:[],streak:0,bestStreak:0,locked:false,picked:[],limit:20,t0:0,timer:null};
function prep(q){
  if(q.t==='mc')return{...q,opts:shuffle(q.o.map((t,i)=>({t,ok:i===q.a})))};
  const tiles=q.w.map(t=>({t}));let s,n=0;
  do{s=shuffle(tiles);n++;}while(s.map(x=>x.t).join('')===q.w.join('')&&n<20);
  return{...q,tiles:s};
}
function startQuiz(){
  if(gateState(S.lesson)!=='open'){gateRetry();return;}   // bài đang khoá (xem js/practice.js)
  const name=cleanName($('#name').value);
  if(!name){$('#name').focus();return;}
  S.name=name;S.qs=LESSONS[S.lesson].qs.map(prep);
  S.i=0;S.score=0;S.correct=0;S.totalMs=0;S.log=[];S.streak=0;S.bestStreak=0;
  show('quiz');showQ();
}
function stopTimer(){clearInterval(S.timer);S.timer=null;}
function startTimer(){
  stopTimer();const bar=$('#tb');bar.style.width='100%';bar.classList.remove('low');
  S.timer=setInterval(()=>{
    const el_=performance.now()-S.t0,left=1-el_/(S.limit*1000);
    bar.style.width=Math.max(0,left*100)+'%';bar.classList.toggle('low',left<.25);
    if(left<=0&&!S.locked)finish(false,true);
  },100);
}
function showQ(){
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
  S.limit=q.lim||LIM[q.t];S.t0=performance.now();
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
  const bs=$$('#body .opt');
  if(S.live){bs[k].classList.add('sel');S.pickK=k;finish(q.opts[k].ok,false);return;}   // phòng thi: chờ giáo viên hiện đáp án
  q.opts.forEach((o,j)=>{if(o.ok)bs[j].classList.add('ok');});
  if(!q.opts[k].ok)bs[k].classList.add('no');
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
  S.score+=pts;if(ok)S.correct++;S.totalMs+=ms;S.log.push({q,ok,pts});
  $('#sc').textContent=S.score;$('#orderBtns').classList.add('hide');
  const fb=$('#fb');fb.className='fb '+(ok?'ok':'no');
  $('#fbT').textContent=ok?'Đúng rồi! +'+pts+' điểm'+(bonus?' (chuỗi '+S.streak+' câu đúng: thưởng +'+bonus+')':''):(timedOut?'Hết giờ':'Chưa đúng');
  $('#stk').replaceChildren(makeSticker(ok?'ok':'no',timedOut));
  const correct=q.t==='mc'?q.opts.find(o=>o.ok).t:q.w.join('')+'。';
  $('#fbA').textContent=ok?'':'Đáp án: '+correct;
  $('#fbE').textContent=q.e;
  $('#next').textContent=S.i+1<S.qs.length?'Câu tiếp':'Xem kết quả';
  fb.classList.remove('hide');fb.scrollIntoView({block:'nearest',behavior:'smooth'});
}
function nextQ(){S.i++;if(S.i<S.qs.length)showQ();else showResult();}
