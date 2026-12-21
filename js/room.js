"use strict";
/* Trang phòng thi (p/): gắn sự kiện, nút Back, khởi động theo mã phòng trên địa chỉ
   ("/p/1234"; mở file thì "p/index.html?room=1234" hoặc "#1234"). Phần chạy phòng ở js/live.js. */
$('#clr').onclick=()=>{if(S.locked)return;S.picked=[];renderOrder();};
$('#chk').onclick=checkOrder;
$('#orderBtns').classList.add('hide');
$('#home2').onclick=()=>{liveForget();liveStop();gateHome();};
$('#rPractice').onclick=livePractice;
if(!PRACTICE_ON)$('#rPractice').hidden=true;   // ôn tập đang tắt (js/config.js)
$('#jGo').onclick=liveJoin;
$('#jName').addEventListener('keydown',e=>{if(e.key==='Enter')liveJoin();});
/* Đã vào phòng: bấm hai lần mới rời, tránh chạm nhầm. Vào lại đúng phòng với cùng tên vẫn giữ điểm. Chưa vào: về cổng. */
$('#jHome').onclick=()=>askLeave(false);
$('#leaveDlgX').onclick=liveAskEnd;
$('#leaveDlgGo').onclick=liveLeave;
$('#jRenB').onclick=()=>liveRenOpen(true);
$('#jRenX').onclick=()=>liveRenOpen(false);
$('#jRenGo').onclick=liveRename;
$('#jNew').addEventListener('keydown',e=>{if(e.key==='Enter')liveRename();else if(e.key==='Escape')liveRenOpen(false);});

/* Nút Back/Forward trong trang phòng (chỉ có hai mục: màn nhập tên và mục "chốt" sau khi vào phòng). */
window.addEventListener('popstate',()=>{
  if(popSkip())return;
  if(LV.on){   // trong phòng thi: không rời ngay, đặt lại mục chốt rồi hỏi "Rời phòng?" (Back lần nữa trong 4 giây thì rời)
    if(!askLeave(true))nav(here(),{state:{s:'room',g:1,gate:hstate().gate}});
    return;
  }
  if(LV.ended)liveForget();   // Back ở màn kết quả / phòng đã đóng: về cổng
  liveStop();gateHome();
});
/* Trang được trả lại từ bộ nhớ đệm (bfcache): hỏi lại máy chủ, xin lại khoá màn hình. */
window.addEventListener('pageshow',e=>{
  if(!e.persisted)return;
  if(LV.on){LV.seen=-9;livePoll();liveWakeOn();}
  else if(!LV.ended)liveOpen(route().room||'');
});

/* Khởi động: lần đầu mở trang (chưa có history.state) thì ghi nhận mục trước có phải cổng không (cổng đặt FROM_KEY ngay trước khi chuyển). */
(async function boot(){
  await window.LESSONS_READY;   // bài giáo viên tải lên (js/lessons-remote.js)
  const f=ssGet(FROM_KEY);ssSet(FROM_KEY,null);
  if(!hstate().s)nav(here(),{replace:true,state:{s:'join',gate:fresh(f)&&Date.now()-f.at<60000?1:undefined}});
  liveOpen(route().room||'');
})();
