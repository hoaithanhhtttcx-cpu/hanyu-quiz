"use strict";
/* Màn hình kết quả cuối bài, mã kết quả, ôn lại câu sai. */
async function showResult(){
  stopTimer();
  const rec={id:'r'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),lesson:S.lesson,name:S.name,score:S.score,time:S.totalMs,correct:S.correct};
  myId=rec.id;
  const loc=loadLocal();loc.push(rec);saveLocal(loc);
  show('result');
  $('#rCodeWrap').classList.toggle('hide',false);$('#again').classList.toggle('hide',false);
  $('#rName').textContent=S.name+' · '+LESSONS[S.lesson].title+' · chuỗi đúng dài nhất: '+S.bestStreak;
  $('#rStk').replaceChildren(makeSticker(S.correct>=S.qs.length*0.7?'ok':'no',false));
  $('#rScore').textContent=S.score;$('#rOk').textContent=S.correct+'/'+S.qs.length;$('#rTime').textContent=fmt(S.totalMs);
  $('#rCode').textContent=[S.lesson,S.name,S.score,(S.totalMs/1000).toFixed(1),S.correct].join('|');
  $('#rSave').textContent='Đang lưu kết quả…';
  const wrong=S.log.filter(x=>!x.ok);
  $('#missCard').classList.toggle('hide',!wrong.length);
  const m=$('#miss');m.replaceChildren();
  wrong.forEach(x=>{
    const d=el('div','miss');
    d.append(el('div','',x.q.q));
    d.append(el('b','',(x.q.t==='mc'?x.q.opts.find(o=>o.ok).t:x.q.w.join('')+'。')));
    d.append(el('div','note',x.q.e));m.append(d);
  });
  const rows=drawBoard($('#rBoard'),S.lesson,myId,10);
  const r=rows.findIndex(x=>x.id===myId);
  $('#rRank').textContent=r>=0?'#'+(r+1):'—';
  const ok=await saveRemote(rec);
  $('#rSave').textContent=ok?'Đã lưu lên bảng xếp hạng chung.':'Chưa lưu được lên bảng chung. Kết quả đã lưu trên máy này; hãy đọc mã bên dưới cho giáo viên.';
  refreshBoards();
  const r2=rowsFor(S.lesson).findIndex(x=>x.id===myId);$('#rRank').textContent=r2>=0?'#'+(r2+1):'—';
}
