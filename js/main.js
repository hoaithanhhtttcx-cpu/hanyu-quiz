"use strict";
/* Trang học sinh: gắn sự kiện cho giao diện, nút Back, và khởi động (vào lại đúng màn hình theo địa chỉ, xem js/router.js).
   Trang giáo viên dùng js/giaovien.js. */
$$('[data-l]').forEach(b=>b.onclick=()=>{S.lesson=+b.dataset.l;$$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));gateRender();});
$('#start').onclick=startQuiz;
$('#name').addEventListener('keydown',e=>{if(e.key==='Enter')startQuiz();});
$('#next').onclick=nextQ;
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#again').onclick=()=>{startQuiz();};
$('#home2').onclick=()=>{if(LV.ended)liveForget();liveStop();navHome();goHome();};
$('#orderBtns').classList.add('hide');
/* Trang đầu: hiện khung "làm dở" nếu tab này có bài tự làm chưa xong. */
function goHome(){stopTimer();show('home');resumeRender();gateRender();}
function resumeRender(){
  const d=draftLoad();$('#resume').classList.toggle('hide',!d);
  if(d)$('#resumeT').textContent='Bạn đang làm dở bài '+d.lesson+', câu '+(d.i+1)+'/'+d.qs.length;
}
/* Về trang đầu bằng nút trong trang: nếu mục lịch sử trước là trang đầu thì lùi về đó (Back sau đó không quay lại màn cũ). */
function navHome(){
  const st=hstate(),n=st.g?(st.back?2:0):(st.back?1:0);
  if(n&&histGo(-n))return;
  nav(location.pathname,{replace:true,state:{s:'home'}});
}
/* Làm tiếp bài dở (nút Làm tiếp, tải lại, Forward). Bài bị khoá trong lúc đi vắng thì về trang đầu và hiện hộp khoá.
   how: 'push' thêm mục '#/bai/N', 'replace' thay mục hiện tại, không có thì giữ địa chỉ. */
async function resumeTry(how){
  const d=draftLoad();
  if(!d){nav(location.pathname,{replace:true,state:{s:'home'}});goHome();return;}
  if(GATE.mode==='loading'||GATE.mode==='error')await gateLoad();   // chờ máy chủ báo bài nào được mở, chưa hiện câu hỏi
  const d2=draftLoad();if(!d2){goHome();return;}
  const st=gateState(d2.lesson);
  if(st==='open'){
    const u='#/bai/'+d2.lesson;
    if(how==='push')nav(u,{state:{s:'quiz',back:1}});else if(how==='replace')nav(u,{replace:true,state:{s:'quiz',back:hstate().back}});
    resumeQuiz(d2);return;
  }
  if(st!=='error')draftClear();   // máy chủ lỗi: giữ bài dở để thử lại sau
  if(d2.name&&!$('#name').value)$('#name').value=d2.name;
  S.lesson=d2.lesson;$$('[data-l]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.l===S.lesson)));
  if(how!=='push')nav(location.pathname,{replace:true,state:{s:'home'}});
  goHome();gateDialog();
}
$('#resumeGo').onclick=()=>resumeTry('push');
$('#resumeX').onclick=()=>{const b=$('#resumeX');
  if(!b.dataset.sure){b.dataset.sure='1';b.textContent='Bấm lần nữa để bỏ';setTimeout(()=>{delete b.dataset.sure;b.textContent='Bỏ bài này';},4000);return;}
  delete b.dataset.sure;b.textContent='Bỏ bài này';draftClear();resumeRender();};
/* Phòng thi trực tiếp */
function roomGo(){
  const c=$('#roomin').value.trim();
  if(!/^\d{4}$/.test(c)){$('#roomMsg').textContent='Mã phòng gồm 4 chữ số.';$('#roomin').focus();return;}   // mã sai: ở lại trang đầu
  $('#roomMsg').textContent='';
  nav(location.pathname+'?room='+encodeURIComponent(c),{state:{s:'join',back:1}});
  liveOpen(c);
}
$('#roomgo').onclick=roomGo;
$('#roomin').addEventListener('keydown',e=>{if(e.key==='Enter')roomGo();});
$('#jGo').onclick=liveJoin;
$('#jName').addEventListener('keydown',e=>{if(e.key==='Enter')liveJoin();});
/* Đã vào phòng: bấm hai lần mới rời, tránh chạm nhầm. Vào lại đúng phòng với cùng tên vẫn giữ điểm. */
$('#jHome').onclick=()=>askLeave(false);
$('#leaveDlgX').onclick=liveAskEnd;
$('#leaveDlgGo').onclick=liveLeave;
$('#gateDlgX').onclick=()=>gateDialogClose(false);
$('#gateDlgGo').onclick=()=>gateDialogClose(true);
$('#gateDlg').addEventListener('click',e=>{if(e.target.id==='gateDlg')gateDialogClose(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#gateDlg').classList.contains('hide'))gateDialogClose(false);});

/* Nút Back/Forward của trình duyệt. */
window.addEventListener('popstate',()=>{
  if(popSkip())return;
  if(LV.on){   // trong phòng thi: không rời ngay, đặt lại mục chốt rồi hỏi "Rời phòng?" (Back lần nữa trong 4 giây thì rời)
    if(!askLeave(true))nav(location.pathname+'?room='+LV.code,{state:{s:'room',g:1,back:hstate().back}});
    return;
  }
  const r=route(),wasEnd=LV.ended;
  if(wasEnd)liveForget();
  liveStop();stopTimer();$('#gateDlg').classList.add('hide');
  if(r.room&&!wasEnd)liveOpen(r.room);
  else if(r.lesson)resumeTry();
  else if(r.result){const d=resultLoad();if(d)renderResult(d);else{nav(location.pathname,{replace:true,state:{s:'home'}});goHome();}}
  else{if(r.room)nav(location.pathname,{replace:true,state:{s:'home'}});goHome();}
});
/* Trang được trả lại từ bộ nhớ đệm (bfcache): tính lại đồng hồ câu đang làm theo giờ thật. */
window.addEventListener('pageshow',e=>{
  if(!e.persisted||S.live||S.locked||!$('#quiz')||$('#quiz').classList.contains('hide'))return;
  S.t0=performance.now()-Math.max(0,Math.min(Date.now()-S.qAt,S.limit*1000));
});

/* Khoá tự ôn: tải khi mở trang, rồi hỏi lại mỗi 15 giây khi đang ở trang đầu. */
gateRender();gateLoad();
setInterval(()=>{if(GATE.mode==='api'&&!document.hidden&&!$('#home').classList.contains('hide'))gateLoad();},15000);
const dbReady=initDB();
/* Khởi động theo địa chỉ: ?room= → phòng thi; #/bai/N có bài dở → làm tiếp; #/ket-qua có kết quả → vẽ lại; còn lại → trang đầu. */
(function boot(){
  const r=route();
  if(r.room){liveOpen(r.room);return;}
  if(r.lesson&&draftLoad()){resumeTry();return;}
  const d=r.result?resultLoad():null;
  if(d){renderResult(d);dbReady.then(()=>{if(!$('#result').classList.contains('hide')&&myId===d.rec.id)resultRank();});return;}
  const st=hstate();
  nav(location.pathname,{replace:true,state:{s:'home',back:st.s==='home'?st.back:undefined}});
  goHome();
})();
