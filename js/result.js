"use strict";
/* Màn hình kết quả cuối bài, mã kết quả, ôn lại câu sai.
   Kết quả vừa làm được lưu trong sessionStorage (RESULT_KEY) để tải lại màn kết quả chỉ vẽ lại, không nộp thêm lần nào. */
const RESULT_KEY='quiz_result_v1';
async function showResult(){
  stopTimer();
  const rec={id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),lesson:S.lesson,name:S.name,score:S.score,time:S.totalMs,correct:S.correct};
  const wrong=S.log.filter(x=>!x.ok).map(x=>S.idx?S.idx[x.i]:x.i);   // chỉ số gốc trong bài
  const d={v:SAVE_V,at:Date.now(),rec,mode:S.mode,bestStreak:S.bestStreak,n:S.qs.length,wrong,saved:null};
  /* Lưu "đã sang màn kết quả" TRƯỚC khi nộp: tải lại đúng lúc đang nộp thì không nộp lại (mã kết quả vẫn còn). */
  ssSet(RESULT_KEY,d);draftClear();wrongSet(S.lesson,wrong);   // ôn câu sai: câu đã làm đúng được bỏ khỏi danh sách
  const st=hstate();nav('#/ket-qua',{replace:true,state:{s:'result',back:st.back}});
  if(d.mode==='wrong'){drawResult(d);return;}   // ôn câu sai: không lưu vào bảng trên máy, không nộp bảng chung
  const loc=loadLocal();loc.push(rec);saveLocal(loc);
  drawResult(d);
  $('#rSave').textContent='Đang lưu kết quả…';
  const ok=await saveRemote(rec);
  const cur=ssGet(RESULT_KEY);if(cur&&cur.rec&&cur.rec.id===rec.id){cur.saved=ok;ssSet(RESULT_KEY,cur);}
  if(myId!==rec.id)return;   // đã sang bài khác
  $('#rSave').textContent=saveMsg(ok);
  refreshBoards();resultRank();
}
const saveMsg=ok=>ok===true?'Đã lưu lên bảng xếp hạng chung.':ok===false?'Chưa lưu được lên bảng chung. Kết quả đã lưu trên máy này; hãy đọc mã bên dưới cho giáo viên.'
  :'Kết quả đã lưu trên máy này. Nếu bảng chung chưa có tên bạn, hãy đọc mã bên dưới cho giáo viên.';
function resultRank(){const r=rowsFor(S.lesson).findIndex(x=>x.id===myId);$('#rRank').textContent=r>=0?'#'+(r+1):'—';}
/* Kết quả đã lưu còn dùng được: cùng phiên bản, trong 3 giờ, bài còn có. */
function resultLoad(){
  const d=ssGet(RESULT_KEY);if(d==null)return null;
  const r=d&&d.rec,L=r&&LESSONS[r.lesson];
  const ok=fresh(d)&&L&&typeof r.id==='string'&&cleanName(r.name)&&['score','time','correct'].every(k=>typeof r[k]==='number')
    &&Array.isArray(d.wrong)&&d.wrong.every(i=>Number.isInteger(i)&&L.qs[i]);
  if(!ok){ssSet(RESULT_KEY,null);return null;}
  return d;
}
/* Vẽ màn kết quả tự làm từ bản lưu; dùng cho cả lần đầu và khi tải lại. */
function drawResult(d){
  const r=d.rec,L=LESSONS[r.lesson];
  const wr=d.mode==='wrong';
  myId=r.id;S.live=false;S.lesson=r.lesson;S.name=r.name;S.mode=wr?'wrong':'full';
  show('result');
  $('#rCodeWrap').classList.toggle('hide',wr);$('#again').classList.toggle('hide',false);
  $('#rSave').textContent=wr?'Ôn câu sai — không tính lên bảng.':'';
  $('#rName').textContent=r.name+' · '+L.title+(wr?' · ôn câu sai':'')+' · chuỗi đúng dài nhất: '+d.bestStreak;
  $('#rStk').replaceChildren(makeSticker(r.correct>=d.n*0.7?'ok':'no',false,r.score+r.correct));
  $('#rScore').textContent=r.score;$('#rOk').textContent=r.correct+'/'+d.n;$('#rTime').textContent=fmt(r.time);
  $('#rCode').textContent=[r.lesson,r.name,r.score,(r.time/1000).toFixed(1),r.correct].join('|');
  $('#missCard').classList.toggle('hide',!d.wrong.length);
  const m=$('#miss');m.replaceChildren();
  d.wrong.forEach(i=>{
    const q=L.qs[i],x=el('div','miss');
    x.append(el('div','',q.q),el('b','',q.t==='mc'?q.o[q.a]:q.w.join('')+'。'),el('div','note',q.e));m.append(x);
  });
  drawBoard($('#rBoard'),r.lesson,myId,10);resultRank();
}
/* Tải lại ở màn kết quả: chỉ vẽ lại, không lưu thêm trên máy, không nộp lên bảng chung. */
function renderResult(d){
  stopTimer();drawResult(d);
  pickUI(d.rec.name);
  if(d.mode!=='wrong')$('#rSave').textContent=saveMsg(d.saved);
}
